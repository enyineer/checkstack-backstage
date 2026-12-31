---
title: "Configuration reference"
description: "Every app-config.yaml key of the Checkstack Backstage plugins, with type, default and description, plus the extension config options."
sidebar:
  order: 9
---

This page lists every `app-config.yaml` key the plugin packages read. The `checkstack.*` keys are read by the backend plugin; the frontend and scaffolder packages share the same block. Extension options (entity cards, overview sections, the home page) go under `app.extensions`.

```yaml
# app-config.yaml
checkstack:
  baseUrl: https://checkstack.example.com
  tokenEncryptionSecret: ${CHECKSTACK_TOKEN_SECRET}
  # clientId: checkstack-backstage
  # clientSecret: ${CHECKSTACK_CLIENT_SECRET}
  # allowLinkManagement: true
  # allowScaffolderActions: true
```

## Connection keys

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `checkstack.baseUrl` | string | none (required) | The Checkstack instance URL, for example `https://checkstack.example.com`. |
| `checkstack.tokenEncryptionSecret` | string | none | Encrypts the per-user Checkstack tokens at rest (AES-256-GCM). Required unless `backend.auth.keys[0].secret` is set, from which a plugin-scoped key is derived. |
| `checkstack.clientId` | string | none | The pre-registered static OAuth client, used when Dynamic Client Registration is off. Set together with `clientSecret`, or neither. |
| `checkstack.clientSecret` | string | none | The secret of the static client. Set together with `clientId`, or neither. |
| `checkstack.allowLinkManagement` | boolean | `false` | Adds the `catalog.system.manage` rule and the "Create and change" level to the connection so people who manage a system can Link, Reject and Restore in the [link review](/checkstack/developer-guide/integrations/backstage-plugin/link-review/). People reconnect once. |
| `checkstack.allowScaffolderActions` | boolean | `false` | Lets the [scaffolder actions](/checkstack/developer-guide/integrations/backstage-plugin/scaffolder-actions/) call Checkstack as the person who started the template. Adds `catalog.system.manage`, `catalog.environment.manage` and `healthcheck.healthcheck.manage` to the connection, and lets each person choose whether it may also delete. People reconnect once. |

## Registration

The backend registers with Checkstack once and reuses that client across restarts and replicas. Checkstack lets a client ask only for the scopes it registered with, so when you turn on an option that needs more, the backend registers again on the next start or the next Connect. People who were connected are then shown as not connected and connect again. Turning an option off again keeps the client. If Checkstack refuses the registration (it is rate limited), the existing connections keep working and the backend tries again on a later Connect, at most once a minute.

A static client (`clientId` / `clientSecret`) is never registered by the backend. Give it these scopes yourself; the backend log and the setup check list them for your options:

| Options | Scopes |
| --- | --- |
| none | `openid offline_access checkstack:read checkstack:write:none` |
| `allowLinkManagement` | `openid offline_access checkstack:read checkstack:level:safe catalog.system.manage` |
| `allowScaffolderActions` | `openid offline_access checkstack:read checkstack:level:safe checkstack:level:all catalog.system.manage catalog.environment.manage healthcheck.healthcheck.manage` |

## Entity card options

Set under `app.extensions` as `entity-card:checkstack/<health|problems|incidents|slo|checkstack-status>: { config: ... }`. See [Entity page](/checkstack/developer-guide/integrations/backstage-plugin/entity-page/).

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `order` | number | 10 health, 20 problems, 30 incidents, 40 SLO | Position in the tab, lower first. |
| `environment` | string | `production` | The Checkstack environment to read. Inside the tab the tab's picker wins. |
| `filter` | entity predicate | keeps the card off entities with no Checkstack annotation | Replaces the default filter. |
| `type` | `content` or `info` | per card | The overview column of the card. |

## Overview page and section options

Set under `app.extensions` on `page:checkstack/overview` and `overview-section:checkstack/<name>`. See [Overview page](/checkstack/developer-guide/integrations/backstage-plugin/overview-page/).

| Key | Applies to | Type | Default | Description |
| --- | --- | --- | --- | --- |
| `path` | page | string | `/checkstack/overview` | Where the page is mounted. |
| `intro` | page | string | a built-in line | Replaces the line under the page header. |
| `order` | section | number | 10 to 70, by section | Lower first. The built-in order is fleet health 10, systems 20, problems 30, anomalies 40, incidents 50, maintenance 60, SLO 70. |
| `width` | section | `half` or `full` | per section | Section width. |
| `environment` | page, section | string | `production` | Only systems attached to this environment, with their status there. |
| `groupId` | page, section | string | none | A Checkstack group id: only that group's systems. |
| `mineOnly` | page, section | boolean | `false` | Only the systems the viewer's teams own, edit or follow. |

A section's own value wins over the page's, field by field. Home page overview widgets (`home-page-widget:checkstack/overview-<name>`) take `groupId` and `mineOnly`.

## Home page options

| Key | Type | Description |
| --- | --- | --- |
| `app.extensions[].page:home.config.defaultConfig` | list | The default widget layout. Entries are `{ component, column, row, width, height }`. See [Home page widgets](/checkstack/developer-guide/integrations/backstage-plugin/home-widgets/). |
