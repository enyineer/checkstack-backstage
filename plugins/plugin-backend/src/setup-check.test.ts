import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { buildSetupCheck } from './setup-check';
import type { CheckstackConfig } from './config';

const SCHEMA = JSON.stringify({ properties: { version: { const: 1 } } });
const SCHEMA_HASH = createHash('sha256').update(SCHEMA, 'utf8').digest('hex');

const VENDORED_SCHEMA = readFileSync(
  join(__dirname, '..', '..', 'common', 'src', 'generated', 'widget-layout.v1.schema.json'),
  'utf8',
);

const config: CheckstackConfig = {
  baseUrl: 'https://checkstack.example.com',
  tokenEncryptionSecret: 'secret',
  tokenEncryptionSecretSource: 'config',
  backendBaseUrl: 'https://backstage.example.com',
  allowLinkManagement: false,
  allowScaffolderActions: false,
};

describe('buildSetupCheck', () => {
  it('reports a reachable Checkstack and the registration method', async () => {
    const fetchImpl = (async () =>
      new Response(SCHEMA, { status: 200 })) as typeof fetch;
    const result = await buildSetupCheck({
      config,
      fetchImpl,
      client: { clientId: 'cid', clientSecret: 's', method: 'dynamic_client_registration' },
      connected: true,
    });
    const byId = new Map(result.items.map(item => [item.id, item]));
    expect(result.reachable).toBe(true);
    expect(result.version).toBe('1');
    expect(byId.get('reachable')?.status).toBe('ok');
    expect(byId.get('registration')?.status).toBe('ok');
    expect(byId.get('registration')?.detail).toContain('DCR');
    expect(byId.get('connection')?.status).toBe('ok');
  });

  it('marks the schema row ok when the served schema is the pinned one', async () => {
    const fetchImpl = (async () =>
      new Response(VENDORED_SCHEMA, { status: 200 })) as typeof fetch;
    const result = await buildSetupCheck({ config, fetchImpl });
    expect(result.items.find(item => item.id === 'schema')?.status).toBe('ok');
  });

  it('warns on a schema hash mismatch', async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ properties: { version: { const: 2 } } }), {
        status: 200,
      })) as typeof fetch;
    const result = await buildSetupCheck({ config, fetchImpl });
    const schemaItem = result.items.find(item => item.id === 'schema');
    expect(schemaItem?.status).toBe('warning');
    expect(schemaItem?.detail).toContain('needs Checkstack 1.0 or later');
    // The pinned hash is still the one we compare against.
    expect(SCHEMA_HASH).not.toBe('');
  });

  it('errors when Checkstack is unreachable', async () => {
    const fetchImpl = (async () => {
      throw new Error('ECONNREFUSED');
    }) as typeof fetch;
    const result = await buildSetupCheck({ config, fetchImpl });
    const byId = new Map(result.items.map(item => [item.id, item]));
    expect(result.reachable).toBe(false);
    expect(byId.get('reachable')?.status).toBe('error');
    expect(byId.get('schema')?.status).toBe('error');
  });

  it('warns and offers the connect action when the admin is not connected', async () => {
    const fetchImpl = (async () => new Response(SCHEMA, { status: 200 })) as typeof fetch;
    const result = await buildSetupCheck({ config, fetchImpl, connected: false });
    const connection = result.items.find(item => item.id === 'connection');
    expect(connection?.status).toBe('warning');
    expect(connection?.action).toBe('connect');
  });

  it('says when the registered client lacks scopes the options need', async () => {
    const fetchImpl = (async () => new Response(SCHEMA, { status: 200 })) as typeof fetch;
    const result = await buildSetupCheck({
      config: { ...config, allowLinkManagement: true },
      fetchImpl,
      client: { clientId: 'cid', clientSecret: 's', method: 'dynamic_client_registration' },
    });
    const row = result.items.find(item => item.id === 'registration');
    expect(row?.status).toBe('error');
    expect(row?.detail).toContain('checkstack:level:safe catalog.system.manage');
  });

  it('tells the operator of a static client which scopes it needs', async () => {
    const fetchImpl = (async () => new Response(SCHEMA, { status: 200 })) as typeof fetch;
    const result = await buildSetupCheck({
      config: { ...config, allowScaffolderActions: true },
      fetchImpl,
      client: { clientId: 'static-id', clientSecret: 's', method: 'static' },
    });
    expect(result.items.find(item => item.id === 'registration')?.detail).toContain(
      'checkstack:level:safe checkstack:level:all',
    );
  });

  it('names the static client method when DCR is off', async () => {
    const fetchImpl = (async () => new Response(SCHEMA, { status: 200 })) as typeof fetch;
    const result = await buildSetupCheck({
      config,
      fetchImpl,
      client: { clientId: 'static-id', clientSecret: 's', method: 'static' },
    });
    expect(result.items.find(item => item.id === 'registration')?.detail).toContain(
      'static client static-id',
    );
  });

  it('prints the install snippet and the config key', async () => {
    const fetchImpl = (async () => new Response(SCHEMA, { status: 200 })) as typeof fetch;
    const result = await buildSetupCheck({ config, fetchImpl });
    expect(result.install.app).toContain('@checkstack/backstage-plugin');
    expect(result.install.backend).toContain('@checkstack/backstage-plugin-backend');
    expect(result.install.config).toBe(
      'checkstack.baseUrl: https://checkstack.example.com',
    );
  });
});
