import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

import {
  ACTIONS_CALL_PATH,
  ACTION_DELETE_PROCEDURES,
  ACTION_PROCEDURES,
  ACTION_WRITE_PROCEDURES,
} from '@checkstack/backstage-plugin-common';
import express from 'express';
import knexFactory from 'knex';
import type { Knex } from 'knex';

import { ActionsProxy } from './actions-proxy';
import type { CheckstackConfig } from './config';
import { deriveKey } from './crypto';
import { EmbedProxy } from './embed-proxy';
import { LinkReviewProxy } from './link-review-proxy';
import { createRouter } from './router';
import { migrate } from './schema';
import { CheckstackTokenStore } from './token-store';

/**
 * The scaffolder action route, end to end over a real HTTP server.
 *
 * It is the only way the scaffolder module reaches Checkstack, so the tests pin
 * the identity model: the call is made with the TEMPLATE RUNNER'S OWN stored
 * token (never another user's, never a shared one), only allow-listed
 * procedures pass, a read-only connection cannot write, and every refusal says
 * what to do about it.
 */

const baseConfig: CheckstackConfig = {
  baseUrl: 'https://checkstack.example.com',
  clientId: 'static-id',
  clientSecret: 'static-secret',
  tokenEncryptionSecret: 'test-secret',
  tokenEncryptionSecretSource: 'config',
  backendBaseUrl: 'https://backstage.example.com',
  allowLinkManagement: false,
  allowScaffolderActions: true,
};

const READ_ONLY = ['openid', 'checkstack:read', 'checkstack:write:none'];
const RULES = [
  'catalog.system.manage',
  'catalog.environment.manage',
  'healthcheck.healthcheck.manage',
];
/** An approval holds exactly one level next to the rules. */
const WRITER = ['openid', 'checkstack:read', 'checkstack:level:safe', ...RULES];
const DELETER = ['openid', 'checkstack:read', 'checkstack:level:all', ...RULES];

interface Seen {
  url: string;
  authorization: string | null;
  body: unknown;
}

