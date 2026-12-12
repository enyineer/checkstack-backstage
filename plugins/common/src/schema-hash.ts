/**
 * The pinned sha256 of the vendored widget layout JSON Schema.
 *
 * The JSON Schema is the frozen contract between Checkstack and this host: it
 * is copied byte-for-byte from
 * `core/embed-common/generated/widget-layout.v1.schema.json` in the Checkstack
 * monorepo and pinned by this hash. A change to the vocabulary is an explicit,
 * versioned bump that updates the schema, this constant and the host renderer
 * together; the drift test fails otherwise.
 */
export const WIDGET_LAYOUT_SCHEMA_VERSION = 1;

/** The pinned sha256 of the vendored `widget-layout.v1.schema.json` bytes. */
export const WIDGET_LAYOUT_SCHEMA_SHA256 =
  '8a9d47d5052970cb3927c522f32fa0b81f6993056c3c9d634b4822e69bad0811';

/** The relative path of the vendored schema inside this package. */
export const WIDGET_LAYOUT_SCHEMA_RELATIVE_PATH =
  'generated/widget-layout.v1.schema.json';

/** The relative path of the pinned hash file inside this package. */
export const WIDGET_LAYOUT_SCHEMA_HASH_RELATIVE_PATH =
  'generated/widget-layout.v1.schema.sha256';

/**
 * The base path of the versioned widget JSON Schemas on Checkstack, mirroring
 * `core/embed-common/src/schema-endpoint.ts`.
 */
export const EMBED_SCHEMA_BASE_PATH = '/api/embed/v1/schemas';

/** The stable path of the widget layout schema on Checkstack. */
export const WIDGET_LAYOUT_SCHEMA_PATH = `${EMBED_SCHEMA_BASE_PATH}/widget-layout.v${WIDGET_LAYOUT_SCHEMA_VERSION}.json`;

/**
 * Where the Checkstack monorepo keeps the same file, relative to its root. The
 * cross-repo drift test reads this when `CHECKSTACK_REPO` is set, so the two
 * sides are compared against one source of truth.
 */
export const CHECKSTACK_WIDGET_LAYOUT_SCHEMA_RELATIVE_PATH =
  'core/embed-common/generated/widget-layout.v1.schema.json';
