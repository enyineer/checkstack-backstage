---
title: "Backstage plugin"
description: "The Checkstack plugin for Backstage shows health, problems, incidents, maintenance and SLOs inside Backstage, as the signed-in viewer."
sidebar:
  order: 0
---

The Checkstack plugin for Backstage shows Checkstack health, problems, incidents, maintenance and SLOs inside Backstage, AS the signed-in viewer. The viewer's Checkstack account decides what they see, and a viewer without access sees nothing rather than an empty widget.

This section is the reference for the plugin packages. For the Checkstack side of the setup (creating the application, scopes, annotations, catalog import, team sync and identity mapping), see [Integrations > Backstage](/checkstack/developer-guide/integrations/backstage/).

## Packages

Five packages, all built against the [Checkstack Backstage interface](/checkstack/developer-guide/integrations/backstage-interface/):

| Package | Role |
| --- | --- |
| `@checkstack/backstage-plugin-common` | Types and zod schemas shared by the frontend and the backend, the vendored widget layout JSON Schema (pinned by sha256) and the annotations, entity-ref helpers and OAuth registration constants. |
| `@checkstack/backstage-plugin` | Frontend (New Frontend System): the Checkstack entity tab and its four section cards (health, problems, incidents and maintenance, SLO budget), the instance overview page and its seven sections, the status card, six "my systems" home page widgets (and the seven overview sections as home widgets), the setup checker page, the Connect Checkstack flow, the link review view and the personal connection. BUI (`@backstage/ui`) only. |
| `@checkstack/backstage-plugin-backend` | Backend (new backend system): DCR confidential-client registration with a static fallback, a per-user encrypted token store in Backstage's shared database, an as-the-viewer embed proxy, the setup-check endpoint and the allow-listed route the scaffolder actions use. |
| `@checkstack/backstage-plugin-catalog-backend-module` | Catalog module: reads the `checkstack.dev/system-id` and `checkstack.dev/import` annotations, no external calls. |
| `@checkstack/backstage-plugin-scaffolder-backend-module` | Scaffolder module: the `checkstack:*` actions (look up and create systems, add health checks, link a generated entity), run as the person who started the template. |

## Compatibility

| Component | Supported |
| --- | --- |
| Checkstack | 1.0.0-rc.11 and later; the [overview page](/checkstack/developer-guide/integrations/backstage-plugin/overview-page/) needs 1.0.0-rc.12 and says so on rc.11. The newest release candidate is tested every day against the plugin's contract suite. |
| Backstage | 1.57 and later, New Frontend System and new backend system |
| Node.js | 24 or later |

The plugin talks to Checkstack over its public HTTP API only (the embed widget procedures, the linking procedures, the OAuth server and the served widget layout schema), so it does not have to be installed into Checkstack.

## Where to go next

- [Installation](/checkstack/developer-guide/integrations/backstage-plugin/installation/): install the packages, register them and connect Backstage to Checkstack.
- [Entity page](/checkstack/developer-guide/integrations/backstage-plugin/entity-page/): the Checkstack tab and its section cards on a catalog entity.
- [Overview page](/checkstack/developer-guide/integrations/backstage-plugin/overview-page/): the whole instance a viewer may see, in seven sections.
- [Home page widgets](/checkstack/developer-guide/integrations/backstage-plugin/home-widgets/): the six "my systems" widgets and the overview widgets on the Backstage home page.
- [Scaffolder actions](/checkstack/developer-guide/integrations/backstage-plugin/scaffolder-actions/): the `checkstack:*` actions for your own templates.
- [Catalog module](/checkstack/developer-guide/integrations/backstage-plugin/catalog-module/): the annotations the catalog module reads.
- [Link review](/checkstack/developer-guide/integrations/backstage-plugin/link-review/): Link, Reject and Restore with `allowLinkManagement`.
- [Backend plugin](/checkstack/developer-guide/integrations/backstage-plugin/backend/): what the backend does, its routes and the shared types package.
- [Configuration reference](/checkstack/developer-guide/integrations/backstage-plugin/configuration/): every `app-config.yaml` key in one table.

Checkstack's own side of the integration is documented in [Import, team sync and identity](/checkstack/developer-guide/integrations/backstage-import/) and [Send alerts to Backstage](/checkstack/user-guide/guides/send-alerts-to-backstage/).

## Source and license

The plugin lives in the [checkstack-backstage repository](https://github.com/enyineer/checkstack-backstage) and uses the [Elastic License 2.0](https://github.com/enyineer/checkstack-backstage/blob/main/LICENSE.md), the same as Checkstack.
