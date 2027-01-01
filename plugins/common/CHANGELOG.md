# @checkstack/backstage-plugin-common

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

## 0.2.0

### Minor Changes

- 772c35e: Make the entity page composable: four Checkstack section cards, and a tab that composes them.

  The Checkstack tab (`entity-content:checkstack/checkstack`) now composes four `entity-card` extensions that attach to its `cards` input: health (`entity-card:checkstack/health`), problems (`.../problems`), incidents and maintenance (`.../incidents`) and SLO budget (`.../slo`). Each section has its own shape (a check strip and list, a count with alert rows, a two-lane timeline, a budget meter), its own connect, not-linked, error and empty states, a deep link into Checkstack and a default filter that keeps it off entities with no Checkstack annotation. From `app-config.yaml` you can disable the tab, move a card to the overview with `attachTo`, reorder cards with `order`, set an `environment`, replace the filter, or attach your own extension to the tab. The four cards, `EntityCheckstackTab` (now taking children), `useCheckstackSection` and `checkstackCardOrderDataRef` are exported for apps that compose pages in code. The common package exports the payload schemas of the widgets the cards read (`SECTION_WIDGET_IDS`, `problemsDataSchema` and friends), which the contract suite checks against a real Checkstack.

  The tab no longer renders every widget Checkstack serves for the entity generically; it renders the four sections. A section whose payload has an unknown shape falls back to the widget's own layout.

  Fixes: the published build dropped the tone stylesheet, so status dots, badges and meters rendered grey in an installed app (the visual gallery imported the source and hid it); and a widget's path-style `openUrl` (`/systems/<id>`) was used as a link on the Backstage origin, so "Open in Checkstack" opened a Backstage page.

- 772c35e: Add the Recent health check runs and Your dashboards home widgets, and bind every home widget to its exact Checkstack widget id.

  Checkstack serves six home widgets (`problems.openHome`, `catalog.mySystems`, `maintenance.upcomingHome`, `slo.budgetHome`, `healthcheck.recentRuns`, `dashboards.saved`); the plugin registered four and found them by a substring match. Each widget now names its exact id and keeps the short name only as a fallback for a renamed widget. The ids are exported as `CHECKSTACK_WIDGET_IDS` from the common package, which the contract suite asserts Checkstack still serves. The home page lists widgets in its Add widget dialog; the docs show a `defaultConfig` layout that adds them by default.

- 772c35e: Add `checkstack.allowLinkManagement` so people who manage a system can Link, Reject and Restore component links from the link review.

  The connection was read-only (`checkstack:write:none`) with no way to enable the manage actions, so they were never shown. With the option on, the connection also requests exactly one extra rule, `catalog.system.manage` (never the broad `checkstack:write` bundle), and `canManage` is true for a viewer whose token carries it. Checkstack still checks the viewer's own access on every action. The option is off by default; people connected before it was turned on reconnect once from `/checkstack`. New common exports: `backstageOauthScopes`, `scopesAllowLinkManagement` and `BACKSTAGE_OAUTH_LINK_MANAGE_SCOPE`.

- 772c35e: Add the instance overview: seven composable sections, a default page at `/checkstack/overview` (the personal connection page keeps `/checkstack`), home page widgets and plain components for the whole Checkstack instance a viewer may see.

  The sections (fleet health, systems with status, open problems, active anomalies, active incidents, maintenance, SLO error budgets) are `overview-section` extensions (`overview-section:checkstack/<name>`) that attach to the `sections` input of the default page (`page:checkstack/overview`, with a sidebar entry), and the same seven are `home-page-widget` extensions (`checkstack-overview-<name>`). They read Checkstack's new instance-scope widgets AS the viewer: a viewer with a team grant on four systems sees four systems, and one whose account may read none sees a single note. Each section has loading, empty (an all-clear where that is true), error with Retry, a compact connect prompt and a footer that says it shows what the account can access and names any filter. From `app-config.yaml` you can disable the page or a section, reorder with `order`, set `width`, and narrow with `groupId` (a Checkstack group) or `mineOnly` (the viewer's own teams' systems), on the page or per section. `OverviewSectionBlueprint` adds your own section to the page. `OverviewPage`, the seven `Overview*Section` components, `OverviewSectionCard`, `useOverviewSection`, `useOverviewAccess` and the filter helpers are exported for code-composed pages. The common package gains the `scope` of a widget descriptor, the `filter` of `resolveWidgetData` and the payload schemas of the seven widgets (`OVERVIEW_WIDGET_IDS`, `OVERVIEW_DATA_SCHEMAS`), which the contract suite checks against a real Checkstack.

  The overview needs Checkstack 1.0.0-rc.12 or later. Against an older Checkstack the page, and each section on its own, says so ("needs Checkstack 1.0.0-rc.12 or later") instead of showing an error or an empty page. A card whose widget is not served still renders nothing, because there an administrator may have switched it off.

  Also: a home widget now reads only its own Checkstack widget instead of resolving every widget the home surface lists (the surface also lists the instance widgets now), and its fuzzy fallback for a renamed widget never picks an instance one.

  Also in this release: the Problems card is now "Problems and anomalies" and shows the active anomalies (`anomaly.activeSection`), the Health card shows each check's recent runs as a strip (`healthcheck.checkHistory`) and the SLO card shows each objective's burn rate and trend (`slo.burn`). A Checkstack older than 1.0.0-rc.12 does not serve these three widgets, and the cards then show exactly what they showed before, with no error. Overview sections and the page take an `environment` (default `production`, like the cards), and the problems section names the systems a problem affects and lists instance-level problems.

