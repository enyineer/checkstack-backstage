import { BACKSTAGE_OAUTH_REDIRECT_PATH } from '@checkstack/backstage-plugin-common';

import { registerClient } from '../dcr';
import {
  buildAuthorizationUrl,
  createPkcePair,
  createState,
  exchangeCode,
  type TokenResponse,
} from '../oauth';
import { registrationScopes } from '../registration';
import { consentScope, type ConsentLevel } from './consent-scope';

/**
 * Drive the plugin's real OAuth code, headless, against a live Checkstack.
 *
 * The plugin's own functions build the DCR request, the authorization URL and
 * the token exchange; only the BROWSER steps (sign in, click Allow) are replaced
 * by the signed-in admin's session cookie and a POST to the consent endpoint the
 * Checkstack consent page itself calls, with what that page would approve.
 */

export interface ConnectedViewer {
  clientId: string;
  tokens: TokenResponse;
  scopes: string[];
}

/** Register a client the way the plugin does (DCR, confidential). */
export async function registerBackstageClient({
  baseUrl,
  redirectBase,
  manageLinks,
  scaffolderActions = false,
}: {
  baseUrl: string;
  redirectBase: string;
  manageLinks: boolean;
  scaffolderActions?: boolean;
}) {
  const redirectUri = `${redirectBase}${BACKSTAGE_OAUTH_REDIRECT_PATH}`;
  // Checkstack rate-limits Dynamic Client Registration, and every live suite
  // registers clients: wait out the window instead of failing the suite.
  for (let attempt = 0; ; attempt += 1) {
    try {
      const result = await registerClient({
        fetchImpl: fetch,
        baseUrl,
        redirectUri,
        scopes: registrationScopes({
          config: {
            allowLinkManagement: manageLinks,
            allowScaffolderActions: scaffolderActions,
          },
        }),
      });
      return { client: result.client, redirectUri };
    } catch (error) {
      const limited = error instanceof Error && error.message.includes('429');
      if (!limited || attempt >= 8) throw error;
      await new Promise(resolve => setTimeout(resolve, 15_000));
    }
  }
}

/**
 * The browser steps of a Connect: open the authorization URL and click Allow.
 * Returns the callback URL Checkstack sends the browser to.
 */
export async function approve({
  baseUrl,
  sessionCookie,
  authorizationUrl,
  level,
}: {
  baseUrl: string;
  sessionCookie: string;
  authorizationUrl: string;
  level?: ConsentLevel;
}): Promise<URL> {
  const requestedScope = new URL(authorizationUrl).searchParams.get('scope') ?? '';
  const authorize = await fetch(authorizationUrl, {
    redirect: 'manual',
    headers: { cookie: sessionCookie },
  });
  const consentRedirect = await redirectOf({ baseUrl, response: authorize });
  // A repeat authorization of an already-approved client skips consent.
  if (!consentRedirect.pathname.startsWith('/auth/oauth-consent')) return consentRedirect;

  const consent = await fetch(`${baseUrl}/api/auth/oauth2/consent`, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      cookie: sessionCookie,
      'content-type': 'application/json',
      origin: baseUrl,
    },
    body: JSON.stringify({
      accept: true,
      scope: consentScope({ requestedScope, level }),
      oauth_query: consentRedirect.search.slice(1),
    }),
  });
  return redirectOf({ baseUrl, response: consent });
}

/** Authorize as the signed-in admin and exchange the code, like Connect. */
export async function connectViewer({
  baseUrl,
  sessionCookie,
  client,
  redirectUri,
  manageLinks,
  scaffolderActions = false,
  level,
}: {
  baseUrl: string;
  sessionCookie: string;
  client: { clientId: string; clientSecret: string };
  redirectUri: string;
  manageLinks: boolean;
  scaffolderActions?: boolean;
  /** The level picked on the consent page; the preselected one when left out. */
  level?: ConsentLevel;
}): Promise<ConnectedViewer> {
  const { verifier, challenge } = createPkcePair();
  const state = createState();
  const authorizationUrl = buildAuthorizationUrl({
    baseUrl,
    clientId: client.clientId,
    redirectUri,
    state,
    codeChallenge: challenge,
    manageLinks,
    scaffolderActions,
  });
  const callbackUrl = await approve({ baseUrl, sessionCookie, authorizationUrl, level });

  if (callbackUrl.searchParams.get('state') !== state) {
    throw new Error(`OAuth state mismatch in ${callbackUrl.toString()}`);
  }
  const code = callbackUrl.searchParams.get('code');
  if (!code) throw new Error(`No authorization code in ${callbackUrl.toString()}`);

  const tokens = await exchangeCode({
    fetchImpl: fetch,
    baseUrl,
    clientId: client.clientId,
    clientSecret: client.clientSecret,
    code,
    codeVerifier: verifier,
    redirectUri,
  });
  return { clientId: client.clientId, tokens, scopes: tokens.scopes };
}

/** The redirect a response asks for: a `Location` header or a `{ redirect, url }` body. */
async function redirectOf({
  baseUrl,
  response,
}: {
  baseUrl: string;
  response: Response;
}): Promise<URL> {
  const location = response.headers.get('location');
  if (location) return new URL(location, baseUrl);
  const body = (await response.json()) as { redirect?: boolean; url?: string };
  if (!body.redirect || !body.url) {
    throw new Error(`Expected a redirect, got HTTP ${response.status}`);
  }
  return new URL(body.url, baseUrl);
}
