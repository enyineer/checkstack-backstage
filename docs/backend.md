---
title: "Backend plugin"
description: "What the Checkstack backend plugin does, the HTTP routes it serves under /api/checkstack and the shared types package."
sidebar:
  order: 8
---

`@checkstack/backstage-plugin-backend` is the Checkstack backend plugin for Backstage (new backend system only). It registers Backstage with Checkstack, holds each viewer's token server-side and proxies every Checkstack read AS the viewer.

## Install

```bash
yarn --cwd packages/backend add @checkstack/backstage-plugin-backend
```

```ts
// packages/backend/src/index.ts
backend.add(import('@checkstack/backstage-plugin-backend'));
```

```yaml
# app-config.yaml
checkstack:
  baseUrl: https://checkstack.example.com
  tokenEncryptionSecret: ${CHECKSTACK_TOKEN_SECRET}
```

The full option list is in the [configuration reference](/checkstack/developer-guide/integrations/backstage-plugin/configuration/).

## What it does

- **Registers itself once** with Checkstack via Dynamic Client Registration as a confidential client (`client_secret_basic`), registers again only when its options need [more scopes](/checkstack/developer-guide/integrations/backstage-plugin/configuration/), stores the credentials encrypted in Backstage's shared database, and falls back to the pre-registered static client when DCR is off. The setup checker names the active method.
- **Holds per-user tokens server-side.** The refresh token is encrypted with AES-256-GCM using `checkstack.tokenEncryptionSecret` and keyed by `(userEntityRef, baseUrl, clientId)` in `coreServices.database`. The OAuth `state` is a single-use row, and a per-user refresh lease makes refresh single-flight, so N backend instances behave as one store. Tokens are never sent to the frontend.
- **Proxies the embed read procedures AS the viewer.** `listWidgets`, `resolveWidgetData` and `resolveEntityLinks` are called with the viewer's own access token, so a viewer can only read what their Checkstack account can read. A denied read is a 403, which the frontend renders as nothing.
- **Proxies the linking procedures AS the viewer** (`/links/*`): list, accept, reject, restore and read one entry. A connection that may not change anything is denied the writes by Checkstack; `canManage` in `/connection` tells the frontend to hide them. See [Link review](/checkstack/developer-guide/integrations/backstage-plugin/link-review/).
- **Serves the scaffolder actions' route** (`POST /actions/call`, only with `allowScaffolderActions`): one allow-listed Checkstack procedure per call, made with the stored token of the person an on-behalf-of token names. It accepts only the procedures in `ACTION_PROCEDURES` (the create, edit and delete actions' reads and writes; the writes pass the same three scaffolder access rules, and deletes also need the level that may delete), refuses a request with no signed-in person and never uses a service identity. See [Scaffolder actions](/checkstack/developer-guide/integrations/backstage-plugin/scaffolder-actions/).
- **Serves the setup check** at `GET /api/checkstack/setup-check`.
- **Disconnects both ways**: revokes the refresh token at Checkstack and forgets it locally.

## Routes

| Method | Path |
| --- | --- |
| `GET` | `/api/checkstack/connection` |
| `POST` | `/api/checkstack/connect/start` |
| `GET` | `/api/checkstack/oauth/callback` |
| `POST` | `/api/checkstack/disconnect` |
| `GET` | `/api/checkstack/setup-check` |
| `POST` | `/api/checkstack/actions/call` (scaffolder actions only) |
| `POST` | `/api/checkstack/embed/listWidgets` |
| `POST` | `/api/checkstack/embed/resolveWidgetData` |
| `POST` | `/api/checkstack/embed/resolveEntityLinks` |
| `GET` | `/api/checkstack/links/review` |
| `POST` | `/api/checkstack/links/accept`, `/links/reject`, `/links/restore`, `/links/entry` |

## Shared types package

`@checkstack/backstage-plugin-common` carries the contracts shared by the frontend and backend plugins. It has no config; it is types and schemas only and is installed as a dependency of the other packages. To use it directly:

```bash
yarn --cwd packages/app add @checkstack/backstage-plugin-common
yarn --cwd packages/backend add @checkstack/backstage-plugin-common
```

It exports:

- **The vendored widget layout JSON Schema**, byte-for-byte from `core/embed-common/generated/widget-layout.v1.schema.json` in the Checkstack monorepo, pinned by `WIDGET_LAYOUT_SCHEMA_SHA256`.
- **The zod mirror of that vocabulary** (`widgetLayoutSchema`, `layoutNodeSchema`, the element and primitive schemas and their types).
- **The host-facing DTOs**: `WidgetDescriptor`, `WidgetDataEnvelope`, `EntityLink`, the three procedure inputs and outputs and the semantic token types.
- **The Backstage glue constants**: the annotation names (`checkstack.dev/system-id`, `checkstack.dev/import`), the entity-ref parser and formatter, the source-ref format, the OAuth registration constants and the backend plugin's HTTP surface (`SetupCheckResult`, `ConnectionState`).

The generated schema carries the shape and the bounds (`maxItems`, `maxLength`, `enum` and so on). Refinements that JSON Schema cannot express, the URL-scheme allow-list and the nesting-depth and node bounds, live in the zod mirror and are enforced by Checkstack on the server before a layout leaves it. The widget contracts are described in [the Backstage interface](/checkstack/developer-guide/integrations/backstage-interface/).

## Renderer

The widget vocabulary is data, and the frontend renderer maps it onto BUI. Elements that BUI ships (`Badge`, `Link`, `Text`, `Card`, `Skeleton`, `Alert`) use BUI directly. The primitives BUI lacks (chart, sparkline, time series, bar, heat strip, gauge and progress, status dot, divider, key-value) are built from BUI primitives and token families. The semantic tone and accent tokens map onto `--bui-*` variables, so light and dark both work without shipping a colour. `@material-ui/*` and `@mui/*` are forbidden in every package.
