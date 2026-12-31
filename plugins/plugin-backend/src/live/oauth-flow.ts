import {
  backstageOauthScopes,
  BACKSTAGE_OAUTH_REDIRECT_PATH,
} from '@checkstack/backstage-plugin-common';

import { registerClient } from '../dcr';
import {
  buildAuthorizationUrl,
  createPkcePair,
  createState,
  exchangeCode,
  type TokenResponse,
} from '../oauth';
import { consentScope } from './consent-scope';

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
        manageLinks,
        scaffolderActions,
      });
      return { client: result.client, redirectUri };
    } catch (error) {
      const limited = error instanceof Error && error.message.includes('429');
      if (!limited || attempt >= 8) throw error;
      await new Promise(resolve => setTimeout(resolve, 15_000));
    }
  }
}

/** Authorize as the signed-in admin and exchange the code, like Connect. */
export async function connectViewer({
  baseUrl,
  sessionCookie,
  client,
  redirectUri,
  manageLinks,
  scaffolderActions = false,
}: {
  baseUrl: string;
  sessionCookie: string;
  client: { clientId: string; clientSecret: string };
  redirectUri: string;
  manageLinks: boolean;
  scaffolderActions?: boolean;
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
  const requestedScope =
    new URL(authorizationUrl).searchParams.get('scope') ??
    backstageOauthScopes({ manageLinks, scaffolderActions }).join(' ');

  const authorize = await fetch(authorizationUrl, {
    redirect: 'manual',
    headers: { cookie: sessionCookie },
  });
  const consentRedirect = await redirectOf({ baseUrl, response: authorize });

  let callbackUrl: URL;
  if (consentRedirect.pathname.startsWith('/auth/oauth-consent')) {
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
        scope: consentScope({ requestedScope }),
        oauth_query: consentRedirect.search.slice(1),
      }),
    });
    callbackUrl = await redirectOf({ baseUrl, response: consent });
  } else {
    // A repeat authorization of an already-approved client skips consent.
    callbackUrl = consentRedirect;
  }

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
