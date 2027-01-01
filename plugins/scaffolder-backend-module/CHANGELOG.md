# @checkstack/backstage-plugin-scaffolder-backend-module

## 0.1.1

### Patch Changes

- Updated dependencies [bec28e3]
  - @checkstack/backstage-plugin-common@1.0.0

## 0.1.0

### Minor Changes

- 772c35e: First release: Checkstack actions for the Backstage scaffolder.

  `checkstack:system:lookup`, `checkstack:system:create`, `checkstack:healthcheck:create` and `checkstack:system:link-entity`, as a new-backend-system module for the scaffolder. Each validates its input, lists examples on `/create/actions`, supports dry runs, is idempotent and runs as the person who started the template, through the Checkstack backend plugin with that person's own Checkstack connection (set `checkstack.allowScaffolderActions: true`). The module ships no templates.

- 772c35e: Add edit and delete actions to the Checkstack scaffolder module.

  New actions: `checkstack:system:update` (name, description, metadata, groups, environments, links), `checkstack:system:delete`, `checkstack:healthcheck:update` (name, strategy config, interval, collectors, enabled on a system), `checkstack:healthcheck:delete`, `checkstack:healthcheck:detach` (take a check off one system and keep it) and `checkstack:system:unlink-entity` (the inverse of `link-entity`, edits the workspace's `catalog-info.yaml` in place). Every action acts only on what the step names, is idempotent (an update that changes nothing reports `updated: false` and writes nothing), supports dry runs and runs as the template runner with their own Checkstack connection. Deletes need `confirm: true` (checked before any Checkstack call) and skip a target that is already gone unless `ifMissing: fail`; deleting a health check through a system that shares it with other systems is refused unless `allowShared: true`. The system delete dry run lists what Checkstack removes with the system and what it keeps (a system delete unassigns its health checks but does not delete them).

  `@checkstack/backstage-plugin-common` adds fourteen procedures to `ACTION_PROCEDURES` (and eight writes to `ACTION_WRITE_PROCEDURES`). No new Checkstack access rule is needed: they pass the three the scaffolder actions already request, so existing connections keep working without reconnecting.

  `checkstack:healthcheck:create` (not yet released, so not a break) now fails, naming the strategy's fields, when `config` has a field the strategy does not have. Checkstack silently drops such fields when it saves a check, so the earlier `healthcheck-http.http` example (`config.url`) created a check with no URL; the URL belongs on the `healthcheck-http.request` collector in `collectors`. A collector without an `id` now gets one.

### Patch Changes

- 482e30f: The plugin documentation moved from the repository README to the Checkstack documentation site (Integrations > Backstage plugin). The package READMEs now carry the install command, the minimal registration and a link to the matching docs page.
- Updated dependencies [772c35e]
- Updated dependencies [482e30f]
- Updated dependencies [772c35e]
- Updated dependencies [772c35e]
- Updated dependencies [772c35e]
- Updated dependencies [772c35e]
- Updated dependencies [772c35e]
- Updated dependencies [772c35e]
  - @checkstack/backstage-plugin-common@0.2.0
