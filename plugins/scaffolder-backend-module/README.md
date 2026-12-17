# @checkstack/backstage-plugin-scaffolder-backend-module

Checkstack actions for the Backstage scaffolder (new backend system). It adds
building blocks for your own templates; it ships no templates.

| Action | Does |
| --- | --- |
| `checkstack:system:lookup` | Finds a Checkstack system by name. |
| `checkstack:system:create` | Creates a system (or reuses it) and places it in a group, environments and links. |
| `checkstack:healthcheck:create` | Adds a health check to a system. |
| `checkstack:system:link-entity` | Links the generated catalog entity to a system. |
| `checkstack:system:update` | Changes a system (name, description, metadata, groups, environments, links). |
| `checkstack:system:delete` | Deletes a system. Needs `confirm: true`. |
| `checkstack:healthcheck:update` | Changes a health check (name, config, interval, collectors, enabled). |
| `checkstack:healthcheck:delete` | Deletes a health check. Needs `confirm: true`. |
| `checkstack:healthcheck:detach` | Takes a health check off one system, keeping the check. |
| `checkstack:system:unlink-entity` | Removes the system link from the workspace's `catalog-info.yaml`. |

## Install

```bash
yarn --cwd packages/backend add @checkstack/backstage-plugin-scaffolder-backend-module
```

```ts
// packages/backend/src/index.ts
backend.add(import('@checkstack/backstage-plugin-scaffolder-backend-module'));
```

It needs `@checkstack/backstage-plugin-backend` and, because the actions make the
Checkstack connection write-capable, an explicit opt-in:

```yaml
checkstack:
  baseUrl: https://checkstack.example.com
  allowScaffolderActions: true
```

Every action runs as the person who started the template, with their own
Checkstack connection, and fails with a clear message when they have none. There
is no service identity.

The full reference (every input, output, permission, idempotency rule, error and
a complete `template.yaml`) is in the repository README, section
[Scaffolder actions](https://github.com/enyineer/checkstack-backstage#scaffolder-actions).
Each action also lists its schema and examples on `/create/actions` in Backstage.
