# @checkstack/backstage-plugin-catalog-backend-module

The Checkstack catalog backend module for Backstage.

## Install

```bash
yarn --cwd packages/backend add @checkstack/backstage-plugin-catalog-backend-module
```

That is the whole setup. Feature discovery finds the module and registers the
processor with the catalog.

```yaml
checkstack:
  baseUrl: https://checkstack.example.com
```

## What it does

It reads two annotations from every catalog entity and makes **no external
calls**, per Backstage's processor rules:

| Annotation | Meaning |
| --- | --- |
| `checkstack.dev/system-id` | The Checkstack system the entity belongs to. A malformed value is reported as an entity error. |
| `checkstack.dev/import` | Only the exact value `"true"` opts the entity in to being imported by Checkstack. |

Linking and import happen on the Checkstack side, which pulls the catalog as a
read-only service account; a catalog processor cannot write an entity back to its
source, so this module never tries to.

`src/no-external-calls.test.ts` fails the build if the module's source ever
imports an HTTP client or uses `fetch`.
