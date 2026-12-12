/**
 * The Backstage backend's OAuth registration with Checkstack, mirroring
 * `plugins/backstage-common/src/oauth.ts` in the Checkstack monorepo.
 *
 * The Backstage backend registers itself ONCE as a CONFIDENTIAL client via
 * Checkstack's Dynamic Client Registration (`client_secret_basic`), stores the
 * client credentials encrypted in its own shared database, and falls back to a
 * pre-registered static client when DCR is off. The viewer then authorizes with
 * an authorization-code + PKCE flow and per-user consent; the per-user tokens
 * are held server-side by the Backstage backend (never sent to the frontend).
 *
 * These strings are the frozen interface.
 */

/** The OAuth client name Checkstack shows on the consent screen. */
export const BACKSTAGE_OAUTH_CLIENT_NAME = 'Backstage';

/** The client is confidential: it holds a secret, server-side only. */
export const BACKSTAGE_OAUTH_CLIENT_TYPE = 'confidential';

/** How the client authenticates at the token endpoint. */
export const BACKSTAGE_OAUTH_TOKEN_ENDPOINT_AUTH_METHOD = 'client_secret_basic';

/** The registration method (Dynamic Client Registration, not CIMD). */
export const BACKSTAGE_OAUTH_REGISTRATION_METHOD =
  'dynamic_client_registration';

/** Checkstack DCR endpoint (`POST`), on the auth base path. */
export const BACKSTAGE_OAUTH_DCR_REGISTRATION_PATH = '/api/auth/oauth2/register';

/** Checkstack authorization endpoint. */
export const BACKSTAGE_OAUTH_AUTHORIZATION_PATH = '/api/auth/oauth2/authorize';

/** Checkstack token endpoint. */
export const BACKSTAGE_OAUTH_TOKEN_PATH = '/api/auth/oauth2/token';

/** Checkstack token revocation endpoint (RFC 7009). */
export const BACKSTAGE_OAUTH_REVOCATION_PATH = '/api/auth/oauth2/revoke';

/** The PKCE method the Backstage backend uses. */
export const BACKSTAGE_OAUTH_PKCE_METHOD = 'S256';

/** The Backstage-side OAuth callback path (the redirect URI path). */
export const BACKSTAGE_OAUTH_REDIRECT_PATH = '/api/checkstack/oauth/callback';

/**
 * The scopes the Backstage backend requests: identity, offline access, the read
 * bundle, and the explicit read-only write level. Viewer reads never get a write
 * scope; the write level is the platform's `none` scope, reused so the scope
 * grammar stays `checkstack:*`.
 */
export const BACKSTAGE_OAUTH_SCOPES = [
  'openid',
  'offline_access',
  'checkstack:read',
  'checkstack:write:none',
] as const;

/**
 * The Backstage config keys of the pre-registered static client fallback, used
 * when DCR is off. The setup checker names the active method.
 */
export const BACKSTAGE_STATIC_CLIENT_CONFIG = {
  clientId: 'checkstack.clientId',
  clientSecret: 'checkstack.clientSecret',
} as const;
