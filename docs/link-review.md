---
title: "Link review and write access"
description: "The link review view wires Link, Reject and Restore to Checkstack as the viewer, and checkstack.allowLinkManagement turns the writes on."
sidebar:
  order: 7
---

The link review view at `/checkstack/links` wires Link, Reject and Restore to the Checkstack linking procedures AS the viewer. By default the connection is read-only, so those actions are hidden.

## Turn on link management

```yaml
# app-config.yaml
checkstack:
  baseUrl: https://checkstack.example.com
  allowLinkManagement: true
```

With `checkstack.allowLinkManagement: true` the connection asks for exactly the `catalog.system.manage` rule, never every write right, at the level that may create and change (`checkstack:level:safe`). The consent page calls that level "Create and change"; it cannot delete. Checkstack still checks the viewer's own access on every action, so a viewer without manage rights on the named system gets a denied action, never a widened one.

Turning the option on makes the backend register with Checkstack again, so people who were connected are shown as not connected and connect again from `/checkstack`. See [Registration](/checkstack/developer-guide/integrations/backstage-plugin/configuration/).

The actions stay hidden when the connection may not change anything: the Checkstack administrator set **Most an AI tool may change** (Settings > Organization > AI tools) to **Nothing**. Reconnecting helps only after that setting is raised.

> [!NOTE]
> The backend plugin tells the frontend through `canManage` in `/connection` whether to show the write actions. A connection that may not change anything is denied the writes by Checkstack in any case.

## Related

- [Backend plugin](/checkstack/developer-guide/integrations/backstage-plugin/backend/) lists the `/links/*` routes.
- [Integrations > Backstage](/checkstack/developer-guide/integrations/backstage/) describes how Checkstack suggests and applies links.
