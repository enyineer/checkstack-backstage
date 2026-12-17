import {
  ACTIONS_CALL_PATH,
  ACTION_WRITE_PROCEDURES,
  acceptSuggestedLinkInputSchema,
  actionCallInputSchema,
  getLinkReviewEntryInputSchema,
  listWidgetsInputSchema,
  rejectEntityLinkInputSchema,
  resolveEntityLinksInputSchema,
  resolveWidgetDataInputSchema,
  restoreEntityLinkInputSchema,
  scopesAllowLinkManagement,
  scopesAllowScaffolderActions,
} from '@checkstack/backstage-plugin-common';
import type {
  HttpAuthService,
  LoggerService,
} from '@backstage/backend-plugin-api';
import { Router, json } from 'express';
import type { Request, Response } from 'express';

import type { CheckstackConfig } from './config';
import { redirectUriFor } from './dcr';
import { ActionCallError, ActionsProxy } from './actions-proxy';
import { EmbedProxy } from './embed-proxy';
import { EmbedDeniedError, EmbedUnauthorizedError } from './orpc-transport';
import type { LinkReviewProxy } from './link-review-proxy';
import {
  buildAuthorizationUrl,
  createPkcePair,
  createState,
  exchangeCode,
  refreshAccessToken,
  revokeToken,
} from './oauth';
import { buildSetupCheck } from './setup-check';
import { fetchCurrentUserProfile } from './profile';
import type { CheckstackTokenStore, StoredClient } from './token-store';

/**
 * The HTTP routes of the Checkstack backend plugin.
 *
 * Every route that touches Checkstack reads AS the signed-in viewer: the backend
 * resolves the viewer's stored token, refreshes it single-flight when needed and
 * proxies the call. Tokens are never returned to the frontend. The `state` of
 * the OAuth flow is a single-use row in the shared database, so a callback that
 * lands on any pod completes the same flow.
 */

export interface RouterOptions {
  config: CheckstackConfig;
  tokenStore: CheckstackTokenStore;
  embedProxy: EmbedProxy;
  /** The proxy of the Checkstack linking procedures (link review Link/Reject). */
  linkReviewProxy: LinkReviewProxy;
  /** The proxy of the scaffolder action calls (served only with `allowScaffolderActions`). */
  actionsProxy: ActionsProxy;
  fetchImpl: typeof fetch;
  logger: LoggerService;
  httpAuth: HttpAuthService;
  /** The registered (or static) client, resolved once at startup. */
  registration?: {
    method: 'dynamic_client_registration' | 'static';
    clientId: string;
  };
}

const POPUP_CLOSE_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Checkstack</title></head>
<body style="font-family: system-ui, sans-serif; padding: 2rem;">
<p>Connected to Checkstack. You can close this window.</p>
<script>
  // The opener may be on a different origin (split-origin deployment, dev
  // server), so a direct window.opener.location.reload() is blocked. Post a
  // message instead; the opener reloads on receipt. The same-origin reload is
  // kept as a best-effort fallback.
  try {
    if (window.opener) {
      window.opener.postMessage({ type: 'checkstack:connected' }, '*');
      try { window.opener.location.reload(); } catch (e) {}
    }
  } catch (e) {}
  window.close();
