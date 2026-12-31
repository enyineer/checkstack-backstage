import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

import express from 'express';
import knexFactory from 'knex';
import type { Knex } from 'knex';

import type { CheckstackConfig } from './config';
import { deriveKey } from './crypto';
import { ActionsProxy } from './actions-proxy';
import { EmbedProxy } from './embed-proxy';
import { LinkReviewProxy } from './link-review-proxy';
import { createRouter } from './router';
import { migrate } from './schema';
import { CheckstackTokenStore } from './token-store';

/**
 * The backend routes, end to end over a real HTTP server.
 *
 * A fake Checkstack serves the token endpoint, the embed read procedures and the
 * revocation endpoint; a fake `httpAuth` reports a fixed Backstage user. The
 * test proves the flow the plan requires: Connect starts an OAuth pop-up, the
 * callback stores the tokens server-side, reads go through the viewer's token,
 * a denied read is a 403 (so the surface renders nothing) and disconnect revokes
 * and forgets the tokens.
 */

const config: CheckstackConfig = {
  baseUrl: 'https://checkstack.example.com',
  clientId: 'static-id',
  clientSecret: 'static-secret',
  tokenEncryptionSecret: 'test-secret',
  tokenEncryptionSecretSource: 'config',
  backendBaseUrl: 'https://backstage.example.com',
  allowLinkManagement: false,
  allowScaffolderActions: false,
};

const jsonResponse = ({ status, body }: { status: number; body: unknown }) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const makeCheckstackFetch = ({ tokenScope }: { tokenScope: () => string }) => {
  const calls: string[] = [];
  const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
    const target = String(url);
    calls.push(`${init?.method ?? 'GET'} ${target}`);
    if (target.endsWith('/api/auth/oauth2/token')) {
      const idToken = `h.${Buffer.from(JSON.stringify({ sub: 'u1', name: 'Jane Doe' })).toString('base64')}.s`;
      return jsonResponse({
        status: 200,
        body: { access_token: 'at', refresh_token: 'rt', expires_in: 3600, scope: tokenScope(), id_token: idToken },
      });
    }
    if (target.endsWith('/api/embed/v1/listWidgets')) {
      return jsonResponse({
        status: 200,
        body: {
          json: [
            {
              id: 'health.overview',
              surface: 'entity-section',
              title: 'Health',
              appliesTo: {},
              environment: 'production',
              layout: { version: 1, root: { type: 'text', markdown: 'ok' } },
            },
          ],
        },
      });
    }
    if (target.endsWith('/api/embed/v1/resolveWidgetData')) {
      return new Response('', { status: 403 });
    }
    if (target.endsWith('/api/backstage/v1/listLinkReview')) {
      return jsonResponse({
        status: 200,
        body: {
          json: {
            claims: [
              {
                entityRef: 'component:default/payments-api',
                systemId: 'sys_1',
                systemName: 'Payments API',
                provenance: 'annotation',
                location: 'linked by annotation in url:https://github.com/acme/payments/catalog-info.yaml',
                ignored: false,
              },
            ],
            suggestions: [
              {
                entityRef: 'component:default/search',
                systemId: 'sys_2',
                systemName: 'Search',
                reason: 'similar-name',
              },
            ],
            ignored: [],
          },
        },
      });
    }
    if (target.endsWith('/api/backstage/v1/rejectEntityLink')) {
      return jsonResponse({ status: 200, body: { json: { ignored: true } } });
    }
    if (target.endsWith('/api/backstage/v1/restoreEntityLink')) {
      return jsonResponse({ status: 200, body: { json: { restored: true } } });
    }
    if (target.endsWith('/api/backstage/v1/acceptSuggestedLink')) {
      return jsonResponse({
        status: 200,
        body: {
          json: {
            entityRef: 'component:default/search',
            systemId: 'sys_2',
            systemName: 'Search',
            provenance: 'annotation',
            location: 'accepted in Backstage for component:default/search',
            ignored: false,
          },
        },
      });
    }
    if (target.endsWith('/api/auth/oauth2/revoke')) {
      return new Response('', { status: 200 });
    }
    if (target.includes('/api/embed/v1/schemas/')) {
      return new Response(JSON.stringify({ properties: { version: { const: 1 } } }), {
        status: 200,
      });
    }
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
  return { fetchImpl, calls };
};

