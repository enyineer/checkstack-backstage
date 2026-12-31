import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import knexFactory from 'knex';
import type { Knex } from 'knex';

import { deriveKey } from './crypto';
import { migrate, TOKEN_TABLE } from './schema';
import { CheckstackTokenStore } from './token-store';

/**
 * The token store across TWO backend instances sharing ONE database.
 *
 * This is the horizontal-scale guarantee the plan requires: N pods must behave
 * as one store, so a token written by one pod is readable by another, an OAuth
 * `state` can only be consumed once even across pods, and the per-user refresh
 * lease is honoured between pods (a rotating refresh token is never double-spent).
 */

const key = deriveKey({ secret: 'test-secret' });

const makeKnex = ({ file }: { file: string }): Knex =>
  knexFactory({
    client: 'better-sqlite3',
    connection: { filename: file },
    useNullAsDefault: true,
  });

describe('CheckstackTokenStore', () => {
  let dir: string;
  let knexA: Knex;
  let knexB: Knex;
  let storeA: CheckstackTokenStore;
  let storeB: CheckstackTokenStore;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'checkstack-token-store-'));
    const file = join(dir, 'shared.sqlite');
    knexA = makeKnex({ file });
    knexB = makeKnex({ file });
    await migrate({ knex: knexA });
    storeA = new CheckstackTokenStore({ knex: knexA, key });
    storeB = new CheckstackTokenStore({ knex: knexB, key });
  });

  afterEach(async () => {
    await knexA.destroy();
    await knexB.destroy();
    rmSync(dir, { recursive: true, force: true });
  });

  it('round-trips a client with the secret encrypted at rest', async () => {
    await storeA.saveClient({
      baseUrl: 'https://checkstack.example.com',
      client: { clientId: 'cid', clientSecret: 'csecret', method: 'dynamic_client_registration' },
    });
    const raw = await knexA('checkstack_oauth_clients').first();
    expect(String(raw.encrypted_client_secret)).not.toContain('csecret');
    const loaded = await storeB.getClient({ baseUrl: 'https://checkstack.example.com' });
    expect(loaded).toEqual({
      clientId: 'cid',
      clientSecret: 'csecret',
      method: 'dynamic_client_registration',
    });
  });

  it('round-trips the scopes a client was registered with', async () => {
    const client = {
      clientId: 'cid',
      clientSecret: 'csecret',
      method: 'dynamic_client_registration' as const,
      registeredScopes: ['openid', 'checkstack:level:safe'],
    };
    await storeA.saveClient({ baseUrl: 'https://checkstack.example.com', client });
    expect(await storeB.getClient({ baseUrl: 'https://checkstack.example.com' })).toEqual(client);
  });

  it('round-trips per-user tokens and reads them from the other instance', async () => {
    await storeA.saveTokens({
      tokens: {
        userEntityRef: 'user:default/jane',
        baseUrl: 'https://checkstack.example.com',
        clientId: 'cid',
        refreshToken: 'refresh-secret',
        accessToken: 'access-secret',
        accessTokenExpiresAt: 12345,
        scopes: ['openid', 'checkstack:read'],
        identity: { sub: 'u1', name: 'Jane Doe' },
      },
    });

    const raw = await knexA(TOKEN_TABLE).first();
    expect(String(raw.encrypted_refresh_token)).not.toContain('refresh-secret');
    expect(String(raw.encrypted_access_token)).not.toContain('access-secret');

    const loaded = await storeB.getTokens({
      userEntityRef: 'user:default/jane',
      baseUrl: 'https://checkstack.example.com',
      clientId: 'cid',
    });
    expect(loaded).toMatchObject({
      refreshToken: 'refresh-secret',
      accessToken: 'access-secret',
      accessTokenExpiresAt: 12345,
      scopes: ['openid', 'checkstack:read'],
      identity: { sub: 'u1', name: 'Jane Doe' },
    });
  });

  it('updates an existing token row rather than duplicating it', async () => {
    const base = {
      userEntityRef: 'user:default/jane',
      baseUrl: 'https://checkstack.example.com',
      clientId: 'cid',
      scopes: ['openid'],
    };
    await storeA.saveTokens({ tokens: { ...base, refreshToken: 'r1' } });
    await storeA.saveTokens({ tokens: { ...base, refreshToken: 'r2' } });
    const rows = await knexA(TOKEN_TABLE).select();
    expect(rows).toHaveLength(1);
    const loaded = await storeA.getTokens(base);
    expect(loaded?.refreshToken).toBe('r2');
  });

  it('deletes a connection', async () => {
    const base = {
      userEntityRef: 'user:default/jane',
      baseUrl: 'https://checkstack.example.com',
      clientId: 'cid',
      refreshToken: 'r',
      scopes: [],
    };
    await storeA.saveTokens({ tokens: base });
    await storeB.deleteTokens({
      userEntityRef: 'user:default/jane',
      baseUrl: 'https://checkstack.example.com',
    });
    expect(await storeA.getTokens(base)).toBeUndefined();
  });

  it('consumes an OAuth state exactly once, across instances', async () => {
    await storeA.createState({
      state: 'state-1',
      payload: {
        userEntityRef: 'user:default/jane',
        baseUrl: 'https://checkstack.example.com',
        codeVerifier: 'verifier',
        redirectUri: 'https://backstage.example.com/cb',
      },
    });

    const first = await storeB.consumeState({ state: 'state-1' });
    expect(first?.codeVerifier).toBe('verifier');
    // A replayed callback on either instance finds nothing.
    expect(await storeA.consumeState({ state: 'state-1' })).toBeUndefined();
    expect(await storeB.consumeState({ state: 'state-1' })).toBeUndefined();
    expect(await storeA.consumeState({ state: 'unknown' })).toBeUndefined();
  });

  it('lets exactly one of two concurrent consumers win a state', async () => {
    await storeA.createState({
      state: 'state-race',
      payload: {
        userEntityRef: 'user:default/jane',
        baseUrl: 'https://checkstack.example.com',
        codeVerifier: 'verifier',
        redirectUri: 'https://backstage.example.com/cb',
      },
    });

    const [a, b] = await Promise.all([
      storeA.consumeState({ state: 'state-race' }),
      storeB.consumeState({ state: 'state-race' }),
    ]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
    // The state is gone for good: a replayed call on either instance is empty.
    expect(await storeA.consumeState({ state: 'state-race' })).toBeUndefined();
    expect(await storeB.consumeState({ state: 'state-race' })).toBeUndefined();
  });

  it('serialises a refresh across instances with a lease', async () => {
    const lockKey = 'user:default/jane|https://checkstack.example.com|cid';
    const acquiredByA = await storeA.acquireRefreshLock({
      lockKey,
      owner: 'pod-a',
      ttlMs: 10_000,
    });
    expect(acquiredByA).toBe(true);
    // Pod B must not start a second refresh while pod A holds the lease.
    const acquiredByB = await storeB.acquireRefreshLock({
      lockKey,
      owner: 'pod-b',
      ttlMs: 10_000,
    });
    expect(acquiredByB).toBe(false);

    await storeA.releaseRefreshLock({ lockKey, owner: 'pod-a' });
    const acquiredByBAfterRelease = await storeB.acquireRefreshLock({
      lockKey,
      owner: 'pod-b',
      ttlMs: 10_000,
    });
    expect(acquiredByBAfterRelease).toBe(true);
  });

  it('lets a stale lease be taken over', async () => {
    const lockKey = 'stale';
    await storeA.acquireRefreshLock({ lockKey, owner: 'pod-a', ttlMs: -1 });
    const acquiredByB = await storeB.acquireRefreshLock({
      lockKey,
      owner: 'pod-b',
      ttlMs: 10_000,
    });
    expect(acquiredByB).toBe(true);
  });

  it('lets exactly one of two concurrent acquirers win the lease', async () => {
    const lockKey = 'concurrent';
    const [a, b] = await Promise.all([
      storeA.acquireRefreshLock({ lockKey, owner: 'a', ttlMs: 10_000 }),
      storeB.acquireRefreshLock({ lockKey, owner: 'b', ttlMs: 10_000 }),
    ]);
    // Neither throws, and the lease is single-writer: exactly one wins.
    expect([a, b].filter(Boolean)).toHaveLength(1);
  });

  it('does not release a lease owned by another instance', async () => {
    const lockKey = 'owned';
    await storeA.acquireRefreshLock({ lockKey, owner: 'pod-a', ttlMs: 10_000 });
    await storeB.releaseRefreshLock({ lockKey, owner: 'pod-b' });
    // Pod A still holds it.
    expect(
      await storeB.acquireRefreshLock({ lockKey, owner: 'pod-b', ttlMs: 10_000 }),
    ).toBe(false);
  });
});
