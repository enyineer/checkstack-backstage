# @checkstack/backstage-plugin-backend

The Checkstack backend plugin for Backstage (new backend system only). It registers Backstage with Checkstack, keeps each viewer's token encrypted server-side and proxies every Checkstack read as the viewer.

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

## Documentation

See [Backend plugin](https://enyineer.github.io/checkstack/developer-guide/integrations/backstage-plugin/backend/), [Installation](https://enyineer.github.io/checkstack/developer-guide/integrations/backstage-plugin/installation/) and the [configuration reference](https://enyineer.github.io/checkstack/developer-guide/integrations/backstage-plugin/configuration/) in the Checkstack docs.

`src/live/` holds the contract suite that runs this code against a real Checkstack (`yarn test:live:docker` at the repository root); it is skipped by `yarn test`.