- 772c35e: Add `checkstack.allowScaffolderActions` and the route the scaffolder actions use.

  With the option on (off by default) the connection also requests exactly three Checkstack access rules (`catalog.system.manage`, `catalog.environment.manage`, `healthcheck.healthcheck.manage`, never the broad `checkstack:write` bundle) and the backend serves `POST /api/checkstack/actions/call`. The route takes the person from a Backstage on-behalf-of token, makes one allow-listed Checkstack call with that person's own stored token and returns Checkstack's own error message. It refuses a request with no signed-in person, a person who has not connected, and a write on a read-only connection, each with a message that says what to do; there is no service identity. `GET /connection` reports `canScaffold` when the option is on. New common exports: `ACTION_PROCEDURES`, `ACTION_WRITE_PROCEDURES`, `ACTIONS_CALL_PATH`, `BACKSTAGE_OAUTH_SCAFFOLDER_SCOPES`, `scopesAllowScaffolderActions` and the call schemas.

- 772c35e: Add edit and delete actions to the Checkstack scaffolder module.

  New actions: `checkstack:system:update` (name, description, metadata, groups, environments, links), `checkstack:system:delete`, `checkstack:healthcheck:update` (name, strategy config, interval, collectors, enabled on a system), `checkstack:healthcheck:delete`, `checkstack:healthcheck:detach` (take a check off one system and keep it) and `checkstack:system:unlink-entity` (the inverse of `link-entity`, edits the workspace's `catalog-info.yaml` in place). Every action acts only on what the step names, is idempotent (an update that changes nothing reports `updated: false` and writes nothing), supports dry runs and runs as the template runner with their own Checkstack connection. Deletes need `confirm: true` (checked before any Checkstack call) and skip a target that is already gone unless `ifMissing: fail`; deleting a health check through a system that shares it with other systems is refused unless `allowShared: true`. The system delete dry run lists what Checkstack removes with the system and what it keeps (a system delete unassigns its health checks but does not delete them).

  `@checkstack/backstage-plugin-common` adds fourteen procedures to `ACTION_PROCEDURES` (and eight writes to `ACTION_WRITE_PROCEDURES`). No new Checkstack access rule is needed: they pass the three the scaffolder actions already request, so existing connections keep working without reconnecting.

  `checkstack:healthcheck:create` (not yet released, so not a break) now fails, naming the strategy's fields, when `config` has a field the strategy does not have. Checkstack silently drops such fields when it saves a check, so the earlier `healthcheck-http.http` example (`config.url`) created a check with no URL; the URL belongs on the `healthcheck-http.request` collector in `collectors`. A collector without an `id` now gets one.

### Patch Changes

- 772c35e: Match Checkstack's `sourceUrl` bound on a link claim (at most 2000 characters, as the linking contract declares), found by the new contract suite that compares every schema the plugin parses with the JSON Schema a live Checkstack publishes.
- 482e30f: The plugin documentation moved from the repository README to the Checkstack documentation site (Integrations > Backstage plugin). The package READMEs now carry the install command, the minimal registration and a link to the matching docs page.
