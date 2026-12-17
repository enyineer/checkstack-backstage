# @checkstack/backstage-plugin-scaffolder-backend-module

Checkstack actions for the Backstage scaffolder (new backend system): `checkstack:system:lookup`, `create`, `update`, `delete` and `link-entity` / `unlink-entity`, and `checkstack:healthcheck:create`, `update`, `delete` and `detach`. They are building blocks for your own templates; the package ships no templates. Every action runs as the person who started the template.

## Install

```bash
yarn --cwd packages/backend add @checkstack/backstage-plugin-scaffolder-backend-module
```

```ts
// packages/backend/src/index.ts
backend.add(import('@checkstack/backstage-plugin-scaffolder-backend-module'));
```

The actions need `@checkstack/backstage-plugin-backend` and an explicit opt-in:

```yaml
# app-config.yaml
checkstack:
  baseUrl: https://checkstack.example.com
  allowScaffolderActions: true
```

## Documentation

The full reference (every input, output, permission, error and complete example templates) is in [Scaffolder actions](https://enyineer.github.io/checkstack/developer-guide/integrations/backstage-plugin/scaffolder-actions/) in the Checkstack docs.
