---
"@checkstack/backstage-plugin-common": major
"@checkstack/backstage-plugin": major
"@checkstack/backstage-plugin-backend": major
---

Support Checkstack 1.0 only.

Link management and the scaffolder actions work again with Checkstack 1.0: the connection asks for the rules it needs together with a write level, and each person chooses whether the scaffolder actions may also delete. When an option needs scopes the registered client lacks, the backend registers again.

The widget data envelope now carries the version of its payload shape, a rejected link carries the name of the person who rejected it, and the vendored widget layout schema matches Checkstack 1.0.

BREAKING CHANGES:
- Checkstack 1.0 or later is required (release candidates from 1.0.0-rc.26 on count). Upgrade Checkstack before you upgrade the plugin.
- `OVERVIEW_MIN_CHECKSTACK_VERSION` is renamed. Use `MIN_CHECKSTACK_VERSION`.
- `WidgetDataEnvelope` now requires `dtoVersion`. Add it to any envelope you build yourself, for example in tests.
- With `allowLinkManagement` or `allowScaffolderActions`, the connection asks for a write level (`checkstack:level:safe`, `checkstack:level:all`) instead of the read-only one, and Backstage registers with Checkstack again, so people connect again. Give a static client the new scopes.
- Delete actions need a connection that may delete. People choose "Everything, also delete" when they connect.
- `scopesAllowLinkManagement` and `scopesAllowScaffolderActions` also require a level that allows changes.
- `registerClient` takes `scopes` instead of `manageLinks` and `scaffolderActions`.
- `createRouter` no longer takes `registration`.