describe('checkstack backend router', () => {
  let dir: string;
  let knex: Knex;
  let server: Server;
  let base: string;
  let checkstack: ReturnType<typeof makeCheckstackFetch>;
  let currentTokenScope = 'openid';

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'checkstack-router-'));
    knex = knexFactory({
      client: 'better-sqlite3',
      connection: { filename: join(dir, 'router.sqlite') },
      useNullAsDefault: true,
    });
    await migrate({ knex });
    const tokenStore = new CheckstackTokenStore({
      knex,
      key: deriveKey({ secret: config.tokenEncryptionSecret }),
    });
    checkstack = makeCheckstackFetch({ tokenScope: () => currentTokenScope });

    const app = express();
    app.use(express.json());
    app.use(
      '/api/checkstack',
      createRouter({
        config,
        tokenStore,
        embedProxy: new EmbedProxy({ fetchImpl: checkstack.fetchImpl, baseUrl: config.baseUrl }),
        linkReviewProxy: new LinkReviewProxy({ fetchImpl: checkstack.fetchImpl, baseUrl: config.baseUrl }),
        actionsProxy: new ActionsProxy({ fetchImpl: checkstack.fetchImpl, baseUrl: config.baseUrl }),
        fetchImpl: checkstack.fetchImpl,
        logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn(), child: jest.fn() } as never,
        httpAuth: {
          credentials: async () => ({
            principal: { type: 'user', userEntityRef: 'user:default/jane' },
          }),
        } as never,
      }),
    );
    server = app.listen(0);
    const address = server.address() as AddressInfo;
    base = `http://127.0.0.1:${address.port}/api/checkstack`;
  });

  afterEach(async () => {
    currentTokenScope = 'openid';
    await new Promise<void>(resolve => server.close(() => resolve()));
    await knex.destroy();
    rmSync(dir, { recursive: true, force: true });
  });

  it('reports not connected before the flow runs', async () => {
    const response = await fetch(`${base}/connection`);
    expect(await response.json()).toEqual({
      connected: false,
      userRef: 'user:default/jane',
    });
  });

  it('starts the Connect flow with a Checkstack authorization URL', async () => {
    const response = await fetch(`${base}/connect/start`, { method: 'POST' });
    const body = (await response.json()) as { authorizationUrl: string };
    const url = new URL(body.authorizationUrl);
    expect(url.pathname).toBe('/api/auth/oauth2/authorize');
    expect(url.searchParams.get('client_id')).toBe('static-id');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'https://backstage.example.com/api/checkstack/oauth/callback',
    );
  });

  it('reports canManage once the token carries the link-management rule', async () => {
    // The token Checkstack issues was granted catalog.system.manage.
    currentTokenScope = 'openid checkstack:read checkstack:level:safe catalog.system.manage';
    const start = await fetch(`${base}/connect/start`, { method: 'POST' });
    const { authorizationUrl } = (await start.json()) as { authorizationUrl: string };
    const state = new URL(authorizationUrl).searchParams.get('state');
    await fetch(`${base}/oauth/callback?code=the-code&state=${state}`);
    expect(await (await fetch(`${base}/connection`)).json()).toMatchObject({
      connected: true,
      canManage: true,
    });
  });

  it('reports no canManage for the rule without a level that allows changes', async () => {
    currentTokenScope = 'openid checkstack:read checkstack:write:none catalog.system.manage';
    const start = await fetch(`${base}/connect/start`, { method: 'POST' });
    const { authorizationUrl } = (await start.json()) as { authorizationUrl: string };
    const state = new URL(authorizationUrl).searchParams.get('state');
    await fetch(`${base}/oauth/callback?code=the-code&state=${state}`);
    expect(await (await fetch(`${base}/connection`)).json()).toMatchObject({
      connected: true,
      canManage: false,
    });
  });

  it('completes the callback and then reads as the viewer', async () => {
    const start = await fetch(`${base}/connect/start`, { method: 'POST' });
    const { authorizationUrl } = (await start.json()) as { authorizationUrl: string };
    const state = new URL(authorizationUrl).searchParams.get('state');

    const callback = await fetch(
      `${base}/oauth/callback?code=the-code&state=${state}`,
    );
    expect(callback.status).toBe(200);
    expect(await callback.text()).toContain('Connected to Checkstack');

    const connection = await fetch(`${base}/connection`);
    expect(await connection.json()).toMatchObject({
      connected: true,
      // The fake token carries only `openid`, so the connection is read-only
      // and the link review hides its manage actions.
      canManage: false,
      checkstackUser: { id: 'u1', name: 'Jane Doe' },
    });

    const widgets = await fetch(`${base}/embed/listWidgets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ surface: 'entity-section', entityRef: 'component:default/x', environment: 'production' }),
    });
    expect(widgets.status).toBe(200);
    const list = (await widgets.json()) as Array<{ id: string }>;
    expect(list[0].id).toBe('health.overview');
  });

  it('closes a replayed callback without minting a second token', async () => {
    const start = await fetch(`${base}/connect/start`, { method: 'POST' });
    const { authorizationUrl } = (await start.json()) as { authorizationUrl: string };
    const state = new URL(authorizationUrl).searchParams.get('state');
    const first = await fetch(`${base}/oauth/callback?code=c&state=${state}`);
    expect(first.status).toBe(200);

    // Some browsers (and dev servers) request the callback twice. The replay
    // finds the state consumed: it closes the pop-up so the opener refreshes,
    // but never exchanges the code again.
    const replay = await fetch(`${base}/oauth/callback?code=c&state=${state}`);
    expect(replay.status).toBe(200);
    expect(await replay.text()).toContain('Connected to Checkstack');

    const tokenCalls = checkstack.calls.filter(call =>
      call.endsWith('/api/auth/oauth2/token'),
    );
    expect(tokenCalls).toHaveLength(1);
  });

  it('rejects a callback for a state that was never issued', async () => {
    const unknown = await fetch(`${base}/oauth/callback?code=c&state=never-issued`);
    expect(unknown.status).toBe(400);
    expect(await unknown.text()).toContain('Unknown or already-used state');
  });

  it('maps a denied read to 403 so the surface renders nothing', async () => {
    const start = await fetch(`${base}/connect/start`, { method: 'POST' });
    const { authorizationUrl } = (await start.json()) as { authorizationUrl: string };
    const state = new URL(authorizationUrl).searchParams.get('state');
    await fetch(`${base}/oauth/callback?code=c&state=${state}`);

    const denied = await fetch(`${base}/embed/resolveWidgetData`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ widgetId: 'w', entityRef: 'component:default/x', environment: 'production' }),
    });
    expect(denied.status).toBe(403);
  });

  it('refuses an overview filter that is not a group id or a flag, before calling Checkstack', async () => {
    const start = await fetch(`${base}/connect/start`, { method: 'POST' });
    const { authorizationUrl } = (await start.json()) as { authorizationUrl: string };
    const state = new URL(authorizationUrl).searchParams.get('state');
    await fetch(`${base}/oauth/callback?code=c&state=${state}`);
    const before = checkstack.calls.length;

    const response = await fetch(`${base}/embed/resolveWidgetData`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        widgetId: 'healthcheck.fleetHealth',
        entityRef: 'user:default/alex',
        environment: 'production',
        filter: { groupId: 'x'.repeat(500) },
      }),
    });
    expect(response.ok).toBe(false);
    expect(checkstack.calls.slice(before).some(call => call.endsWith('/resolveWidgetData'))).toBe(false);
  });

  it('returns 401 for a read before connecting', async () => {
    const response = await fetch(`${base}/embed/listWidgets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ surface: 'home', environment: 'production' }),
    });
    expect(response.status).toBe(401);
  });

  it('serves the setup check', async () => {
    const response = await fetch(`${base}/setup-check`);
    const body = (await response.json()) as { baseUrl: string; items: unknown[] };
    expect(body.baseUrl).toBe('https://checkstack.example.com');
    expect(body.items.length).toBeGreaterThan(0);
  });

  it('proxies the link review AS the viewer and rejects a link', async () => {
    const start = await fetch(`${base}/connect/start`, { method: 'POST' });
    const { authorizationUrl } = (await start.json()) as { authorizationUrl: string };
    const state = new URL(authorizationUrl).searchParams.get('state');
    await fetch(`${base}/oauth/callback?code=c&state=${state}`);

    const review = await fetch(`${base}/links/review`);
    expect(review.status).toBe(200);
    const body = (await review.json()) as {
      claims: Array<{ entityRef: string }>;
      suggestions: Array<{ systemName: string }>;
    };
    expect(body.claims[0].entityRef).toBe('component:default/payments-api');
    expect(body.suggestions[0].systemName).toBe('Search');

    const rejected = await fetch(`${base}/links/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entityRef: 'component:default/payments-api',
        systemId: 'sys_1',
      }),
    });
    expect(rejected.status).toBe(200);
    expect(await rejected.json()).toEqual({ ignored: true });
  });

  it('returns 401 for the link review before connecting', async () => {
    const response = await fetch(`${base}/links/review`);
    expect(response.status).toBe(401);
  });

  it('disconnects, revoking the token and forgetting it', async () => {
    const start = await fetch(`${base}/connect/start`, { method: 'POST' });
    const { authorizationUrl } = (await start.json()) as { authorizationUrl: string };
    const state = new URL(authorizationUrl).searchParams.get('state');
    await fetch(`${base}/oauth/callback?code=c&state=${state}`);

    const disconnect = await fetch(`${base}/disconnect`, { method: 'POST' });
    expect(await disconnect.json()).toEqual({ disconnected: true });
    expect(checkstack.calls.some(call => call.includes('/api/auth/oauth2/revoke'))).toBe(true);

    const connection = await fetch(`${base}/connection`);
    expect(await connection.json()).toMatchObject({ connected: false });
  });
});
