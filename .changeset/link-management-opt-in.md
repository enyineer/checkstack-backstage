---
"@checkstack/backstage-plugin-common": minor
"@checkstack/backstage-plugin-backend": minor
---

Add `checkstack.allowLinkManagement` so people who manage a system can Link, Reject and Restore component links from the link review.

The connection was read-only (`checkstack:write:none`) with no way to enable the manage actions, so they were never shown. With the option on, the connection also requests exactly one extra rule, `catalog.system.manage` (never the broad `checkstack:write` bundle), and `canManage` is true for a viewer whose token carries it. Checkstack still checks the viewer's own access on every action. The option is off by default; people connected before it was turned on reconnect once from `/checkstack`. New common exports: `backstageOauthScopes`, `scopesAllowLinkManagement` and `BACKSTAGE_OAUTH_LINK_MANAGE_SCOPE`.
