import type { EntityLink } from '@checkstack/backstage-plugin-common';

/**
 * What the entity tab's link bar states about a component.
 *
 * Checkstack resolves a component's links as applied links (annotation or
 * import) plus suggestions. A suggestion is never applied: it must not read as
 * "Linked to", must not give the tab an "Open in Checkstack" target and must not
 * be the link the tab renders data for.
 */
export interface LinkBarModel {
  /** The link the component really has (annotation or imported), if any. */
  applied?: EntityLink;
  /** A system Checkstack suggests, only while there is no applied link. */
  suggested?: EntityLink;
}

export function linkBarModel({ links }: { links: readonly EntityLink[] }): LinkBarModel {
  const applied = links.find(link => link.provenance !== 'suggestion');
  if (applied) return { applied };
  return { suggested: links.find(link => link.provenance === 'suggestion') };
}
