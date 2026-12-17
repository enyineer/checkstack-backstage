# @checkstack/backstage-plugin-catalog-backend-module

The Checkstack catalog backend module for Backstage. It reads the `checkstack.dev/system-id` and `checkstack.dev/import` annotations from catalog entities and makes no external calls.

## Install

```bash
yarn --cwd packages/backend add @checkstack/backstage-plugin-catalog-backend-module
```

```ts
// packages/backend/src/index.ts
backend.add(import('@checkstack/backstage-plugin-catalog-backend-module'));
```

## Documentation

See [Catalog module](https://enyineer.github.io/checkstack/developer-guide/integrations/backstage-plugin/catalog-module/) and [Installation](https://enyineer.github.io/checkstack/developer-guide/integrations/backstage-plugin/installation/) in the Checkstack docs.
