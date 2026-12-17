import { createHash, randomBytes } from 'node:crypto';

import {
  BACKSTAGE_OAUTH_AUTHORIZATION_PATH,
  BACKSTAGE_OAUTH_PKCE_METHOD,
  BACKSTAGE_OAUTH_REVOCATION_PATH,
  backstageOauthScopes,
  BACKSTAGE_OAUTH_TOKEN_PATH,
} from '@checkstack/backstage-plugin-common';
import { z } from 'zod';

/**
 * The OAuth authorization-code + PKCE flow the Backstage backend runs with
 * Checkstack, and the token operations around it.
 *
 * The backend is a confidential client (`client_secret_basic`); the per-user
 * access and refresh tokens never leave the backend. The `state` is generated
 * here and persisted by the caller in the shared database, so a callback that
 * lands on any pod can be completed.
 */

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  expires_in: z.number().finite().optional(),
  scope: z.string().optional(),
  token_type: z.string().optional(),
  id_token: z.string().optional(),
});

/** The Checkstack identity carried by the `openid` id_token. */
export interface CheckstackIdentity {
  sub: string;
  name?: string;
  email?: string;
}

export interface TokenResponse {
  accessToken: string;
  refreshToken?: string;
  expiresInSeconds?: number;
  scopes: string[];
  identity?: CheckstackIdentity;
}

/**
 * Read the identity claims from the id_token.
 *
 * The token came directly from Checkstack's token endpoint over TLS, so the
 * signature is not re-verified here (that is the issuer's job, and the token
 * never leaves the backend). Only the display claims are read.
 */
export function parseIdToken({
  idToken,
}: {
  idToken: string | undefined;
}): CheckstackIdentity | undefined {
  if (!idToken) return undefined;
  const parts = idToken.split('.');
  if (parts.length < 2) return undefined;
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1], 'base64').toString('utf8'),
    ) as Record<string, unknown>;
    if (typeof payload.sub !== 'string') return undefined;
    return {
      sub: payload.sub,
      name: typeof payload.name === 'string' ? payload.name : undefined,
      email: typeof payload.email === 'string' ? payload.email : undefined,
    };
  } catch {
    return undefined;
  }
}

const base64url = ({ buffer }: { buffer: Buffer }): string =>
  buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

/** Create a PKCE verifier and its S256 challenge. */
export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = base64url({ buffer: randomBytes(32) });
  const challenge = base64url({
    buffer: createHash('sha256').update(verifier).digest(),
  });
  return { verifier, challenge };
}

/** A fresh, unguessable OAuth `state`. */
export function createState(): string {
  return base64url({ buffer: randomBytes(32) });
}

/** Build the Checkstack authorization URL the Connect pop-up opens. */
export function buildAuthorizationUrl({
  baseUrl,
  clientId,
  redirectUri,
  state,
  codeChallenge,
  manageLinks = false,
  scaffolderActions = false,
}: {
  baseUrl: string;
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  /** Also request the link-management rule (see `checkstack.allowLinkManagement`). */
  manageLinks?: boolean;
  /** Also request the rules the scaffolder actions need (`checkstack.allowScaffolderActions`). */
  scaffolderActions?: boolean;
}): string {
  const url = new URL(`${baseUrl}${BACKSTAGE_OAUTH_AUTHORIZATION_PATH}`);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('scope', backstageOauthScopes({ manageLinks, scaffolderActions }).join(' '));
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', BACKSTAGE_OAUTH_PKCE_METHOD);
  return url.toString();
}

const toTokenResponse = ({
  parsed,
  fallbackRefreshToken,
}: {
  parsed: z.infer<typeof tokenResponseSchema>;
  fallbackRefreshToken?: string;
}): TokenResponse => ({
  accessToken: parsed.access_token,
  refreshToken: parsed.refresh_token ?? fallbackRefreshToken,
  expiresInSeconds: parsed.expires_in,
  scopes: parsed.scope
    ? parsed.scope.split(' ').filter(Boolean)
    : backstageOauthScopes({ manageLinks: false }),
  identity: parseIdToken({ idToken: parsed.id_token }),
});

const basicAuth = ({ clientId, clientSecret }: { clientId: string; clientSecret: string }) =>
  `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`;

/** Exchange the authorization code for tokens. */
export async function exchangeCode({
  fetchImpl,
  baseUrl,
  clientId,
  clientSecret,
  code,
  codeVerifier,
  redirectUri,
}: {
  fetchImpl: typeof fetch;
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): Promise<TokenResponse> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    code_verifier: codeVerifier,
    redirect_uri: redirectUri,
  });
  const response = await fetchImpl(`${baseUrl}${BACKSTAGE_OAUTH_TOKEN_PATH}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: basicAuth({ clientId, clientSecret }),
    },
    body: body.toString(),
  });
  if (!response.ok) {
    throw new Error(`Checkstack token exchange failed: ${response.status} ${response.statusText}`);
  }
  return toTokenResponse({ parsed: tokenResponseSchema.parse(await response.json()) });
}

/** Refresh the access token with the stored refresh token. */
export async function refreshAccessToken({
  fetchImpl,
  baseUrl,
  clientId,
  clientSecret,
  refreshToken,
}: {
  fetchImpl: typeof fetch;
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<TokenResponse> {
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });
  const response = await fetchImpl(`${baseUrl}${BACKSTAGE_OAUTH_TOKEN_PATH}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: basicAuth({ clientId, clientSecret }),
    },
    body: body.toString(),
  });
  if (!response.ok) {
    throw new Error(`Checkstack token refresh failed: ${response.status} ${response.statusText}`);
  }
  return toTokenResponse({
    parsed: tokenResponseSchema.parse(await response.json()),
    fallbackRefreshToken: refreshToken,
  });
}

/** Revoke a token at Checkstack (RFC 7009), best effort. */
export async function revokeToken({
  fetchImpl,
  baseUrl,
  clientId,
  clientSecret,
  token,
}: {
  fetchImpl: typeof fetch;
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  token: string;
}): Promise<void> {
  const body = new URLSearchParams({ token });
  await fetchImpl(`${baseUrl}${BACKSTAGE_OAUTH_REVOCATION_PATH}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: basicAuth({ clientId, clientSecret }),
    },
    body: body.toString(),
  });
}
