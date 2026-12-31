/**
 * What Checkstack's consent page approves when a person clicks Allow without
 * changing anything, so the headless flow grants what a real person would.
 *
 * Mirrors `OAuthConsentPage` with `scopesAtWriteLevel` in Checkstack: the page
 * offers the write levels whose marker the app asked for and preselects the
 * weakest. It keeps only that level's marker, and at the read-only level it
 * drops every rule that changes things. The consent endpoint refuses an
 * approval that names rules to change things without a level that allows it.
 */

/** The write-level markers, weakest first. */
const LEVEL_SCOPES = [
  'checkstack:write:none',
  'checkstack:write:safe',
  'checkstack:write',
];

export function consentScope({ requestedScope }: { requestedScope: string }): string {
  const requested = requestedScope.split(' ').filter(Boolean);
  const marker = LEVEL_SCOPES.find(scope => requested.includes(scope));
  const readOnly = marker === undefined || marker === LEVEL_SCOPES[0];
  return requested
    .filter(scope => {
      if (LEVEL_SCOPES.includes(scope)) return scope === marker;
      return !readOnly || !(scope.endsWith('.operate') || scope.endsWith('.manage'));
    })
    .join(' ');
}
