import type { Knex } from 'knex';

import { decryptSecret, encryptSecret } from './crypto';
import {
  CLIENT_TABLE,
  LOCK_TABLE,
  STATE_TABLE,
  TOKEN_TABLE,
  tokenKey,
} from './schema';

/**
 * The per-user, shared-database token store.
 *
 * Everything is keyed so that N backend instances behave as one: the encrypted
 * refresh token is keyed by `(userEntityRef, baseUrl, clientId)`, the OAuth
 * `state` is a single-use row, and a refresh lease row serialises concurrent
 * refreshes of the same user's rotating refresh token (which must never be
 * double-spent). Access tokens are short-lived and also kept here so a second
 * pod can reuse them without another round trip.
 */

/** The decrypted tokens of one user's connection. */
export interface StoredTokens {
  userEntityRef: string;
  baseUrl: string;
  clientId: string;
  refreshToken: string;
  accessToken?: string;
  accessTokenExpiresAt?: number;
  scopes: string[];
  /** The Checkstack identity carried by the id_token, for the settings panel. */
  identity?: { sub: string; name?: string; email?: string };
}

/** A registered (or static) OAuth client. */
export interface StoredClient {
  clientId: string;
  clientSecret: string;
  method: 'dynamic_client_registration' | 'static';
  /**
   * The scopes a self-registered client was registered with. Checkstack lets a
   * client ask for these only. Absent for a static client, and for a client
   * stored before this was recorded (which counts as the read-only set).
   */
  registeredScopes?: string[];
}

/** The single-use payload of an authorization `state`. */
export interface StoredState {
  userEntityRef: string;
  baseUrl: string;
  codeVerifier: string;
  redirectUri: string;
}

export interface TokenStoreOptions {
  knex: Knex;
  key: Buffer;
  now?: () => number;
}

export class CheckstackTokenStore {
  private readonly knex: Knex;
  private readonly key: Buffer;
  private readonly now: () => number;

  constructor(options: TokenStoreOptions) {
    this.knex = options.knex;
    this.key = options.key;
    this.now = options.now ?? (() => Date.now());
  }

  async saveClient({
    baseUrl,
    client,
  }: {
    baseUrl: string;
    client: StoredClient;
  }): Promise<void> {
    const row = {
      base_url: baseUrl,
      client_id: client.clientId,
      encrypted_client_secret: encryptSecret({
        plaintext: client.clientSecret,
        key: this.key,
      }),
      registration_method: client.method,
      registered_scopes: client.registeredScopes?.join(' ') ?? null,
      created_at: new Date(this.now()),
    };
    await this.knex(CLIENT_TABLE)
      .insert(row)
      .onConflict('base_url')
      .merge({
        client_id: row.client_id,
        encrypted_client_secret: row.encrypted_client_secret,
        registration_method: row.registration_method,
        registered_scopes: row.registered_scopes,
      });
  }

  async getClient({ baseUrl }: { baseUrl: string }): Promise<StoredClient | undefined> {
    const row = await this.knex(CLIENT_TABLE).where({ base_url: baseUrl }).first();
    if (!row) return undefined;
    return {
      clientId: String(row.client_id),
      clientSecret: decryptSecret({
        payload: String(row.encrypted_client_secret),
        key: this.key,
      }),
      method: row.registration_method === 'static'
        ? 'static'
        : 'dynamic_client_registration',
      ...(row.registered_scopes
        ? { registeredScopes: String(row.registered_scopes).split(' ') }
        : {}),
    };
  }

  async saveTokens({ tokens }: { tokens: StoredTokens }): Promise<void> {
    const timestamp = new Date(this.now());
    const row = {
      id: tokenKey({
        userEntityRef: tokens.userEntityRef,
        baseUrl: tokens.baseUrl,
        clientId: tokens.clientId,
      }),
      user_entity_ref: tokens.userEntityRef,
      base_url: tokens.baseUrl,
      client_id: tokens.clientId,
      encrypted_refresh_token: encryptSecret({
        plaintext: tokens.refreshToken,
        key: this.key,
      }),
      encrypted_access_token: tokens.accessToken
        ? encryptSecret({ plaintext: tokens.accessToken, key: this.key })
        : null,
      access_token_expires_at: tokens.accessTokenExpiresAt ?? null,
      scopes: tokens.scopes.join(' '),
      checkstack_user_id: tokens.identity?.sub ?? null,
      checkstack_user_name: tokens.identity?.name ?? null,
      checkstack_user_email: tokens.identity?.email ?? null,
      created_at: timestamp,
      updated_at: timestamp,
    };
    await this.knex(TOKEN_TABLE)
      .insert(row)
      .onConflict('id')
      .merge({
        encrypted_refresh_token: row.encrypted_refresh_token,
        encrypted_access_token: row.encrypted_access_token,
        access_token_expires_at: row.access_token_expires_at,
        scopes: row.scopes,
        checkstack_user_id: row.checkstack_user_id,
        checkstack_user_name: row.checkstack_user_name,
        checkstack_user_email: row.checkstack_user_email,
        updated_at: row.updated_at,
      });
  }

