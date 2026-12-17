import type { LoggerService } from '@backstage/backend-plugin-api';

import type { CheckstackConfig } from './config';
import { resolveRegistration } from './registration';
import type { CheckstackTokenStore, StoredClient } from './token-store';

/**
 * The startup registration must register at most ONCE and REUSE the stored
 * client across restarts (Checkstack's DCR is rate-limited per IP). These tests
 * pin that: a stored client means no DCR call at all.
 */

const baseConfig = (overrides: Partial<CheckstackConfig> = {}): CheckstackConfig => ({
  baseUrl: 'https://checkstack.example.com',
  tokenEncryptionSecret: 'x'.repeat(32),
  tokenEncryptionSecretSource: 'config',
  backendBaseUrl: 'https://backstage.example.com',
  allowLinkManagement: false,
  allowScaffolderActions: false,
  ...overrides,
});

/** A token store with a settable stored client and call counters. */
function fakeStore(initial?: StoredClient) {
  let stored = initial;
  const saves: StoredClient[] = [];
  return {
    store: {
      getClient: async () => stored,
      saveClient: async ({ client }: { baseUrl: string; client: StoredClient }) => {
        stored = client;
        saves.push(client);
      },
    } as unknown as CheckstackTokenStore,
    saves,
    current: () => stored,
  };
}

const logger = { warn: () => {} } as unknown as LoggerService;

describe('resolveRegistration', () => {
  it('reuses a stored client and never calls DCR', async () => {
    const { store, saves } = fakeStore({
      clientId: 'stored-client',
      clientSecret: 'stored-secret',
      method: 'dynamic_client_registration',
    });
    let fetchCalls = 0;
    const result = await resolveRegistration({
      config: baseConfig(),
      tokenStore: store,
      fetchImpl: (async () => {
        fetchCalls += 1;
        return new Response('{}', { status: 200 });
      }) as unknown as typeof fetch,
      redirectUri: 'https://backstage.example.com/api/checkstack/oauth/callback',
      logger,
    });

    expect(result).toEqual({
      method: 'dynamic_client_registration',
      clientId: 'stored-client',
    });
    expect(fetchCalls).toBe(0);
    expect(saves).toHaveLength(0);
  });

  it('uses the configured static client and stores it when nothing is stored', async () => {
    const { store, current } = fakeStore();
    const result = await resolveRegistration({
      config: baseConfig({ clientId: 'static-id', clientSecret: 'static-secret' }),
      tokenStore: store,
      fetchImpl: (async () => {
        throw new Error('must not call DCR for a static client');
      }) as unknown as typeof fetch,
      redirectUri: 'https://backstage.example.com/api/checkstack/oauth/callback',
      logger,
    });

    expect(result).toEqual({ method: 'static', clientId: 'static-id' });
    expect(current()?.method).toBe('static');
  });

  it('registers via DCR exactly once and stores the client', async () => {
    const { store, saves } = fakeStore();
    let fetchCalls = 0;
    const result = await resolveRegistration({
      config: baseConfig(),
      tokenStore: store,
      fetchImpl: (async () => {
        fetchCalls += 1;
        return new Response(
          JSON.stringify({ client_id: 'dcr-id', client_secret: 'dcr-secret' }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }) as unknown as typeof fetch,
      redirectUri: 'https://backstage.example.com/api/checkstack/oauth/callback',
      logger,
    });

    expect(fetchCalls).toBe(1);
    expect(result).toEqual({
      method: 'dynamic_client_registration',
      clientId: 'dcr-id',
    });
    expect(saves).toHaveLength(1);
  });

  it('returns undefined (not throwing) when DCR fails', async () => {
    const { store } = fakeStore();
    const result = await resolveRegistration({
      config: baseConfig(),
      tokenStore: store,
      fetchImpl: (async () => new Response('nope', { status: 500 })) as unknown as typeof fetch,
      redirectUri: 'https://backstage.example.com/api/checkstack/oauth/callback',
      logger,
    });
    expect(result).toBeUndefined();
  });
});
