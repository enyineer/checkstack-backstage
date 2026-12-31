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
 * The read-only scopes: identity, offline access, the read bundle, and the
 * explicit read-only write level. This is what the connection asks for while no
 * option that changes things is on.
 */
export const BACKSTAGE_OAUTH_SCOPES = [
  'openid',
  'offline_access',
  'checkstack:read',
  'checkstack:write:none',
] as const;

/**
 * The write levels for an app that names the rules it needs. They say how much
 * the connection may change and stand for no rule, unlike `checkstack:write` and
 * `checkstack:write:safe`, which stand for every rule. `safe` may create and
 * update, `all` may also delete. An approval holds exactly one of them.
 */
export const BACKSTAGE_OAUTH_CHANGE_LEVEL_SCOPE = 'checkstack:level:safe';
export const BACKSTAGE_OAUTH_DELETE_LEVEL_SCOPE = 'checkstack:level:all';

/**
 * The ONE access rule the link review's Link / Reject / Restore actions need
 * (`catalog.system.manage`, the gate of `acceptSuggestedLink`, `rejectEntityLink`
 * and `restoreEntityLink`). Checkstack scopes are access-rule ids, so a deployment
 * that turns link management on asks for exactly this rule on top of the
 * read-only set, never the broad `checkstack:write` bundle.
 */
export const BACKSTAGE_OAUTH_LINK_MANAGE_SCOPE = 'catalog.system.manage';

/**
 * The access rules the scaffolder actions need on top of the read-only set:
 * creating a system and attaching it to groups and links
 * (`catalog.system.manage`), attaching it to environments
 * (`catalog.environment.manage`: a rule-scoped token does not get the
 * "manage the parent system" path Checkstack allows a full session) and
 * creating a health check on it (`healthcheck.healthcheck.manage`). Like the link-management rule, these are
 * Checkstack access-rule scopes, never the broad `checkstack:write` bundle, and
 * Checkstack still applies the template runner's own access to every call.
 */
export const BACKSTAGE_OAUTH_SCAFFOLDER_SCOPES = [
  'catalog.system.manage',
  'catalog.environment.manage',
  'healthcheck.healthcheck.manage',
] as const;

/**
 * The scopes the connection requests. Read-only unless `manageLinks` (the link
 * review's rule) or `scaffolderActions` (the rules the scaffolder actions need)
 * is on. Then exactly those rules are added, and the read-only level gives way
 * to the level that allows changes. The scaffolder actions also offer the level
 * that allows deleting, so the person may choose it.
 */
export function backstageOauthScopes({
  manageLinks,
  scaffolderActions = false,
}: {
  manageLinks: boolean;
  scaffolderActions?: boolean;
}): string[] {
  if (!manageLinks && !scaffolderActions) return [...BACKSTAGE_OAUTH_SCOPES];
  const rules: string[] = [];
  if (manageLinks) rules.push(BACKSTAGE_OAUTH_LINK_MANAGE_SCOPE);
  if (scaffolderActions) rules.push(...BACKSTAGE_OAUTH_SCAFFOLDER_SCOPES);
  return [
    ...BACKSTAGE_OAUTH_SCOPES.filter(scope => scope !== 'checkstack:write:none'),
    BACKSTAGE_OAUTH_CHANGE_LEVEL_SCOPE,
    ...(scaffolderActions ? [BACKSTAGE_OAUTH_DELETE_LEVEL_SCOPE] : []),
    ...new Set(rules),
  ];
}

/** Whether granted scopes hold a level that allows deleting. */
const allowsDeleting = (scopes: readonly string[]): boolean =>
  scopes.includes(BACKSTAGE_OAUTH_DELETE_LEVEL_SCOPE) ||
  scopes.includes('checkstack:write');

/** Whether granted scopes hold a level that allows changes. */
const allowsChanging = (scopes: readonly string[]): boolean =>
  allowsDeleting(scopes) ||
  scopes.includes(BACKSTAGE_OAUTH_CHANGE_LEVEL_SCOPE) ||
  scopes.includes('checkstack:write:safe');

/**
 * Whether granted scopes hold every rule of `rules`, named or through one of the
 * broad write bundles an operator may have granted.
 */
const holdsRules = ({
  scopes,
  rules,
}: {
  scopes: readonly string[];
  rules: readonly string[];
}): boolean =>
  scopes.includes('checkstack:write') ||
  scopes.includes('checkstack:write:safe') ||
  rules.every(rule => scopes.includes(rule));

/**
 * Whether granted scopes let the viewer manage links: the rule AND a level that
 * allows changes. A rule without such a level changes nothing in Checkstack.
 */
export function scopesAllowLinkManagement({
  scopes,
}: {
  scopes: readonly string[];
}): boolean {
  return (
    allowsChanging(scopes) &&
    holdsRules({ scopes, rules: [BACKSTAGE_OAUTH_LINK_MANAGE_SCOPE] })
  );
}

/**
 * Whether granted scopes let the viewer run the scaffolder actions that create
 * and update: every rule of {@link BACKSTAGE_OAUTH_SCAFFOLDER_SCOPES} AND a
 * level that allows changes.
 */
export function scopesAllowScaffolderActions({
  scopes,
}: {
  scopes: readonly string[];
}): boolean {
  return (
    allowsChanging(scopes) &&
    holdsRules({ scopes, rules: BACKSTAGE_OAUTH_SCAFFOLDER_SCOPES })
  );
}

/** Whether granted scopes also let the scaffolder actions delete and remove. */
export function scopesAllowScaffolderDeletes({
  scopes,
}: {
  scopes: readonly string[];
}): boolean {
  return allowsDeleting(scopes) && scopesAllowScaffolderActions({ scopes });
}

/**
 * The Backstage config keys of the pre-registered static client fallback, used
 * when DCR is off. The setup checker names the active method.
 */
export const BACKSTAGE_STATIC_CLIENT_CONFIG = {
  clientId: 'checkstack.clientId',
  clientSecret: 'checkstack.clientSecret',
} as const;
