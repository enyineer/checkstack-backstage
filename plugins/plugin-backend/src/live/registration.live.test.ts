import { mkdtempSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { LoggerService } from '@backstage/backend-plugin-api';
import { BACKSTAGE_OAUTH_REDIRECT_PATH } from '@checkstack/backstage-plugin-common';
import express from 'express';
import knexFactory from 'knex';
import type { Knex } from 'knex';

import { ActionsProxy } from '../actions-proxy';
import type { CheckstackConfig } from '../config';
import { deriveKey } from '../crypto';
import { redirectUriFor } from '../dcr';
import { EmbedProxy } from '../embed-proxy';
import { LinkReviewProxy } from '../link-review-proxy';
import { resolveRegistration } from '../registration';
import { createRouter } from '../router';
import { migrate } from '../schema';
import { CheckstackTokenStore } from '../token-store';
import { CheckstackAdmin } from './checkstack-admin';
import { describeLive, liveEnv } from './env';
import { approve } from './oauth-flow';

/**
 * Turning an option on after people have connected, through the plugin's own
 * routes: the next start registers a new client that may ask for the new
 * scopes, the old connection shows as not connected, and connecting again works.
 */

describeLive('turning an option on against a live Checkstack', () => {
  const env = liveEnv;
  const admin = new CheckstackAdmin({ baseUrl: env.baseUrl });
  const logger = { info: () => {}, warn: () => {}, error: () => {} } as unknown as LoggerService;
  let dir: string;
  let knex: Knex;
  let store: CheckstackTokenStore;
  let server: Server | undefined;

  const configWith = ({ allowLinkManagement }: { allowLinkManagement: boolean }): CheckstackConfig => ({
    baseUrl: env.baseUrl,
    tokenEncryptionSecret: 'live-registration-secret',
    tokenEncryptionSecretSource: 'config',
    backendBaseUrl: env.redirectBase,
    allowLinkManagement,
    allowScaffolderActions: false,
  });

  /** Start the plugin's routes like a backend boot, and return their base URL. */
  const boot = async ({ config }: { config: CheckstackConfig }) => {
    const redirectUri = redirectUriFor({
      backendBaseUrl: config.backendBaseUrl,
      redirectPath: BACKSTAGE_OAUTH_REDIRECT_PATH,
    });
    // Every live suite registers clients and Checkstack rate-limits it: a failed
    // attempt holds the next one back, so wait it out, up to a deadline.
    const deadline = Date.now() + 200_000;
    let client = await resolveRegistration({ config, tokenStore: store, fetchImpl: fetch, redirectUri, logger });
    while (!client) {
      if (Date.now() > deadline) throw new Error('Checkstack did not register the client in time.');
      await new Promise(resolve => setTimeout(resolve, 10_000));
      client = await resolveRegistration({ config, tokenStore: store, fetchImpl: fetch, redirectUri, logger });
    }

    server?.close();
    const app = express();
    const deps = { fetchImpl: fetch, baseUrl: config.baseUrl };
    app.use(
      '/api/checkstack',
      createRouter({
        config,
        tokenStore: store,
        embedProxy: new EmbedProxy(deps),
        linkReviewProxy: new LinkReviewProxy(deps),
        actionsProxy: new ActionsProxy(deps),
        fetchImpl: fetch,
        logger,
        httpAuth: {
          credentials: async () => ({
            principal: { type: 'user', userEntityRef: 'user:default/jane' },
          }),
        } as never,
      }),
    );
    server = app.listen(0);
    return {
      clientId: client.clientId,
      routes: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/checkstack`,
    };
  };

  const connect = async ({ routes }: { routes: string }) => {
    const start = await fetch(`${routes}/connect/start`, { method: 'POST' });
    const { authorizationUrl } = (await start.json()) as { authorizationUrl: string };
    const callback = await approve({
      baseUrl: env.baseUrl,
      sessionCookie: admin.sessionCookie,
      authorizationUrl,
    });
    const done = await fetch(`${routes}/oauth/callback${callback.search}`);
    expect(done.status).toBe(200);
  };

  const connection = async ({ routes }: { routes: string }) =>
    (await (await fetch(`${routes}/connection`)).json()) as {
      connected: boolean;
      canManage?: boolean;
    };

  beforeAll(async () => {
    await admin.ensureAdmin({ email: env.adminEmail, password: env.adminPassword });
    await admin.enableOAuth();
    dir = mkdtempSync(join(tmpdir(), 'checkstack-live-registration-'));
    knex = knexFactory({
      client: 'better-sqlite3',
      connection: { filename: join(dir, 'plugin.sqlite') },
      useNullAsDefault: true,
    });
    await migrate({ knex });
    store = new CheckstackTokenStore({ knex, key: deriveKey({ secret: 'live-registration-secret' }) });
  }, 60_000);

  afterAll(async () => {
    server?.close();
    // Undefined when the set-up failed, and its own error is the one to see.
    if (!knex) return;
    await knex.destroy();
    rmSync(dir, { recursive: true, force: true });
  });

  it('registers again, asks to connect again, and then lets the person manage links', async () => {
    const before = await boot({ config: configWith({ allowLinkManagement: false }) });
    await connect(before);
    expect(await connection(before)).toMatchObject({ connected: true, canManage: false });

    const after = await boot({ config: configWith({ allowLinkManagement: true }) });
    expect(after.clientId).not.toBe(before.clientId);
    expect(await connection(after)).toMatchObject({ connected: false });
    expect((await fetch(`${after.routes}/links/review`)).status).toBe(401);

    await connect(after);
    expect(await connection(after)).toMatchObject({ connected: true, canManage: true });
    expect((await fetch(`${after.routes}/links/review`)).status).toBe(200);
  }, 500_000);
});
