---
title: "Scaffolder actions"
description: "The checkstack:* Backstage scaffolder actions: inputs, outputs, permissions, idempotency, dry runs, confirm rules and complete example templates."
sidebar:
  order: 5
---

`@checkstack/backstage-plugin-scaffolder-backend-module` adds `checkstack:*`
actions that your own templates use. It ships **no templates**: you decide what a
new service gets, and these are the building blocks.

| Action | Does | Changes Checkstack |
| --- | --- | --- |
| [`checkstack:system:lookup`](#checkstacksystemlookup) | Finds a system by name. | no |
| [`checkstack:system:create`](#checkstacksystemcreate) | Creates a system (or reuses it) and places it in a group, environments and links. | yes |
| [`checkstack:healthcheck:create`](#checkstackhealthcheckcreate) | Adds a health check to a system. | yes |
| [`checkstack:system:link-entity`](#checkstacksystemlink-entity) | Links the generated catalog entity to a system. | no (edits the workspace) |
| [`checkstack:system:update`](#checkstacksystemupdate) | Changes a system's name, description, metadata, groups, environments and links. | yes |
| [`checkstack:system:delete`](#checkstacksystemdelete) | Deletes a system (needs `confirm: true`). | yes |
| [`checkstack:healthcheck:update`](#checkstackhealthcheckupdate) | Changes a health check's name, config, interval, collectors and enabled flag. | yes |
| [`checkstack:healthcheck:delete`](#checkstackhealthcheckdelete) | Deletes a health check (needs `confirm: true`). | yes |
| [`checkstack:healthcheck:detach`](#checkstackhealthcheckdetach) | Takes a health check off one system and keeps it. | yes |
| [`checkstack:system:unlink-entity`](#checkstacksystemunlink-entity) | Removes the system link from the workspace's `catalog-info.yaml`. | no (edits the workspace) |

They appear on `/create/actions` with their schemas and examples.

## Install and turn on

```bash
yarn --cwd packages/backend add @checkstack/backstage-plugin-scaffolder-backend-module
```

```ts
// packages/backend/src/index.ts
backend.add(import('@checkstack/backstage-plugin-scaffolder-backend-module'));
```

The actions are **off** until you opt in, because they make the connection
write-capable:

```yaml
# app-config.yaml
checkstack:
  baseUrl: https://checkstack.example.com
  allowScaffolderActions: true
```

With it on, the Connect Checkstack consent asks for exactly three Checkstack
access rules, never every write right: `catalog.system.manage`,
`catalog.environment.manage` and `healthcheck.healthcheck.manage`. The person
also chooses how much the connection may change:

| Choice on the consent page | Scope | What the actions can do |
| --- | --- | --- |
| **Create and change** (preselected) | `checkstack:level:safe` | Create and update. Every delete or removal is refused. |
| **Everything, also delete** | `checkstack:level:all` | Also delete. |

These need the delete level: `checkstack:system:delete`, deleting and detaching
a health check, and `removeLinks` of `checkstack:system:update`. An update step
with `removeLinks` on a connection without it fails at the removal, after the
step's other changes; running it again after reconnecting finishes it.

The Checkstack administrator limits both choices with **Most an AI tool may
change** (Settings > Organization > AI tools). A level above that limit is not
offered.

Turning the option on makes the backend register with Checkstack again, so
people who were connected connect again from `/checkstack`; a run by someone who
has not says so.

The edit and delete actions need **no further rule**: updating or deleting a
system, removing a group membership or link, and updating, deleting, assigning
or detaching a health check all pass the same three. Checkstack still applies
the runner's own access to each system and check.

## Whose identity the actions run under

**The person who started the template.** Nothing else, and there is no fallback.

1. The scaffolder module asks the Checkstack backend plugin to make one Checkstack
   call, with a Backstage on-behalf-of token for the person who started the
   task. The module never holds a Checkstack token.
2. The backend plugin takes the person from that token and uses **their own**
   stored Checkstack token (the one they created with Connect Checkstack).
3. Checkstack applies that person's own access to the call. If they could not
   create the system in Checkstack, the step fails with Checkstack's message.

So a template cannot do more in Checkstack than the person running it. The only
Checkstack calls the route accepts are the twenty-nine the actions need (a fixed
allow-list, `ACTION_PROCEDURES` in the common package); a template cannot reach
any other procedure through it.

A run with no signed-in person (a task started by a service, a schedule) or by
someone who has not connected Checkstack **fails** with a message that says what
to do. There is no service-account mode and nothing in this plugin reads a
Checkstack service token; if you need unattended provisioning, run it with
Checkstack's own automation or API keys, not through this plugin.

| You see | Meaning and fix |
| --- | --- |
| `... is not connected to Checkstack. Open the Checkstack page in Backstage (/checkstack), choose Connect Checkstack ...` | The runner has no connection, or Backstage registered with Checkstack again after its options changed. |
| `...'s Checkstack connection may not change anything. Reconnect Checkstack ..., allow "Create and change" ...` | Connected before the option was on, a lower level was chosen, or the administrator does not allow apps to change things. In the last case reconnecting helps only after the setting is raised. |
| `...'s Checkstack connection may not delete anything. Reconnect Checkstack ..., allow "Everything, also delete" ...` | The same, for a delete. |
| `The Checkstack scaffolder actions are off. Set checkstack.allowScaffolderActions: true ...` | The option is not set on the Backstage backend. |
| `The Checkstack scaffolder actions run as the person who started the template. This run has no signed-in user.` | A service-started task. Start it as a person. |
| Checkstack's own message (`A system named "X" already exists`, `Missing access: catalog.system.manage`, `Unknown health-check strategy "x". Available: ...`) | Checkstack refused the call; the message is passed through verbatim. |

Every action supports **dry runs** (the template editor's dry run): reads happen,
nothing in Checkstack or the workspace is written, and a system that would be
created returns the placeholder id `00000000-0000-4000-8000-000000000000`. The
edit and delete actions report what they WOULD do in the step log (and, for
update, in `changed`) and always return `updated` / `deleted` / `detached` as
`false`.

## How the edit and delete actions behave

- **They act only on what the step names**: a system by `systemId` (or
  `byName: true` with the exact `name`), a health check by `healthCheckId` (or by
  `systemId` with the check's `name`). Nothing is guessed, nothing else is touched.
- **Only what you set changes.** Each field of an update is compared with what
  Checkstack has now; one that already matches is not written, so running a step
  again reports `updated: false` and writes nothing.
- **Names are resolved before anything is written**, so a typo in a group or
  environment fails the step without a half-applied update.
- **Deletes need `confirm: true`**, checked before any Checkstack call (a dry run
  too), and a target that is already gone is skipped (`ifMissing: skip`, the
  default for deletes) or fails (`ifMissing: fail`). Checkstack itself answers
  success for deleting something that is not there, so these actions read first
  and report `deleted: false` honestly.
- **Access** is the runner's own: a runner who may not manage that system gets
  Checkstack's message (`Missing access: catalog.system.manage`) and nothing
  changes. A connection that may not make the change is refused as above.

## What Checkstack removes with a system

`checkstack:system:delete` calls `catalog.deleteSystem`. This is what that does
on Checkstack 1.0 (read from the handlers and proven by the live suite,
[`scaffolder-actions.live.test.ts`](https://github.com/enyineer/checkstack-backstage/blob/main/plugins/plugin-backend/src/live/scaffolder-actions.live.test.ts)):

| Attached to the system | After the delete |
| --- | --- |
| Links, contacts, group and environment memberships | Removed with the system. |
| Team grants (who may read or manage it) and its notification resource | Removed. |
| Health check **assignments** | Removed (shortly after, asynchronously). |
| The health checks themselves (the configurations) | **Kept, unassigned.** They run nowhere. Delete them first with `checkstack:healthcheck:delete` if they should go. |
| SLO objectives and achievements | Deleted. |
| Dependencies to and from other systems | Deleted. |
| Dashboards of the system, log, metric and trace stream links | Deleted / unlinked. |
| Incidents | Kept; the system is removed from them. An incident on other systems stays on those. |
| Maintenance windows | Not cleaned up by Checkstack (no handler found): the window keeps the id of the deleted system. |
| The Backstage entity and its `checkstack.dev/system-id` annotation | Not touched (they live in Backstage). Remove the annotation with `checkstack:system:unlink-entity`. |

The dry run of `checkstack:system:delete` prints this for the system it would
delete (counts of links, groups, SLO objectives, dependencies, incidents,
maintenance windows and the names of its health checks), best effort: a plugin
the runner may not read is left out.

## `checkstack:system:lookup`

Finds a Checkstack system by its exact name (case-insensitive), for templates
that should reuse a system. Read-only.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `name` | string | yes | | The exact system name. |
| `failIfMissing` | boolean | no | `false` | Fail the step when there is no such system. |

| Output | Type | Notes |
| --- | --- | --- |
| `found` | boolean | |
| `systemId` | string | Only when found. |
| `systemName` | string | The name as Checkstack spells it. Only when found. |
| `url` | string | A link to the system. Only when found. |

**Checkstack permission:** read access to the system (`catalog.system.read`, or a team read grant); the plain connection has it.
**Idempotency:** read-only.
**Errors:** `There is no Checkstack system named "X" that you can read.` (with `failIfMissing`).

```yaml
- id: lookup
  name: Find the platform system
  action: checkstack:system:lookup
  input:
    name: Platform
    failIfMissing: true
# later: ${{ steps.lookup.output.systemId }}
```

## `checkstack:system:create`

Creates a system, or reuses the one with that name, and optionally places it in a
group and environments and adds links.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `name` | string (1-200) | yes | | The system name. Checkstack requires it to be unique; it is the idempotency key. |
| `description` | string | no | | |
| `team` | string | no | | The owning team's name. Needed when you hold a team grant and no global rule. Ignored for a system that exists. |
| `teamId` | string | no | | The team id instead of `team`. Not both. |
| `group` | string | no | | The name of an existing group to put the system in. |
| `environments` | string[] | no | | Names of existing environments to attach (added to the ones it has). |
| `metadata` | map of string | no | | Key/value fields on a NEW system, usable as `{{ system.metadata.<key> }}` in health-check templates. |
| `links` | `{ url, label? }[]` | no | | Links on the system, e.g. its Backstage page. A URL already on the system is skipped. |
| `ifExists` | `reuse` or `fail` | no | `reuse` | What to do when the name exists. |

| Output | Type | Notes |
| --- | --- | --- |
| `systemId` | string | The system id (the placeholder in a dry run for a system that does not exist). |
| `systemName` | string | |
| `url` | string | A link to the system in Checkstack. |
| `created` | boolean | `false` when the system already existed. |

**Checkstack permission:** `catalog.system.manage`, or a team create-capability grant on `catalog.system` (then set `team`); `group` and `links` need manage on the system and read on the group; `environments` need `catalog.environment.manage`.
**Idempotency:** by system name. A second run finds the system, adds only the group, environments and links it lacks and reports `created: false`; it never creates a duplicate and never updates an existing system's description. Names (`team`, `group`, `environments`) are resolved before anything is written, so a typo fails the step without leaving a half-configured system.
**Errors:** `A Checkstack system named "X" already exists (...) and ifExists is "fail".`; `There is no Checkstack group named "X" that you can see. Available: "A", "B".` (also for `team` and environments); `Set either team or teamId, not both.`; Checkstack's own refusals.

```yaml
- id: system
  name: Create the Checkstack system
  action: checkstack:system:create
  input:
    name: ${{ parameters.name }}
    description: ${{ parameters.description }}
    team: Payments
    group: Backend services
    environments: [production]
    links:
      - label: Backstage
        url: https://backstage.example.com/catalog/default/component/${{ parameters.name }}
# later: ${{ steps.system.output.systemId }}, ${{ steps.system.output.url }}
```

## `checkstack:healthcheck:create`

Creates a health check and attaches it to a system.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `systemId` | string | yes | | The system, e.g. `${{ steps.system.output.systemId }}`. |
| `name` | string (1-200) | yes | | The check name. With the system it is the idempotency key. |
| `strategyId` | string | yes | | e.g. `healthcheck-http.http`, `healthcheck-tcp.tcp`. Checked against the strategies Checkstack lists. |
| `config` | map | no | `{}` | The strategy's own fields (a timeout, auth, a host and port). A field the strategy does not have fails the step (Checkstack would silently drop it). What the check requests, such as an HTTP URL, goes in `collectors`. |
| `intervalSeconds` | integer (1-2592000) | no | `60` | How often the check runs. |
| `enabled` | boolean | no | `true` | Whether it runs on the system. |
| `collectors` | map[] | no | `[]` | The collectors the check runs: `{ collectorId, config, assertions? }`. An `id` is added when you leave it out. For `healthcheck-http.http` the URL is `{ collectorId: healthcheck-http.request, config: { url, method } }`. |

| Output | Type | Notes |
| --- | --- | --- |
| `healthCheckId` | string | The health check (configuration) id; a placeholder in a dry run. |
| `created` | boolean | `false` when the system already had a check with that name. |
| `systemId` | string | |

**Checkstack permission:** `healthcheck.healthcheck.manage`, or manage on the system.
**Idempotency:** by system and check name (case-insensitive). When the system already has that check the step reports it and changes nothing; it does not update the existing check's configuration.
**Errors:** `Unknown health-check strategy "x". Available: healthcheck-http.http, ...` and `The "healthcheck-http.http" strategy has no config field "url" ... Its fields: ...` (both before anything is written); `The Checkstack system <id> was not found, or you may not read it.`; Checkstack's validation message for a bad collector `config`.

```yaml
- id: check
  name: Add a health check
  action: checkstack:healthcheck:create
  input:
    systemId: ${{ steps.system.output.systemId }}
    name: ${{ parameters.name }} health endpoint
    strategyId: healthcheck-http.http
    config:
      timeout: 5000
    collectors:
      - collectorId: healthcheck-http.request
        config:
          url: https://${{ parameters.name }}.example.com/healthz
          method: GET
    intervalSeconds: 60
```

## `checkstack:system:link-entity`

Links the entity a template generates to a Checkstack system by writing the
`checkstack.dev/system-id` annotation into the workspace's `catalog-info.yaml`.

Checkstack links a Backstage entity to a system through that annotation, which it
reads from the catalog; there is no API call that creates the link, and it is not
made when the system is created. So this action edits the file before it is
published and registered, the same link the annotation gives by hand. It edits
the YAML in place (comments, key order and other entities in the file are kept).

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `systemId` | string | yes | | The system to link. |
| `path` | string | no | `catalog-info.yaml` | The catalog file, relative to the workspace root. |
| `entityName` | string | no | | The `metadata.name` of the entity. Needed when the file holds several entities. |
| `onConflict` | `fail` or `replace` | no | `fail` | What to do when the entity is already linked to a different system. |
| `verify` | boolean | no | `true` | Check that the system exists and you can read it before writing. |

| Output | Type | Notes |
| --- | --- | --- |
| `annotation` | string | `checkstack.dev/system-id`. |
| `systemId` | string | |
| `entityName` | string | The entity that was linked. |
| `changed` | boolean | `false` when it already carried this link. |
| `path` | string | |

**Checkstack permission:** read on the system (only for `verify`; no Checkstack write).
**Idempotency:** running it again changes nothing and reports `changed: false`.
**Errors:** `There is no catalog-info.yaml in the workspace. Run fetch:template ... before this step.`; `The catalog file holds N entities (...); set entityName to choose one.`; `"x" is already linked to the Checkstack system <id>. Set onConflict to "replace" ...`; a path outside the workspace is refused.

Run it after the step that creates the file and before the one that publishes it.
Checkstack picks the link up on its next catalog sync (about five minutes, or
trigger a sync on the provider); to have Checkstack create the system itself
instead, put `checkstack.dev/import: "true"` in the skeleton and skip these actions.

```yaml
- id: link
  name: Link the component to the system
  action: checkstack:system:link-entity
  input:
    systemId: ${{ steps.system.output.systemId }}
```

## `checkstack:system:update`

Changes a system. Every field is optional and only the ones you set change.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `systemId` | string | one of | | The system, e.g. the output of `checkstack:system:lookup`. |
| `byName` | boolean | | `false` | Find the system by the exact (case-insensitive) `name` instead. |
| `name` | string | with `byName` | | The CURRENT name, for `byName` only. To rename, set `newName`. |
| `newName` | string (1-200) | no | | The new name. Checkstack requires names to be unique. |
| `description` | string (max 10000) | no | | The new description. An empty string clears it. |
| `groups` | string[] | no | | The EXACT set of groups (by name) the system is in: it joins the missing ones and leaves the others. Not with `addGroups` / `removeGroups`. |
| `addGroups` | string[] | no | | Existing groups to add the system to. |
| `removeGroups` | string[] | no | | Existing groups to take it out of. |
| `environments` | string[] | no | | The EXACT set of environments (by name). `[]` detaches all. |
| `metadata` | map of string | no | | Fields usable as `{{ system.metadata.<key> }}` in health-check templates. Merged into the existing fields unless `metadataMode` is `replace`. |
| `metadataMode` | `merge` or `replace` | no | `merge` | `replace` makes `metadata` the whole set (`metadata: {}` clears it). |
| `removeMetadata` | string[] | no | | Metadata keys to remove. |
| `addLinks` | `{ url, label? }[]` | no | | Links to add. A URL the system already has is skipped. |
| `removeLinks` | string[] | no | | URLs of links to remove. A URL it does not have is skipped. |
| `ifMissing` | `fail` or `skip` | no | `fail` | When the system does not exist (or you cannot read it). |

| Output | Type | Notes |
| --- | --- | --- |
| `found` | boolean | `false` only when skipped. |
| `systemId`, `systemName`, `url` | string | After the update. Not set when skipped. |
| `changed` | string[] | The fields that changed: `name`, `description`, `metadata`, `groups`, `environments`, `links`. In a dry run, the fields that WOULD change. |
| `updated` | boolean | `false` when nothing needed changing, and always in a dry run. |

**Checkstack permission:** manage on the system (`catalog.system.manage`, or a team editor or owner grant on it); `environments` also need `catalog.environment.manage`; a group needs to be readable by you.
**Identity:** the runner's own Checkstack connection.
**Idempotency:** each field is compared with the system's current value first. A second identical run writes nothing and reports `updated: false`. `groups` and `environments` are exact sets; `addGroups`, `removeGroups`, `addLinks` and `removeLinks` only touch what they name.
**Not here:** the owning team. Moving a system to another team is a change of who may manage it (Checkstack requires `auth.teams.manage` for it), which would need a far broader connection scope than a template should hold; do it in Checkstack.
**Errors:** `The Checkstack system <id> was not found, or you may not read it.` (or `There is no Checkstack system named "X" that you can read.`); `There is no Checkstack group named "X" that you can see. Available: ...` (before anything is written); `A system named "X" already exists` for a rename onto a used name; `Set either groups (the exact set) or addGroups / removeGroups, not both.`; Checkstack's own refusals.

```yaml
- id: update
  name: Update the Checkstack system
  action: checkstack:system:update
  input:
    systemId: ${{ parameters.systemId }}
    description: ${{ parameters.description }}
    addGroups: [Backend services]
    environments: [production, staging]
    metadata:
      baseUrl: https://checkout.example.com
    addLinks:
      - label: Runbook
        url: https://wiki.example.com/checkout
# later: ${{ steps.update.output.updated }}, ${{ steps.update.output.changed }}
```

## `checkstack:system:delete`

Deletes a system. Read [what Checkstack removes with a system](#what-checkstack-removes-with-a-system)
first: its health checks are kept, unassigned.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `systemId` | string | one of | | The system to delete. |
| `byName` | boolean | | `false` | Find the system by the exact (case-insensitive) `name` instead. |
| `name` | string | with `byName` | | The system name, for `byName`. |
| `confirm` | boolean | **yes** | | Must be `true`. Without it the step fails before any Checkstack call, in a dry run too. |
| `ifMissing` | `skip` or `fail` | no | `skip` | When the system does not exist (or you cannot read it). |

| Output | Type | Notes |
| --- | --- | --- |
| `deleted` | boolean | `true` when this run deleted it. `false` when it was not there, and always in a dry run. |
| `found` | boolean | Whether the system existed (and you could read it). |
| `systemId`, `systemName` | string | Only when found. |
| `healthChecks` | `{ id, name }[]` | The checks that were assigned to it. They are kept; delete them with `checkstack:healthcheck:delete` (before the system, or by id after it). |

**Checkstack permission:** manage on the system (`catalog.system.manage`, or a team editor or owner grant on it).
**Identity:** the runner's own Checkstack connection.
**Idempotency:** a system that is already gone is skipped (`found: false, deleted: false`), so a second run is a no-op. It deletes only the one system the input names.
**Dry run:** reads the system and what hangs on it and logs `Dry run: would delete the Checkstack system "X" (...). It has: 2 link(s), 1 group membership(s), ... 1 health check assignment(s) ("Checkout health"; the checks themselves are kept, unassigned)`. Nothing is written.
**Errors:** `checkstack:system:delete deletes a Checkstack system and cannot be undone, so it needs confirm: true. Nothing was changed.`; the not-found messages above with `ifMissing: fail`; Checkstack's own refusals (`Missing access: catalog.system.manage`, or "managed by GitOps": a system a GitOps provider owns cannot be deleted here).

```yaml
- id: delete-system
  name: Delete the Checkstack system
  action: checkstack:system:delete
  input:
    systemId: ${{ parameters.systemId }}
    confirm: true
```

## `checkstack:healthcheck:update`

Changes a health check. Every field is optional and only the ones you set change.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `healthCheckId` | string | one of | | The check, e.g. the output of `checkstack:healthcheck:create`. |
| `systemId` | string | with `name`, or for `enabled` | | With `name`: the system the check is on. With `healthCheckId`: the system `enabled` applies to. |
| `name` | string | with `systemId` | | The CURRENT name of the check on that system. To rename, set `newName`. |
| `newName` | string (1-200) | no | | The new check name. |
| `strategyId` | string | no | | Change the strategy. Then `config` is required and replaces the old config. |
| `config` | map | no | | The strategy's own fields. Merged into the current config (your keys win, the rest and secrets stay) unless `configMode` is `replace`. |
| `configMode` | `merge` or `replace` | no | `merge` | `replace` makes `config` the whole strategy config (a secret you leave out is kept either way). |
| `intervalSeconds` | integer (1-2592000) | no | | How often the check runs. |
| `collectors` | map[] | no | | The collectors, as in `healthcheck:create`. This REPLACES the whole list; an entry without `id` keeps the id of the existing collector at its position. |
| `enabled` | boolean | no | | Run (`true`) or stop (`false`) the check on `systemId`, keeping the rest of that assignment (thresholds, recovery time). Needs `systemId`. |
| `ifMissing` | `fail` or `skip` | no | `fail` | When the check (or its system) does not exist. |

| Output | Type | Notes |
| --- | --- | --- |
| `found` | boolean | `false` only when skipped. |
| `healthCheckId` | string | Not set when skipped. |
| `changed` | string[] | `name`, `strategyId`, `config`, `intervalSeconds`, `collectors`, `enabled`. In a dry run, what WOULD change. |
| `updated` | boolean | `false` when nothing needed changing, and always in a dry run. |

**Checkstack permission:** manage on the check (`healthcheck.healthcheck.manage`, or a team editor or owner grant on it); `enabled` also needs manage on the system. A newly added `${{ secrets.NAME }}` reference needs global health-check manage or the secret-use rule, and changing a destination (host, URL, port) while keeping a stored secret needs the same: Checkstack says so.
**Identity:** the runner's own Checkstack connection.
**Idempotency:** each field is compared with the check's current value (Checkstack's filled-in defaults count as equal). A second identical run writes nothing and reports `updated: false`.
**Validation:** like `healthcheck:create`: an unknown strategy lists the valid ids, and a strategy `config` field the strategy does not have fails (Checkstack would drop it silently). Unknown collector ids and collector config fields are rejected by Checkstack with its own message. Everything is checked before the first write.
**Errors:** `The Checkstack health check <id> was not found, or you may not read it.`; `The Checkstack system "S" has no health check named "X".`; `Unknown health-check strategy "x". Available: ...`; `The "healthcheck-http.http" strategy has no config field "url" ... Its fields: ...`; `Changing the strategy of "X" to "y" needs config too`; `enabled is set per system: add the systemId ...`; `The health check "X" is not assigned to the system <id>, so enabled has nothing to change.`

```yaml
- id: update-check
  name: Point the check at the new URL
  action: checkstack:healthcheck:update
  input:
    systemId: ${{ steps.update.output.systemId }}
    name: ${{ parameters.name }} health
    intervalSeconds: 30
    collectors:
      - collectorId: healthcheck-http.request
        config:
          url: https://${{ parameters.name }}.example.com/healthz
          method: GET
```

## `checkstack:healthcheck:delete`

Deletes a health check with its run history and every assignment of it.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `healthCheckId` | string | one of | | The check to delete. |
| `systemId` | string | with `name` | | With `name`: the system the check is on. With `healthCheckId`: scopes the step to that system (see `allowShared`). |
| `name` | string | with `systemId` | | The name of the check on `systemId` (case-insensitive). |
| `confirm` | boolean | **yes** | | Must be `true`; checked before any Checkstack call, in a dry run too. |
| `allowShared` | boolean | no | `false` | With `systemId`: delete even when the check is assigned to OTHER systems too. |
| `ifMissing` | `skip` or `fail` | no | `skip` | When the check does not exist (or you cannot read it). |

| Output | Type | Notes |
| --- | --- | --- |
| `deleted` | boolean | `true` when this run deleted it. `false` when it was not there, and always in a dry run. |
| `found` | boolean | |
| `healthCheckId`, `healthCheckName` | string | Only when found. |
| `systemIds` | string[] | The systems the check was assigned to (they lose it). |

**Checkstack permission:** manage on the check (`healthcheck.healthcheck.manage`, or a team editor or owner grant on it).
**Identity:** the runner's own Checkstack connection.
**Cascade:** the check, its stored secrets, its run history and all its system assignments are deleted; its team grants go with it. A system that had it is no longer monitored by it.
**Idempotency:** a check that is already gone is skipped (`found: false, deleted: false`). A check named THROUGH a system (`systemId`) that is also assigned to other systems is not deleted unless `allowShared: true`: the step names one system and a delete would stop monitoring on the others too. Use `checkstack:healthcheck:detach` to take it off one system. Naming the check by `healthCheckId` alone is the explicit "this check, everywhere".
**Dry run:** logs `Dry run: would delete the health check "X" (...), assigned to "A", "B"`; nothing is written.
**Errors:** `... needs confirm: true. Nothing was changed.`; `The health check "X" is also assigned to 1 other system(s) ("B"); deleting it would stop monitoring there too. Use checkstack:healthcheck:detach ... or set allowShared: true ...`; the not-found messages with `ifMissing: fail`; Checkstack's own refusals.

```yaml
- id: delete-check
  name: Delete the health check
  action: checkstack:healthcheck:delete
  input:
    systemId: ${{ parameters.systemId }}
    name: ${{ parameters.name }} health
    confirm: true
```

## `checkstack:healthcheck:detach`

Takes a health check off ONE system and keeps the check and its other systems.
(Checkstack separates the two: `disassociateSystem` removes the assignment,
`deleteConfiguration` removes the check.) The assignment's own settings
(thresholds, enabled flag, recovery time) are lost with it.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `systemId` | string | **yes** | | The system to take the check off. |
| `healthCheckId` | string | one of | | The check to detach. |
| `name` | string | one of | | The name of the check on the system (case-insensitive). |
| `confirm` | boolean | **yes** | | Must be `true`; checked before any Checkstack call. |
| `ifMissing` | `skip` or `fail` | no | `skip` | When the check is not on the system (or does not exist). |

| Output | Type | Notes |
| --- | --- | --- |
| `detached` | boolean | `true` when this run removed it. `false` when it was not on the system, and always in a dry run. |
| `found` | boolean | Whether the check was on the system. |
| `healthCheckId` | string | Only when found. |
| `systemId` | string | |

**Checkstack permission:** manage on the system and on health checks (`catalog.system.manage` and `healthcheck.healthcheck.manage`, or team grants).
**Identity:** the runner's own Checkstack connection.
**Idempotency:** a check that is not on the system is skipped, so a second run is a no-op.
**Errors:** `... needs confirm: true. Nothing was changed.`; `The health check "X" is not assigned to the system <id>.` with `ifMissing: fail`.

```yaml
- id: detach
  name: Stop monitoring this system with the shared check
  action: checkstack:healthcheck:detach
  input:
    systemId: ${{ parameters.systemId }}
    name: Shared TLS expiry
    confirm: true
```

## `checkstack:system:unlink-entity`

The inverse of `checkstack:system:link-entity`: removes the
`checkstack.dev/system-id` annotation from the entity in the workspace's
`catalog-info.yaml`. It edits the YAML in place (comments, key order and other
entities are kept), drops the `annotations` map when the link was its only
entry, and does nothing when the annotation is not there. It makes **no
Checkstack call**; the link lives in the file.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `path` | string | no | `catalog-info.yaml` | The catalog file, relative to the workspace root. |
| `entityName` | string | no | | The `metadata.name` of the entity. Needed when the file holds several entities. |
| `systemId` | string | no | | Only remove the link when it points at this system; a link to another system is left alone. |

| Output | Type | Notes |
| --- | --- | --- |
| `annotation` | string | `checkstack.dev/system-id`. |
| `entityName` | string | |
| `changed` | boolean | `false` when the entity had no link (or one to another system than `systemId`). |
| `previousSystemId` | string | The system it was linked to, when it had the annotation. |
| `path` | string | |

**Checkstack permission:** none.
**Idempotency:** running it again changes nothing and reports `changed: false`.
**Errors:** `There is no catalog-info.yaml in the workspace. Fetch the repository (fetch:plain) before this step.`; `The catalog file holds N entities (...); set entityName to choose one.`; a path outside the workspace is refused.

The action edits the workspace only. To change the repository, check it out with
`fetch:plain`, run this step and open a pull request with
`publish:github:pull-request` (see the teardown template below).

```yaml
- id: unlink
  name: Remove the Checkstack link
  action: checkstack:system:unlink-entity
  input:
    systemId: ${{ parameters.systemId }}
```

## A complete template

Creates a system, adds a health check, generates the service, links it and
publishes it:

```yaml
apiVersion: scaffolder.backstage.io/v1beta3
kind: Template
metadata:
  name: monitored-service
  title: Monitored service
  description: A service with a Checkstack system and health check from day one.
spec:
  owner: group:platform
  type: service
  parameters:
    - title: The service
      required: [name, healthUrl]
      properties:
        name:
          title: Name
          type: string
          ui:field: EntityNamePicker
        description:
          title: Description
          type: string
        healthUrl:
          title: Health endpoint
          type: string
          description: The URL Checkstack should probe.
    - title: Where it lives
      required: [repoUrl]
      properties:
        repoUrl:
          title: Repository
          type: string
          ui:field: RepoUrlPicker
          ui:options:
            allowedHosts: [github.com]
  steps:
    - id: system
      name: Create the Checkstack system
      action: checkstack:system:create
      input:
        name: ${{ parameters.name }}
        description: ${{ parameters.description }}
        team: Platform
        environments: [production]
    - id: check
      name: Add a health check
      action: checkstack:healthcheck:create
      input:
        systemId: ${{ steps.system.output.systemId }}
        name: ${{ parameters.name }} health
        strategyId: healthcheck-http.http
        config:
          timeout: 5000
        collectors:
          - collectorId: healthcheck-http.request
            config:
              url: ${{ parameters.healthUrl }}
              method: GET
    - id: fetch
      name: Generate the service
      action: fetch:template
      input:
        url: ./skeleton            # holds a catalog-info.yaml for ${{ values.name }}
        values:
          name: ${{ parameters.name }}
          description: ${{ parameters.description }}
    - id: link
      name: Link the component to the system
      action: checkstack:system:link-entity
      input:
        systemId: ${{ steps.system.output.systemId }}
    - id: publish
      name: Publish
      action: publish:github
      input:
        repoUrl: ${{ parameters.repoUrl }}
        description: ${{ parameters.description }}
    - id: register
      name: Register the component
      action: catalog:register
      input:
        repoContentsUrl: ${{ steps['publish'].output.repoContentsUrl }}
        catalogInfoPath: /catalog-info.yaml
  output:
    links:
      - title: Open in Checkstack
        url: ${{ steps.system.output.url }}
      - title: Open the component
        icon: catalog
        entityRef: ${{ steps['register'].output.entityRef }}
```

## A template that updates a system and its check

Changes the description, the environments and the health check of an existing
service. Run it again and every step reports `updated: false`.

```yaml
apiVersion: scaffolder.backstage.io/v1beta3
kind: Template
metadata:
  name: update-monitoring
  title: Update monitoring
  description: Change what Checkstack monitors for a service.
spec:
  owner: group:platform
  type: service
  parameters:
    - title: The service
      required: [name, healthUrl]
      properties:
        name:
          title: Service name (the Checkstack system)
          type: string
        description:
          title: Description
          type: string
        healthUrl:
          title: Health endpoint
          type: string
        intervalSeconds:
          title: Check every (seconds)
          type: integer
          default: 60
  steps:
    - id: system
      name: Update the system
      action: checkstack:system:update
      input:
        byName: true
        name: ${{ parameters.name }}
        description: ${{ parameters.description }}
        environments: [production]
        ifMissing: fail
    - id: check
      name: Update the health check
      action: checkstack:healthcheck:update
      input:
        systemId: ${{ steps.system.output.systemId }}
        name: ${{ parameters.name }} health
        intervalSeconds: ${{ parameters.intervalSeconds }}
        collectors:
          - collectorId: healthcheck-http.request
            config:
              url: ${{ parameters.healthUrl }}
              method: GET
  output:
    links:
      - title: Open in Checkstack
        url: ${{ steps.system.output.url }}
    text:
      - title: What changed
        content: |
          System: ${{ steps.system.output.changed }}
          Health check: ${{ steps.check.output.changed }}
```

## A teardown template

Deletes the health check, deletes the system and removes the link from the
component's repository. Run a dry run first: it lists what would go and writes
nothing. The check is deleted first because deleting a system only unassigns its
checks.

```yaml
apiVersion: scaffolder.backstage.io/v1beta3
kind: Template
metadata:
  name: decommission-monitoring
  title: Decommission monitoring
  description: Remove a service from Checkstack.
spec:
  owner: group:platform
  type: service
  parameters:
    - title: The service
      required: [name, repoUrl, repoContentsUrl]
      properties:
        name:
          title: Service name (the Checkstack system)
          type: string
        repoContentsUrl:
          title: Repository contents URL (where catalog-info.yaml lives)
          type: string
          description: For example https://github.com/acme/checkout/tree/main
        repoUrl:
          title: Repository (for the pull request)
          type: string
          ui:field: RepoUrlPicker
          ui:options:
            allowedHosts: [github.com]
    - title: Confirm
      required: [confirm]
      properties:
        confirm:
          title: Delete the Checkstack system and its health check. This cannot be undone.
          type: boolean
  steps:
    - id: system
      name: Find the system
      action: checkstack:system:lookup
      input:
        name: ${{ parameters.name }}
    - id: delete-check
      name: Delete the health check
      action: checkstack:healthcheck:delete
      if: ${{ steps.system.output.found }}
      input:
        systemId: ${{ steps.system.output.systemId }}
        name: ${{ parameters.name }} health
        confirm: ${{ parameters.confirm }}
    - id: delete-system
      name: Delete the system
      action: checkstack:system:delete
      input:
        byName: true
        name: ${{ parameters.name }}
        confirm: ${{ parameters.confirm }}
    - id: fetch
      name: Check out the repository
      action: fetch:plain
      input:
        url: ${{ parameters.repoContentsUrl }}
    - id: unlink
      name: Remove the Checkstack link
      action: checkstack:system:unlink-entity
      input: {}
    - id: pr
      name: Open a pull request
      action: publish:github:pull-request
      if: ${{ steps.unlink.output.changed }}
      input:
        repoUrl: ${{ parameters.repoUrl }}
        branchName: remove-checkstack-link
        title: Remove the Checkstack link
        description: The Checkstack system was deleted.
```

## Related

- [Backend plugin](/checkstack/developer-guide/integrations/backstage-plugin/backend/) serves the allow-listed `POST /api/checkstack/actions/call` route these actions use.
- [Configuration reference](/checkstack/developer-guide/integrations/backstage-plugin/configuration/) lists `checkstack.allowScaffolderActions` and the other keys.
- [Integrations > Backstage](/checkstack/developer-guide/integrations/backstage/) describes the access rules on the Checkstack side.
