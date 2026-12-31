/**
 * What Checkstack's consent page approves when a person clicks Allow, so the
 * headless flow grants what a real person would.
 *
 * Mirrors `OAuthConsentPage` with `scopesAtWriteLevel` in Checkstack: the page
 * offers the write levels the app asked for and preselects the weakest. An
 * approval keeps only the markers of the chosen level, and at the read-only
 * level it drops every rule that changes things. The administrator's limit is
 * the default, which allows every level.
 */

/** The write levels, weakest first, with the scopes that name each. */
const LEVELS = {
  none: ['checkstack:write:none'],
  safe: ['checkstack:write:safe', 'checkstack:level:safe'],
  all: ['checkstack:write', 'checkstack:level:all'],
};
export type ConsentLevel = keyof typeof LEVELS;

export function consentScope({
  requestedScope,
  level,
}: {
  requestedScope: string;
  /** The level picked on the page; the preselected one when left out. */
  level?: ConsentLevel;
}): string {
  const requested = requestedScope.split(' ').filter(Boolean);
  const offered = (['none', 'safe', 'all'] as const).filter(option =>
    LEVELS[option].some(scope => requested.includes(scope)),
  );
  if (level && !offered.includes(level)) {
    throw new Error(`The consent page does not offer the level "${level}" for "${requestedScope}".`);
  }
  const chosen = level ?? offered[0] ?? 'none';
  const markers = Object.values(LEVELS).flat();
  return requested
    .filter(scope => {
      if (markers.includes(scope)) return LEVELS[chosen].includes(scope);
      return chosen !== 'none' || !(scope.endsWith('.operate') || scope.endsWith('.manage'));
    })
    .join(' ');
}
