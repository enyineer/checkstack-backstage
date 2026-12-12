# @checkstack/backstage-plugin-common

The contracts shared by the Checkstack Backstage frontend and backend plugins,
plus the vendored widget layout schema.

## Install

```bash
yarn --cwd packages/app add @checkstack/backstage-plugin-common
yarn --cwd packages/backend add @checkstack/backstage-plugin-common
```

No config: this package is types and schemas only.

## What it exports

- **The vendored widget layout JSON Schema**, byte-for-byte from
  `core/embed-common/generated/widget-layout.v1.schema.json` in the Checkstack
  monorepo, pinned by `WIDGET_LAYOUT_SCHEMA_SHA256`. The cross-repo test compares
  the vendored bytes with the Checkstack copy when `CHECKSTACK_REPO` is set, and
  with the pinned hash otherwise.
- **The zod mirror of that vocabulary** (`widgetLayoutSchema`, `layoutNodeSchema`,
  the element and primitive schemas and their types), kept honest by a parity
  test that validates fixtures against both the JSON Schema (Ajv) and zod.
- **The host-facing DTOs**: `WidgetDescriptor`, `WidgetDataEnvelope`,
  `EntityLink`, the three procedure inputs/outputs and the semantic token types.
- **The Backstage glue constants**: the annotation names
  (`checkstack.dev/system-id`, `checkstack.dev/import`), the entity-ref parser and
  formatter, the source-ref format, the OAuth registration constants and the
  backend plugin's HTTP surface (`SetupCheckResult`, `ConnectionState`).

## The JSON Schema is structural

The generated schema carries the shape and the bounds (`maxItems`, `maxLength`,
`enum`, ...). Refinements that JSON Schema cannot express, the URL-scheme
allow-list and the nesting-depth/node bounds, live in the zod mirror and are
enforced by Checkstack on the server before a layout leaves it. The parity test
asserts that asymmetry explicitly rather than hiding it.
