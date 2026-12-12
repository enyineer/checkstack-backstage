/**
 * The Backstage annotation names Checkstack reads from a catalog entity,
 * mirroring `plugins/backstage-common/src/annotations.ts` in the Checkstack
 * monorepo. They are the frozen interface and are persisted in catalogs, so
 * they are never renamed without a migration.
 */

/** Points an entity at the Checkstack system it belongs to. */
export const BACKSTAGE_ANNOTATION_SYSTEM_ID = 'checkstack.dev/system-id';

/** Marks an entity Checkstack should import as a system it owns. */
export const BACKSTAGE_ANNOTATION_IMPORT = 'checkstack.dev/import';

/** Every Checkstack annotation, keyed by its role. */
export const BACKSTAGE_ANNOTATIONS = {
  systemId: BACKSTAGE_ANNOTATION_SYSTEM_ID,
  import: BACKSTAGE_ANNOTATION_IMPORT,
} as const;

export type BackstageAnnotationName =
  (typeof BACKSTAGE_ANNOTATIONS)[keyof typeof BACKSTAGE_ANNOTATIONS];

/**
 * Whether an `checkstack.dev/import` annotation value means "import me".
 * Backstage annotations are strings; only the exact value `"true"` opts in, so
 * a typo never silently imports an entity.
 */
export function isImportAnnotationEnabled({
  value,
}: {
  value: string | undefined;
}): boolean {
  return value?.trim().toLowerCase() === 'true';
}
