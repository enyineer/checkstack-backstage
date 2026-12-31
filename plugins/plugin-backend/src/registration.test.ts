import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { LoggerService } from '@backstage/backend-plugin-api';
import knexFactory from 'knex';
import type { Knex } from 'knex';

import type { CheckstackConfig } from './config';
import { deriveKey } from './crypto';
import { missingScopes, resolveRegistration } from './registration';
import { CLIENT_TABLE, migrate } from './schema';
import { CheckstackTokenStore, type StoredClient } from './token-store';

/**
 * The registration must happen at most ONCE per real change of the options
 * (Checkstack's DCR is rate-limited per IP), also with several replicas, and a
 * client must never be asked for a scope it was not registered with.
 */

const baseUrl = 'https://checkstack.example.com';
const redirectUri = 'https://backstage.example.com/api/checkstack/oauth/callback';

const baseConfig = (overrides: Partial<CheckstackConfig> = {}): CheckstackConfig => ({
  baseUrl,
  tokenEncryptionSecret: 'x'.repeat(32),
  tokenEncryptionSecretSource: 'config',
  backendBaseUrl: 'https://backstage.example.com',
  allowLinkManagement: false,
  allowScaffolderActions: false,
  ...overrides,
});

const logger = { warn: () => {}, info: () => {} } as unknown as LoggerService;

/** A DCR endpoint that records the scopes each registration asked for. */
function fakeDcr({ status = 201 }: { status?: number } = {}) {
  const registrations: string[][] = [];
  const fetchImpl = (async (_url: string | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { scope: string };
    registrations.push(body.scope.split(' '));
    return new Response(
      JSON.stringify({ client_id: `dcr-${registrations.length}`, client_secret: 'secret' }),
      { status, headers: { 'content-type': 'application/json' } },
    );
  }) as typeof fetch;
  return { fetchImpl, registrations };
}

describe('resolveRegistration', () => {
  let dir: string;
  let knex: Knex;
  let store: CheckstackTokenStore;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'checkstack-registration-'));
    knex = knexFactory({
      client: 'better-sqlite3',
      connection: { filename: join(dir, 'registration.sqlite') },
      useNullAsDefault: true,
    });
    await migrate({ knex });
    store = new CheckstackTokenStore({ knex, key: deriveKey({ secret: 'x' }) });
  });

  afterEach(async () => {
    await knex.destroy();
    rmSync(dir, { recursive: true, force: true });
  });

  const resolve = ({
    config,
    fetchImpl,
  }: {
    config: CheckstackConfig;
    fetchImpl: typeof fetch;
  }) =>
    resolveRegistration({
      config,
      tokenStore: store,
      fetchImpl,
      redirectUri,
      logger,
      waitMs: 10,
    });

  it('registers once and reuses the client across restarts', async () => {
    const dcr = fakeDcr();
    const config = baseConfig();
    expect((await resolve({ config, fetchImpl: dcr.fetchImpl }))?.clientId).toBe('dcr-1');
    expect((await resolve({ config, fetchImpl: dcr.fetchImpl }))?.clientId).toBe('dcr-1');
    expect(dcr.registrations).toHaveLength(1);
    expect(dcr.registrations[0]).toContain('checkstack:write:none');
  });

  it('registers again when an option is turned on, once', async () => {
    const dcr = fakeDcr();
    await resolve({ config: baseConfig(), fetchImpl: dcr.fetchImpl });
    const on = baseConfig({ allowLinkManagement: true });
    expect((await resolve({ config: on, fetchImpl: dcr.fetchImpl }))?.clientId).toBe('dcr-2');
    expect((await resolve({ config: on, fetchImpl: dcr.fetchImpl }))?.clientId).toBe('dcr-2');
    expect(dcr.registrations).toHaveLength(2);
    expect(dcr.registrations[1]).toEqual(
      expect.arrayContaining(['checkstack:level:safe', 'catalog.system.manage']),
    );
  });

  it('keeps the client when an option is turned off again, so replicas do not take turns', async () => {
    const dcr = fakeDcr();
    const off = baseConfig();
    const links = baseConfig({ allowLinkManagement: true });
    const actions = baseConfig({ allowScaffolderActions: true });
    for (const config of [links, actions, off, links, actions, off]) {
      await resolve({ config, fetchImpl: dcr.fetchImpl });
    }
    expect(dcr.registrations).toHaveLength(2);
    expect(dcr.registrations[1]).toEqual(
      expect.arrayContaining(['checkstack:write:none', 'checkstack:level:all']),
    );
  });

  it('counts a client stored without its scopes as registered for reading only', async () => {
    const client: StoredClient = {
      clientId: 'old',
      clientSecret: 'secret',
      method: 'dynamic_client_registration',
    };
    await store.saveClient({ baseUrl, client });
    expect(missingScopes({ client, config: baseConfig() })).toEqual([]);
    const dcr = fakeDcr();
    expect((await resolve({ config: baseConfig(), fetchImpl: dcr.fetchImpl }))?.clientId).toBe('old');
    expect(dcr.registrations).toHaveLength(0);
    const on = baseConfig({ allowScaffolderActions: true });
    expect((await resolve({ config: on, fetchImpl: dcr.fetchImpl }))?.clientId).toBe('dcr-1');
  });

  it('registers once when several replicas start together', async () => {
    const dcr = fakeDcr();
    const config = baseConfig();
    const clients = await Promise.all(
      [1, 2, 3].map(() => resolve({ config, fetchImpl: dcr.fetchImpl })),
    );
    expect(dcr.registrations).toHaveLength(1);
    expect(clients.map(client => client?.clientId)).toEqual(['dcr-1', 'dcr-1', 'dcr-1']);
  });

  it('holds back the next attempt after a failed one, and keeps the old client', async () => {
    const good = fakeDcr();
    await resolve({ config: baseConfig(), fetchImpl: good.fetchImpl });
    const bad = fakeDcr({ status: 429 });
    const on = baseConfig({ allowLinkManagement: true });
    expect(await resolve({ config: on, fetchImpl: bad.fetchImpl })).toBeUndefined();
    expect(await resolve({ config: on, fetchImpl: bad.fetchImpl })).toBeUndefined();
    expect(bad.registrations).toHaveLength(1);
    expect((await store.getClient({ baseUrl }))?.clientId).toBe('dcr-1');
  });

  it('never registers a static client, and takes a changed one', async () => {
    const dcr = fakeDcr();
    const config = baseConfig({ clientId: 'static-1', clientSecret: 's', allowLinkManagement: true });
    expect((await resolve({ config, fetchImpl: dcr.fetchImpl }))?.method).toBe('static');
    const changed = { ...config, clientId: 'static-2' };
    expect((await resolve({ config: changed, fetchImpl: dcr.fetchImpl }))?.clientId).toBe('static-2');
    expect((await store.getClient({ baseUrl }))?.clientId).toBe('static-2');
    expect(dcr.registrations).toHaveLength(0);
  });

  it('adds the scope column to a table of the previous version, keeping its row', async () => {
    await knex.schema.alterTable(CLIENT_TABLE, table => table.dropColumn('registered_scopes'));
    await knex(CLIENT_TABLE).insert({
      base_url: baseUrl,
      client_id: 'old',
      encrypted_client_secret: 'payload',
      registration_method: 'dynamic_client_registration',
      created_at: new Date(),
    });
    await Promise.all([migrate({ knex }), migrate({ knex })]);
    const row = await knex(CLIENT_TABLE).first();
    expect(row).toMatchObject({ client_id: 'old', registered_scopes: null });
  });
});