</script>
</body></html>`;

export function createRouter(options: RouterOptions): Router {
  const {
    config,
    tokenStore,
    embedProxy,
    linkReviewProxy,
    actionsProxy,
    fetchImpl,
    logger,
    httpAuth,
    registration,
  } = options;
  const router = Router();
  // The proxy routes read a JSON body; Backstage's httpRouter does not parse
  // bodies for plugin routers, so parse here (bounded).
  router.use(json({ limit: '1mb' }));
  const redirectUri = redirectUriFor({
    backendBaseUrl: config.backendBaseUrl,
    redirectPath: '/api/checkstack/oauth/callback',
  });

  const userEntityRefOf = async (req: Request): Promise<string | undefined> => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const principal = credentials.principal;
    return principal.type === 'user' ? principal.userEntityRef : undefined;
  };

  const resolveClient = async (): Promise<StoredClient | undefined> => {
    const stored = await tokenStore.getClient({ baseUrl: config.baseUrl });
    if (stored) return stored;
    if (config.clientId && config.clientSecret) {
      const client: StoredClient = {
        clientId: config.clientId,
        clientSecret: config.clientSecret,
        method: 'static',
      };
      await tokenStore.saveClient({ baseUrl: config.baseUrl, client });
      return client;
    }
    return undefined;
  };

  const connectionStateOf = async (userEntityRef: string) => {
    const client = await resolveClient();
    const tokens = client
      ? await tokenStore.getTokens({
          userEntityRef,
          baseUrl: config.baseUrl,
          clientId: client.clientId,
        })
      : undefined;
    return { client, tokens };
  };

  /**
   * Run `fn` with a valid access token for the viewer, refreshing it
   * single-flight when it is expired or about to expire.
   */
  const withAccessToken = async <T>(
    userEntityRef: string,
    fn: (accessToken: string) => Promise<T>,
  ): Promise<T> => {
    const client = await resolveClient();
    if (!client) throw new EmbedUnauthorizedError();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const tokens = await tokenStore.getTokens({
        userEntityRef,
        baseUrl: config.baseUrl,
        clientId: client.clientId,
      });
      if (!tokens) throw new EmbedUnauthorizedError();
      const fresh =
        tokens.accessToken !== undefined &&
        tokens.accessTokenExpiresAt !== undefined &&
        tokens.accessTokenExpiresAt > Date.now() + 30_000;
      if (fresh && tokens.accessToken) {
        return fn(tokens.accessToken);
      }
      const lockKey = `${userEntityRef}|${config.baseUrl}|${client.clientId}`;
      const owner = `${process.pid}-${Date.now()}`;
      const acquired = await tokenStore.acquireRefreshLock({
        lockKey,
        owner,
        ttlMs: 15_000,
      });
      if (!acquired) {
        await new Promise(resolve => setTimeout(resolve, 250));
        continue;
      }
      try {
        const refreshed = await refreshAccessToken({
          fetchImpl,
          baseUrl: config.baseUrl,
          clientId: client.clientId,
          clientSecret: client.clientSecret,
          refreshToken: tokens.refreshToken,
        });
        await tokenStore.saveTokens({
          tokens: {
            userEntityRef,
            baseUrl: config.baseUrl,
            clientId: client.clientId,
            refreshToken: refreshed.refreshToken ?? tokens.refreshToken,
            accessToken: refreshed.accessToken,
            accessTokenExpiresAt: refreshed.expiresInSeconds
              ? Date.now() + refreshed.expiresInSeconds * 1000
              : undefined,
            scopes: refreshed.scopes,
            identity: refreshed.identity ?? tokens.identity,
          },
        });
        return fn(refreshed.accessToken);
      } finally {
        await tokenStore.releaseRefreshLock({ lockKey, owner });
      }
    }
    throw new EmbedUnauthorizedError();
  };

  const handleEmbed = async <T>(
    req: Request,
    res: Response,
    run: (accessToken: string) => Promise<T>,
  ): Promise<void> => {
    const userEntityRef = await userEntityRefOf(req);
    if (!userEntityRef) {
      res.status(401).json({ error: 'user credentials required' });
      return;
    }
    try {
      const result = await withAccessToken(userEntityRef, run);
      res.json(result);
    } catch (error) {
      if (error instanceof EmbedUnauthorizedError) {
        res.status(401).json({ error: error.message });
        return;
      }
      if (error instanceof EmbedDeniedError) {
        res.status(403).json({ error: error.message });
        return;
      }
      logger.error(`Checkstack embed proxy failed: ${String(error)}`);
      res.status(502).json({ error: 'Checkstack is unreachable.' });
    }
  };

  router.get('/connection', async (req, res) => {
    const userEntityRef = await userEntityRefOf(req);
    if (!userEntityRef) {
      res.status(401).json({ error: 'user credentials required' });
      return;
    }
    const { tokens } = await connectionStateOf(userEntityRef);
    if (!tokens) {
      res.json({ connected: false, userRef: userEntityRef });
      return;
    }
    // Name the connected person, not their raw Checkstack user id: read the
    // viewer's own profile AS the viewer (a failure falls back to id_token claims).
    const profile = await withAccessToken(userEntityRef, accessToken =>
      fetchCurrentUserProfile({
        fetchImpl,
        baseUrl: config.baseUrl,
        accessToken,
      }),
    ).catch(() => undefined);
    res.json({
      connected: true,
      userRef: userEntityRef,
      method: 'connect',
      notificationsEnabled: true,
      // The link review's writes need the `catalog.system.manage` rule. The
      // plugin requests the read-only level unless `checkstack.allowLinkManagement`
      // is on, so this is false until the viewer (re)connects with it; the
      // surfaces then hide the actions (a denied action is never shown).
      canManage: scopesAllowLinkManagement({ scopes: tokens.scopes }),
      ...(config.allowScaffolderActions
        ? { canScaffold: scopesAllowScaffolderActions({ scopes: tokens.scopes }) }
        : {}),
      checkstackUser: {
        id: profile?.id ?? tokens.identity?.sub ?? userEntityRef,
        name: profile?.name ?? tokens.identity?.name ?? tokens.identity?.sub ?? userEntityRef,
        email: profile?.email ?? tokens.identity?.email,
      },
    });
  });

  router.post('/connect/start', async (req, res) => {
    const userEntityRef = await userEntityRefOf(req);
    if (!userEntityRef) {
      res.status(401).json({ error: 'user credentials required' });
      return;
    }
    const client = await resolveClient();
    if (!client) {
      res.status(409).json({
        error:
          'Checkstack client is not registered yet. Enable DCR or set checkstack.clientId and checkstack.clientSecret.',
      });
      return;
    }
    const { verifier, challenge } = createPkcePair();
    const state = createState();
    await tokenStore.createState({
      state,
      payload: {
        userEntityRef,
        baseUrl: config.baseUrl,
        codeVerifier: verifier,
        redirectUri,
      },
    });
    res.json({
      authorizationUrl: buildAuthorizationUrl({
        baseUrl: config.baseUrl,
        clientId: client.clientId,
        redirectUri,
        state,
        codeChallenge: challenge,
        manageLinks: config.allowLinkManagement,
        scaffolderActions: config.allowScaffolderActions,
      }),
    });
  });

  router.get('/oauth/callback', async (req, res) => {
    const { code, state } = req.query;
    if (typeof code !== 'string' || typeof state !== 'string') {
      res.status(400).send('Missing code or state.');
      return;
    }
    const stored = await tokenStore.consumeState({ state });
    if (!stored) {
      // A REPLAYED callback: some browsers (and dev servers) request the
      // callback twice, and the second request finds the state already
      // consumed. Never exchange the code a second time (single-use tokens),
      // but close the pop-up cleanly so the opener still refreshes. A state we
      // have never seen stays a hard 400.
      if (await tokenStore.hasState({ state })) {
        if (!res.headersSent) res.type('html').send(POPUP_CLOSE_HTML);
        return;
      }
      res.status(400).send('Unknown or already-used state.');
      return;
    }
    const client = await resolveClient();
    if (!client) {
      res.status(409).send('Checkstack client is not registered yet.');
      return;
    }
    try {
      const tokens = await exchangeCode({
        fetchImpl,
        baseUrl: config.baseUrl,
        clientId: client.clientId,
        clientSecret: client.clientSecret,
        code,
        codeVerifier: stored.codeVerifier,
        redirectUri: stored.redirectUri,
      });
      await tokenStore.saveTokens({
        tokens: {
          userEntityRef: stored.userEntityRef,
          baseUrl: stored.baseUrl,
          clientId: client.clientId,
          refreshToken: tokens.refreshToken ?? '',
          accessToken: tokens.accessToken,
          accessTokenExpiresAt: tokens.expiresInSeconds
            ? Date.now() + tokens.expiresInSeconds * 1000
            : undefined,
          scopes: tokens.scopes,
          identity: tokens.identity,
        },
      });
      res.type('html').send(POPUP_CLOSE_HTML);
    } catch (error) {
      logger.error(`Checkstack OAuth callback failed: ${String(error)}`);
      res.status(502).send('Checkstack token exchange failed.');
    }
  });

  router.post('/disconnect', async (req, res) => {
    const userEntityRef = await userEntityRefOf(req);
    if (!userEntityRef) {
      res.status(401).json({ error: 'user credentials required' });
      return;
    }
    const { client, tokens } = await connectionStateOf(userEntityRef);
    if (client && tokens) {
      try {
        await revokeToken({
          fetchImpl,
          baseUrl: config.baseUrl,
          clientId: client.clientId,
          clientSecret: client.clientSecret,
          token: tokens.refreshToken,
        });
      } catch (error) {
        logger.warn(`Checkstack token revocation failed: ${String(error)}`);
      }
    }
    await tokenStore.deleteTokens({ userEntityRef, baseUrl: config.baseUrl });
    res.json({ disconnected: true });
  });

  router.get('/setup-check', async (req, res) => {
    const userEntityRef = await userEntityRefOf(req);
    if (!userEntityRef) {
      res.status(401).json({ error: 'user credentials required' });
      return;
    }
    const { tokens } = await connectionStateOf(userEntityRef);
    res.json(
      await buildSetupCheck({
        config,
        fetchImpl,
        registration,
        connected: tokens !== undefined,
      }),
    );
  });

  router.post('/embed/listWidgets', async (req, res) => {
    const body: unknown = req.body;
    await handleEmbed(req, res, accessToken =>
      embedProxy.listWidgets({
        accessToken,
        input: listWidgetsInputSchema.parse(body),
      }),
    );
  });

  router.post('/embed/resolveWidgetData', async (req, res) => {
    const body: unknown = req.body;
    await handleEmbed(req, res, accessToken =>
      embedProxy.resolveWidgetData({
        accessToken,
        input: resolveWidgetDataInputSchema.parse(body),
      }),
    );
  });

  router.post('/embed/resolveEntityLinks', async (req, res) => {
    const body: unknown = req.body;
    await handleEmbed(req, res, accessToken =>
      embedProxy.resolveEntityLinks({
        accessToken,
        input: resolveEntityLinksInputSchema.parse(body),
      }),
    );
  });

  // The link review Link/Reject actions. They are Checkstack procedures, gated
  // on the viewer's own manage rights on the named system, proxied AS the viewer.
  router.get('/links/review', async (req, res) => {
    await handleEmbed(req, res, accessToken =>
      linkReviewProxy.listLinkReview({ accessToken }),
    );
  });

  router.post('/links/accept', async (req, res) => {
    const body: unknown = req.body;
    await handleEmbed(req, res, accessToken =>
      linkReviewProxy.acceptSuggestedLink({
        accessToken,
        input: acceptSuggestedLinkInputSchema.parse(body),
      }),
    );
  });

  router.post('/links/reject', async (req, res) => {
    const body: unknown = req.body;
    await handleEmbed(req, res, accessToken =>
      linkReviewProxy.rejectEntityLink({
        accessToken,
        input: rejectEntityLinkInputSchema.parse(body),
      }),
    );
  });

  router.post('/links/restore', async (req, res) => {
    const body: unknown = req.body;
    await handleEmbed(req, res, accessToken =>
      linkReviewProxy.restoreEntityLink({
        accessToken,
        input: restoreEntityLinkInputSchema.parse(body),
      }),
    );
  });

  router.post('/links/entry', async (req, res) => {
    const body: unknown = req.body;
    await handleEmbed(req, res, accessToken =>
      linkReviewProxy.getLinkReviewEntry({
        accessToken,
        input: getLinkReviewEntryInputSchema.parse(body),
      }),
    );
  });

  // The scaffolder actions' route. The module calls it with an on-behalf-of
  // token for the template runner, so `userEntityRefOf` is the RUNNER, and the
  // call uses the runner's own Checkstack token: there is no service identity.
  // Every refusal carries a stable `code` and a message a template author can
  // act on.
  router.post(ACTIONS_CALL_PATH, async (req, res) => {
    if (!config.allowScaffolderActions) {
      res.status(403).json({
        code: 'scaffolder-actions-disabled',
        message:
          'The Checkstack scaffolder actions are off. Set `checkstack.allowScaffolderActions: true` in app-config.yaml.',
      });
      return;
    }
    const userEntityRef = await userEntityRefOf(req);
    if (!userEntityRef) {
      res.status(401).json({
        code: 'not-connected',
        message:
          'The Checkstack scaffolder actions run as the person who started the template. This run has no signed-in user.',
      });
      return;
    }
    const parsed = actionCallInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'checkstack-error',
        status: 400,
        message: `Not an allowed Checkstack call: ${parsed.error.issues.map(issue => issue.message).join('; ')}`,
      });
      return;
    }
    const { procedure, input } = parsed.data;
    const { tokens } = await connectionStateOf(userEntityRef);
    if (!tokens) {
      res.status(401).json({
        code: 'not-connected',
        message: `${userEntityRef} has not connected a Checkstack account. Open the Checkstack page in Backstage (/checkstack), choose Connect Checkstack, then run the template again.`,
      });
      return;
    }
    if (
      ACTION_WRITE_PROCEDURES.includes(procedure) &&
      !scopesAllowScaffolderActions({ scopes: tokens.scopes })
    ) {
      res.status(403).json({
        code: 'missing-scope',
        message: `${userEntityRef} connected Checkstack before the scaffolder actions were enabled, so the connection is read-only. Reconnect Checkstack from /checkstack in Backstage, then run the template again.`,
      });
      return;
    }
    try {
      const output = await withAccessToken(userEntityRef, accessToken =>
        actionsProxy.call({ accessToken, procedure, input }),
      );
      res.json({ output });
    } catch (error) {
      if (error instanceof EmbedUnauthorizedError) {
        res.status(401).json({ code: 'not-connected', message: error.message });
        return;
      }
      if (error instanceof ActionCallError) {
        res.status(error.status === 403 ? 403 : 422).json({
          code: error.status === 403 ? 'denied' : 'checkstack-error',
          status: error.status,
          message: error.message,
        });
        return;
      }
      logger.error(`Checkstack scaffolder action ${procedure} failed: ${String(error)}`);
      res.status(502).json({ code: 'unreachable', message: 'Checkstack is unreachable.' });
    }
  });

  return router;
}
