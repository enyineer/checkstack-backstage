# @checkstack/backstage-plugin-backend

## 1.0.0

### Major Changes

- bec28e3: Support Checkstack 1.0 only.

  Link management and the scaffolder actions work again with Checkstack 1.0: the connection asks for the rules it needs together with a write level, and each person chooses whether the scaffolder actions may also delete. When an option needs scopes the registered client lacks, the backend registers again.

  The widget data envelope now carries the version of its payload shape, a rejected link carries the name of the person who rejected it, and the vendored widget layout schema matches Checkstack 1.0.

  BREAKING CHANGES:

  - Checkstack 1.0 or later is required (release candidates from 1.0.0-rc.27 on count). Upgrade Checkstack before you upgrade the plugin.
  - `OVERVIEW_MIN_CHECKSTACK_VERSION` is renamed. Use `MIN_CHECKSTACK_VERSION`.
  - `WidgetDataEnvelope` now requires `dtoVersion`. Add it to any envelope you build yourself, for example in tests.
  - With `allowLinkManagement` or `allowScaffolderActions`, the connection asks for a write level (`checkstack:level:safe`, `checkstack:level:all`) instead of the read-only one, and Backstage registers with Checkstack again, so people connect again. Give a static client the new scopes.
  - Delete actions need a connection that may delete. People choose "Everything, also delete" when they connect.
  - `scopesAllowLinkManagement` and `scopesAllowScaffolderActions` also require a level that allows changes.
  - `registerClient` takes `scopes` instead of `manageLinks` and `scaffolderActions`.
  - `createRouter` no longer takes `registration`.

### Patch Changes

- Updated dependencies [bec28e3]
  - @checkstack/backstage-plugin-common@1.0.0

## 0.2.0

### Minor Changes

- 772c35e: Add `checkstack.allowLinkManagement` so people who manage a system can Link, Reject and Restore component links from the link review.

  The connection was read-only (`checkstack:write:none`) with no way to enable the manage actions, so they were never shown. With the option on, the connection also requests exactly one extra rule, `catalog.system.manage` (never the broad `checkstack:write` bundle), and `canManage` is true for a viewer whose token carries it. Checkstack still checks the viewer's own access on every action. The option is off by default; people connected before it was turned on reconnect once from `/checkstack`. New common exports: `backstageOauthScopes`, `scopesAllowLinkManagement` and `BACKSTAGE_OAUTH_LINK_MANAGE_SCOPE`.

- 772c35e: Add `checkstack.allowScaffolderActions` and the route the scaffolder actions use.

  With the option on (off by default) the connection also requests exactly three Checkstack access rules (`catalog.system.manage`, `catalog.environment.manage`, `healthcheck.healthcheck.manage`, never the broad `checkstack:write` bundle) and the backend serves `POST /api/checkstack/actions/call`. The route takes the person from a Backstage on-behalf-of token, makes one allow-listed Checkstack call with that person's own stored token and returns Checkstack's own error message. It refuses a request with no signed-in person, a person who has not connected, and a write on a read-only connection, each with a message that says what to do; there is no service identity. `GET /connection` reports `canScaffold` when the option is on. New common exports: `ACTION_PROCEDURES`, `ACTION_WRITE_PROCEDURES`, `ACTIONS_CALL_PATH`, `BACKSTAGE_OAUTH_SCAFFOLDER_SCOPES`, `scopesAllowScaffolderActions` and the call schemas.

- 772c35e: The scaffolder actions route (`POST /api/checkstack/actions/call`) accepts the procedures of the new edit and delete actions (update and delete a system, remove a group membership or link, update, delete, assign and detach a health check, and the reads their dry runs use). Writes still need the connection's scaffolder rules and run with the runner's own stored token; no new access rule is requested, so connections made for the create actions need no reconnect. Group, environment and other health-check writes stay outside the allow-list.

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
