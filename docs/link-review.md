---
title: "Link review and write access"
description: "The link review view wires Link, Reject and Restore to Checkstack as the viewer, and checkstack.allowLinkManagement turns the writes on."
sidebar:
  order: 7
---

The link review view at `/checkstack/links` wires Link, Reject and Restore to the Checkstack linking procedures AS the viewer. By default the connection is read-only (`checkstack:write:none`), so those actions are hidden.

## Turn on link management

```yaml
# app-config.yaml
checkstack:
  baseUrl: https://checkstack.example.com
  allowLinkManagement: true
```

With `checkstack.allowLinkManagement: true` the connection also asks for exactly the `catalog.system.manage` rule, never the broad write bundle. Checkstack still checks the viewer's own access on every action, so a viewer without manage rights on the named system gets a denied action, never a widened one. People connected before the option was turned on reconnect once from `/checkstack` to pick up the rule.

> [!NOTE]
> The backend plugin tells the frontend through `canManage` in `/connection` whether to show the write actions. A read-only connection is denied the writes by Checkstack in any case.

## Related

- [Backend plugin](/checkstack/developer-guide/integrations/backstage-plugin/backend/) lists the `/links/*` routes.
- [Integrations > Backstage](/checkstack/developer-guide/integrations/backstage/) describes how Checkstack suggests and applies links.