  async getTokens({
    userEntityRef,
    baseUrl,
    clientId,
  }: {
    userEntityRef: string;
    baseUrl: string;
    clientId: string;
  }): Promise<StoredTokens | undefined> {
    const id = tokenKey({ userEntityRef, baseUrl, clientId });
    const row = await this.knex(TOKEN_TABLE).where({ id }).first();
    if (!row) return undefined;
    return {
      userEntityRef: String(row.user_entity_ref),
      baseUrl: String(row.base_url),
      clientId: String(row.client_id),
      refreshToken: decryptSecret({
        payload: String(row.encrypted_refresh_token),
        key: this.key,
      }),
      accessToken: row.encrypted_access_token
        ? decryptSecret({ payload: String(row.encrypted_access_token), key: this.key })
        : undefined,
      accessTokenExpiresAt: row.access_token_expires_at
        ? Number(row.access_token_expires_at)
        : undefined,
      scopes: String(row.scopes).split(' ').filter(Boolean),
      identity: row.checkstack_user_id
        ? {
            sub: String(row.checkstack_user_id),
            name: row.checkstack_user_name ? String(row.checkstack_user_name) : undefined,
            email: row.checkstack_user_email
              ? String(row.checkstack_user_email)
              : undefined,
          }
        : undefined,
    };
  }

  async deleteTokens({
    userEntityRef,
    baseUrl,
  }: {
    userEntityRef: string;
    baseUrl: string;
  }): Promise<void> {
    await this.knex(TOKEN_TABLE)
      .where({ user_entity_ref: userEntityRef, base_url: baseUrl })
      .delete();
  }

  async createState({
    state,
    payload,
  }: {
    state: string;
    payload: StoredState;
  }): Promise<void> {
    await this.knex(STATE_TABLE).insert({
      state,
      user_entity_ref: payload.userEntityRef,
      base_url: payload.baseUrl,
      code_verifier: payload.codeVerifier,
      redirect_uri: payload.redirectUri,
      created_at: new Date(this.now()),
    });
  }

  /**
   * Whether a state row exists at all (consumed or not). Lets the callback tell
   * a REPLAYED authorization (the same callback requested twice, which some
   * browsers and dev servers do) from an unknown state, without ever minting a
   * second token.
   */
  async hasState({ state }: { state: string }): Promise<boolean> {
    const row = await this.knex(STATE_TABLE).where({ state }).first();
    return row !== undefined;
  }

  /**
   * Consume a state exactly once. A second call for the same state returns
   * `undefined`, so a replayed callback cannot mint a second token.
   */
  async consumeState({ state }: { state: string }): Promise<StoredState | undefined> {
    // A single atomic UPDATE ... WHERE consumed_at IS NULL RETURNING: under READ
    // COMMITTED two pods racing the same callback both match zero-or-one row, so
    // exactly one observes the returned row and mints a token.
    const rows = await this.knex<Record<string, unknown>>(STATE_TABLE)
      .where({ state })
      .whereNull('consumed_at')
      .update({ consumed_at: new Date(this.now()) })
      .returning(['user_entity_ref', 'base_url', 'code_verifier', 'redirect_uri']);
    if (rows.length === 0) return undefined;
    const row = rows[0];
    return {
      userEntityRef: String(row.user_entity_ref),
      baseUrl: String(row.base_url),
      codeVerifier: String(row.code_verifier),
      redirectUri: String(row.redirect_uri),
    };
  }

  /**
   * Acquire the per-user refresh lease, or report that another instance holds
   * it. Used to make refresh single-flight so a rotating refresh token is never
   * double-spent across pods.
   */
  async acquireRefreshLock({
    lockKey,
    owner,
    ttlMs,
  }: {
    lockKey: string;
    owner: string;
    ttlMs: number;
  }): Promise<boolean> {
    const now = this.now();
    // A single atomic upsert whose WHERE guards the DO UPDATE: two pods under
    // READ COMMITTED cannot both win, because only the pod that actually inserts
    // or takes over a stale lease gets a row back. A held lease updates nothing
    // and returns no row, so "no row" means "not acquired" (never an error).
    const rows = await this.knex(LOCK_TABLE)
      .insert({ lock_key: lockKey, owner, locked_until: now + ttlMs })
      .onConflict('lock_key')
      .merge({ owner, locked_until: now + ttlMs })
      .where('locked_until', '<=', now)
      .returning('lock_key');
    return rows.length > 0;
  }

  async releaseRefreshLock({
    lockKey,
    owner,
  }: {
    lockKey: string;
    owner: string;
  }): Promise<void> {
    await this.knex(LOCK_TABLE)
      .where({ lock_key: lockKey, owner })
      .update({ locked_until: 0 });
  }
}
