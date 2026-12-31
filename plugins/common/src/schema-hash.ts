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
  'b0bf8c327e626143f94eb89c3204e361fe3ad84b7d43b300086c02de26e268c6';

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
