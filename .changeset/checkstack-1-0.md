---
"@checkstack/backstage-plugin-common": major
"@checkstack/backstage-plugin": major
"@checkstack/backstage-plugin-backend": major
---

Support Checkstack 1.0 only.

The widget data envelope now carries the version of its payload shape, a rejected link carries the name of the person who rejected it, and the vendored widget layout schema matches Checkstack 1.0.

BREAKING CHANGES:
- Checkstack 1.0 or later is required (release candidates from 1.0.0-rc.25 on count). Upgrade Checkstack before you upgrade the plugin.
- `OVERVIEW_MIN_CHECKSTACK_VERSION` is renamed. Use `MIN_CHECKSTACK_VERSION`.
- `WidgetDataEnvelope` now requires `dtoVersion`. Add it to any envelope you build yourself, for example in tests.

Known limitation: Checkstack 1.0 does not grant the write rules of `allowLinkManagement` and `allowScaffolderActions` to a read-only connection, so link review actions and scaffolder writes do not work yet.
