---
"@checkstack/backstage-plugin-scaffolder-backend-module": minor
"@checkstack/backstage-plugin-common": minor
---

Add edit and delete actions to the Checkstack scaffolder module.

New actions: `checkstack:system:update` (name, description, metadata, groups, environments, links), `checkstack:system:delete`, `checkstack:healthcheck:update` (name, strategy config, interval, collectors, enabled on a system), `checkstack:healthcheck:delete`, `checkstack:healthcheck:detach` (take a check off one system and keep it) and `checkstack:system:unlink-entity` (the inverse of `link-entity`, edits the workspace's `catalog-info.yaml` in place). Every action acts only on what the step names, is idempotent (an update that changes nothing reports `updated: false` and writes nothing), supports dry runs and runs as the template runner with their own Checkstack connection. Deletes need `confirm: true` (checked before any Checkstack call) and skip a target that is already gone unless `ifMissing: fail`; deleting a health check through a system that shares it with other systems is refused unless `allowShared: true`. The system delete dry run lists what Checkstack removes with the system and what it keeps (a system delete unassigns its health checks but does not delete them).

`@checkstack/backstage-plugin-common` adds fourteen procedures to `ACTION_PROCEDURES` (and eight writes to `ACTION_WRITE_PROCEDURES`). No new Checkstack access rule is needed: they pass the three the scaffolder actions already request, so existing connections keep working without reconnecting.

`checkstack:healthcheck:create` (not yet released, so not a break) now fails, naming the strategy's fields, when `config` has a field the strategy does not have. Checkstack silently drops such fields when it saves a check, so the earlier `healthcheck-http.http` example (`config.url`) created a check with no URL; the URL belongs on the `healthcheck-http.request` collector in `collectors`. A collector without an `id` now gets one.