describe('POST /actions/call', () => {
  let dir: string;
  let knex: Knex;
  let server: Server;
  let base: string;
  let store: CheckstackTokenStore;
  let seen: Seen[];
  let respond: (url: string) => Response;

  const start = async ({ config }: { config: CheckstackConfig }) => {
    const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      seen.push({
        url: String(url),
        authorization: headers.get('authorization'),
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      return respond(String(url));
    }) as typeof fetch;
    const app = express();
    app.use(
      '/api/checkstack',
      createRouter({
        config,
        tokenStore: store,
        embedProxy: new EmbedProxy({ fetchImpl, baseUrl: config.baseUrl }),
        linkReviewProxy: new LinkReviewProxy({ fetchImpl, baseUrl: config.baseUrl }),
        actionsProxy: new ActionsProxy({ fetchImpl, baseUrl: config.baseUrl }),
        fetchImpl,
        logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn(), child: jest.fn() } as never,
        httpAuth: {
          // The `x-principal` header stands in for the on-behalf-of token.
          credentials: async (req: express.Request) => {
            const who = req.header('x-principal');
            if (who === 'service') return { principal: { type: 'service', subject: 'plugin:scaffolder' } };
            return { principal: { type: 'user', userEntityRef: who ?? 'user:default/jane' } };
          },
        } as never,
      }),
    );
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/checkstack`;
  };

  const saveTokens = ({ user, scopes }: { user: string; scopes: string[] }) =>
    store.saveTokens({
      tokens: {
        userEntityRef: user,
        baseUrl: baseConfig.baseUrl,
        clientId: 'static-id',
        refreshToken: `refresh-${user}`,
        accessToken: `access-${user}`,
        accessTokenExpiresAt: Date.now() + 3_600_000,
        scopes,
      },
    });

  const call = ({
    body,
    principal,
  }: {
    body: unknown;
    principal?: string;
  }) =>
    fetch(`${base}${ACTIONS_CALL_PATH}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(principal ? { 'x-principal': principal } : {}),
      },
      body: JSON.stringify(body),
    });

  beforeEach(async () => {
    seen = [];
    respond = () => new Response(JSON.stringify({ json: { id: 'sys_1', name: 'Checkout' } }), { status: 200 });
    dir = mkdtempSync(join(tmpdir(), 'checkstack-actions-'));
    knex = knexFactory({
      client: 'better-sqlite3',
      connection: { filename: join(dir, 'actions.sqlite') },
      useNullAsDefault: true,
    });
    await migrate({ knex });
    store = new CheckstackTokenStore({ knex, key: deriveKey({ secret: baseConfig.tokenEncryptionSecret }) });
  });

  afterEach(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await knex.destroy();
    rmSync(dir, { recursive: true, force: true });
  });

  it('is refused, with the setting to turn on, when the actions are off', async () => {
    await start({ config: { ...baseConfig, allowScaffolderActions: false } });
    await saveTokens({ user: 'user:default/jane', scopes: WRITER });
    const response = await call({ body: { procedure: 'catalog.listSystems' } });
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      code: 'scaffolder-actions-disabled',
      message: expect.stringContaining('checkstack.allowScaffolderActions'),
    });
    expect(seen).toEqual([]);
  });

  it('calls Checkstack with the runner\'s own token and returns the output', async () => {
    await start({ config: baseConfig });
    await saveTokens({ user: 'user:default/jane', scopes: WRITER });
    await saveTokens({ user: 'user:default/omar', scopes: WRITER });

    const jane = await call({
      body: { procedure: 'catalog.createSystem', input: { name: 'Checkout' } },
      principal: 'user:default/jane',
    });
    expect(jane.status).toBe(200);
    expect(await jane.json()).toEqual({ output: { id: 'sys_1', name: 'Checkout' } });
    await call({
      body: { procedure: 'catalog.createSystem', input: { name: 'Other' } },
      principal: 'user:default/omar',
    });

    expect(seen).toEqual([
      {
        url: 'https://checkstack.example.com/api/catalog/v1/createSystem',
        authorization: 'Bearer access-user:default/jane',
        body: { json: { name: 'Checkout' } },
      },
      {
        url: 'https://checkstack.example.com/api/catalog/v1/createSystem',
        authorization: 'Bearer access-user:default/omar',
        body: { json: { name: 'Other' } },
      },
    ]);
  });

  it('never falls back to a service identity', async () => {
    await start({ config: baseConfig });
    await saveTokens({ user: 'user:default/jane', scopes: WRITER });
    const response = await call({
      body: { procedure: 'catalog.listSystems' },
      principal: 'service',
    });
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: 'not-connected' });
    expect(seen).toEqual([]);
  });

  it('tells a runner without a connection to connect', async () => {
    await start({ config: baseConfig });
    const response = await call({ body: { procedure: 'catalog.listSystems' } });
    expect(response.status).toBe(401);
    const body = (await response.json()) as { code: string; message: string };
    expect(body.code).toBe('not-connected');
    expect(body.message).toContain('user:default/jane');
    expect(body.message).toContain('Connect Checkstack');
    expect(seen).toEqual([]);
  });

  it('lets a read-only connection read but not write', async () => {
    await start({ config: baseConfig });
    await saveTokens({ user: 'user:default/jane', scopes: READ_ONLY });
    const read = await call({ body: { procedure: 'catalog.listSystems', input: { query: 'x' } } });
    expect(read.status).toBe(200);
    const write = await call({
      body: { procedure: 'catalog.createSystem', input: { name: 'Checkout' } },
    });
    expect(write.status).toBe(403);
    expect(await write.json()).toMatchObject({
      code: 'missing-scope',
      message: expect.stringMatching(
        /may not change anything.*Reconnect Checkstack.*"Create and change".*administrator/,
      ),
    });
    expect(seen).toHaveLength(1);
  });

  it('refuses a procedure that is not on the allow-list', async () => {
    await start({ config: baseConfig });
    await saveTokens({ user: 'user:default/jane', scopes: WRITER });
    // Neighbours of the allowed edit and delete procedures stay out: groups,
    // environments, other health-check writes, auth and secrets.
    for (const procedure of [
      'catalog.deleteGroup',
      'catalog.updateGroup',
      'catalog.deleteEnvironment',
      'catalog.updateEnvironment',
      'catalog.updateSystemLink',
      'healthcheck.pauseConfiguration',
      'healthcheck.createConfiguration',
      'auth.deleteUser',
      'secrets.listSecrets',
    ]) {
      const response = await call({ body: { procedure, input: {} } });
      expect(response.status).toBe(400);
    }
    expect(seen).toEqual([]);
  });

  describe('the edit and delete procedures', () => {
    const EDIT_AND_DELETE = [
      'catalog.updateSystem',
      'catalog.deleteSystem',
      'catalog.removeSystemFromGroup',
      'catalog.removeSystemLink',
      'healthcheck.updateConfiguration',
      'healthcheck.deleteConfiguration',
      'healthcheck.disassociateSystem',
      'healthcheck.associateSystem',
    ] as const;

    it('are all allow-listed writes, so they need the scaffolder rules and no new scope', () => {
      for (const procedure of EDIT_AND_DELETE) {
        expect(ACTION_PROCEDURES).toContain(procedure);
        expect(ACTION_WRITE_PROCEDURES).toContain(procedure);
      }
      // Every write is in the allow-list, and the writes are exactly the mutations.
      for (const procedure of ACTION_WRITE_PROCEDURES) expect(ACTION_PROCEDURES).toContain(procedure);
      expect(WRITER.filter(scope => scope.includes('.'))).toEqual([
        'catalog.system.manage',
        'catalog.environment.manage',
        'healthcheck.healthcheck.manage',
      ]);
    });

    it.each(EDIT_AND_DELETE)('%s is refused on a read-only connection, before Checkstack is called', async procedure => {
      await start({ config: baseConfig });
      await saveTokens({ user: 'user:default/jane', scopes: READ_ONLY });
      const response = await call({ body: { procedure, input: { id: 'x' } } });
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ code: 'missing-scope' });
      expect(seen).toEqual([]);
    });

    it.each(EDIT_AND_DELETE)('%s is called as the runner with the runner\'s own token', async procedure => {
      await start({ config: baseConfig });
      await saveTokens({ user: 'user:default/jane', scopes: DELETER });
      await saveTokens({ user: 'user:default/omar', scopes: DELETER });
      const response = await call({
        body: { procedure, input: { id: 'x' } },
        principal: 'user:default/omar',
      });
      expect(response.status).toBe(200);
      const [plugin, name] = procedure.split('.');
      expect(seen).toEqual([
        {
          url: `https://checkstack.example.com/api/${plugin}/v1/${name}`,
          authorization: 'Bearer access-user:default/omar',
          body: { json: { id: 'x' } },
        },
      ]);
    });

    it.each(ACTION_DELETE_PROCEDURES)('%s is refused on a connection that may not delete, saying how to allow it', async procedure => {
      await start({ config: baseConfig });
      await saveTokens({ user: 'user:default/jane', scopes: WRITER });
      const response = await call({ body: { procedure, input: { id: 'x' } } });
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({
        code: 'missing-scope',
        message: expect.stringMatching(
          /may not delete anything.*"Everything, also delete".*Most an AI tool may change/,
        ),
      });
      expect(seen).toEqual([]);
    });

    it('lets a connection that may not delete make the other changes', async () => {
      await start({ config: baseConfig });
      await saveTokens({ user: 'user:default/jane', scopes: WRITER });
      for (const procedure of ACTION_WRITE_PROCEDURES) {
        if (ACTION_DELETE_PROCEDURES.includes(procedure)) continue;
        expect((await call({ body: { procedure, input: {} } })).status).toBe(200);
      }
    });

    it('lets a read-only connection use every read the delete dry run needs', async () => {
      await start({ config: baseConfig });
      await saveTokens({ user: 'user:default/jane', scopes: READ_ONLY });
      const reads = ACTION_PROCEDURES.filter(procedure => !ACTION_WRITE_PROCEDURES.includes(procedure));
      expect(reads).toEqual(
        expect.arrayContaining([
          'healthcheck.getConfiguration',
          'healthcheck.getConfigurationAssignments',
          'slo.getObjectivesForSystem',
          'incident.getIncidentsForSystem',
          'dependency.listSystemDependencies',
          'maintenance.getMaintenancesForSystem',
        ]),
      );
      for (const procedure of reads) {
        expect((await call({ body: { procedure, input: {} } })).status).toBe(200);
      }
    });
  });

  it('passes Checkstack\'s own message through for a refused call', async () => {
    await start({ config: baseConfig });
    await saveTokens({ user: 'user:default/jane', scopes: WRITER });
    respond = () =>
      new Response(
        JSON.stringify({ json: { code: 'CONFLICT', status: 409, message: 'A system named "Checkout" already exists' } }),
        { status: 409 },
      );
    const response = await call({
      body: { procedure: 'catalog.createSystem', input: { name: 'Checkout' } },
    });
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      code: 'checkstack-error',
      status: 409,
      message: 'A system named "Checkout" already exists',
    });
  });

  it('reports a denied call as denied', async () => {
    await start({ config: baseConfig });
    await saveTokens({ user: 'user:default/jane', scopes: WRITER });
    respond = () =>
      new Response(JSON.stringify({ json: { code: 'FORBIDDEN', status: 403, message: 'You may not manage this system' } }), {
        status: 403,
      });
    const response = await call({
      body: { procedure: 'catalog.addSystemLink', input: { systemId: 's', url: 'https://x.test' } },
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      code: 'denied',
      message: 'You may not manage this system',
    });
  });
});
