---
title: "Catalog module"
description: "The catalog backend module reads the Checkstack annotations from catalog entities and makes no external calls."
sidebar:
  order: 6
---

`@checkstack/backstage-plugin-catalog-backend-module` is the Checkstack catalog backend module for Backstage. It reads two annotations from every catalog entity and makes **no external calls**, per Backstage's processor rules.

## Install

```bash
yarn --cwd packages/backend add @checkstack/backstage-plugin-catalog-backend-module
```

```ts
// packages/backend/src/index.ts
backend.add(import('@checkstack/backstage-plugin-catalog-backend-module'));
```

That is the whole setup. Feature discovery finds the module and registers the processor with the catalog. The module has no options of its own; the shared connection config is on the [installation](/checkstack/developer-guide/integrations/backstage-plugin/installation/) page.

```yaml
# app-config.yaml
checkstack:
  baseUrl: https://checkstack.example.com
```

## Annotations

| Annotation | Meaning |
| --- | --- |
| `checkstack.dev/system-id` | The Checkstack system the entity belongs to. A malformed value is reported as an entity error. |
| `checkstack.dev/import` | Only the exact value `"true"` opts the entity in to being imported by Checkstack. |

```yaml
# catalog-info.yaml
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: checkout-api
  annotations:
    checkstack.dev/system-id: 5b33c671-75af-4c31-8624-a7b84f06825e
spec:
  type: service
  lifecycle: production
  owner: group:payments
```

## How linking works

Linking and import happen on the Checkstack side, which pulls the catalog as a read-only service account. A catalog processor cannot write an entity back to its source, so this module never tries to. See [Import, team sync and identity](/checkstack/developer-guide/integrations/backstage-import/) for the Checkstack side.

The module's source is guarded by a test: `src/no-external-calls.test.ts` fails the build if the module ever imports an HTTP client or uses `fetch`. See the [test on GitHub](https://github.com/enyineer/checkstack-backstage/blob/main/plugins/catalog-backend-module/src/no-external-calls.test.ts).
