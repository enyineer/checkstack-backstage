# @checkstack/backstage-plugin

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

- 772c35e: Make the entity page composable: four Checkstack section cards, and a tab that composes them.

  The Checkstack tab (`entity-content:checkstack/checkstack`) now composes four `entity-card` extensions that attach to its `cards` input: health (`entity-card:checkstack/health`), problems (`.../problems`), incidents and maintenance (`.../incidents`) and SLO budget (`.../slo`). Each section has its own shape (a check strip and list, a count with alert rows, a two-lane timeline, a budget meter), its own connect, not-linked, error and empty states, a deep link into Checkstack and a default filter that keeps it off entities with no Checkstack annotation. From `app-config.yaml` you can disable the tab, move a card to the overview with `attachTo`, reorder cards with `order`, set an `environment`, replace the filter, or attach your own extension to the tab. The four cards, `EntityCheckstackTab` (now taking children), `useCheckstackSection` and `checkstackCardOrderDataRef` are exported for apps that compose pages in code. The common package exports the payload schemas of the widgets the cards read (`SECTION_WIDGET_IDS`, `problemsDataSchema` and friends), which the contract suite checks against a real Checkstack.

  The tab no longer renders every widget Checkstack serves for the entity generically; it renders the four sections. A section whose payload has an unknown shape falls back to the widget's own layout.

  Fixes: the published build dropped the tone stylesheet, so status dots, badges and meters rendered grey in an installed app (the visual gallery imported the source and hid it); and a widget's path-style `openUrl` (`/systems/<id>`) was used as a link on the Backstage origin, so "Open in Checkstack" opened a Backstage page.

- 772c35e: Add the Recent health check runs and Your dashboards home widgets, and bind every home widget to its exact Checkstack widget id.

  Checkstack serves six home widgets (`problems.openHome`, `catalog.mySystems`, `maintenance.upcomingHome`, `slo.budgetHome`, `healthcheck.recentRuns`, `dashboards.saved`); the plugin registered four and found them by a substring match. Each widget now names its exact id and keeps the short name only as a fallback for a renamed widget. The ids are exported as `CHECKSTACK_WIDGET_IDS` from the common package, which the contract suite asserts Checkstack still serves. The home page lists widgets in its Add widget dialog; the docs show a `defaultConfig` layout that adds them by default.

- 772c35e: Add the instance overview: seven composable sections, a default page at `/checkstack/overview` (the personal connection page keeps `/checkstack`), home page widgets and plain components for the whole Checkstack instance a viewer may see.

  The sections (fleet health, systems with status, open problems, active anomalies, active incidents, maintenance, SLO error budgets) are `overview-section` extensions (`overview-section:checkstack/<name>`) that attach to the `sections` input of the default page (`page:checkstack/overview`, with a sidebar entry), and the same seven are `home-page-widget` extensions (`checkstack-overview-<name>`). They read Checkstack's new instance-scope widgets AS the viewer: a viewer with a team grant on four systems sees four systems, and one whose account may read none sees a single note. Each section has loading, empty (an all-clear where that is true), error with Retry, a compact connect prompt and a footer that says it shows what the account can access and names any filter. From `app-config.yaml` you can disable the page or a section, reorder with `order`, set `width`, and narrow with `groupId` (a Checkstack group) or `mineOnly` (the viewer's own teams' systems), on the page or per section. `OverviewSectionBlueprint` adds your own section to the page. `OverviewPage`, the seven `Overview*Section` components, `OverviewSectionCard`, `useOverviewSection`, `useOverviewAccess` and the filter helpers are exported for code-composed pages. The common package gains the `scope` of a widget descriptor, the `filter` of `resolveWidgetData` and the payload schemas of the seven widgets (`OVERVIEW_WIDGET_IDS`, `OVERVIEW_DATA_SCHEMAS`), which the contract suite checks against a real Checkstack.

  The overview needs Checkstack 1.0.0-rc.12 or later. Against an older Checkstack the page, and each section on its own, says so ("needs Checkstack 1.0.0-rc.12 or later") instead of showing an error or an empty page. A card whose widget is not served still renders nothing, because there an administrator may have switched it off.

  Also: a home widget now reads only its own Checkstack widget instead of resolving every widget the home surface lists (the surface also lists the instance widgets now), and its fuzzy fallback for a renamed widget never picks an instance one.

  Also in this release: the Problems card is now "Problems and anomalies" and shows the active anomalies (`anomaly.activeSection`), the Health card shows each check's recent runs as a strip (`healthcheck.checkHistory`) and the SLO card shows each objective's burn rate and trend (`slo.burn`). A Checkstack older than 1.0.0-rc.12 does not serve these three widgets, and the cards then show exactly what they showed before, with no error. Overview sections and the page take an `environment` (default `production`, like the cards), and the problems section names the systems a problem affects and lists instance-level problems.

### Patch Changes

- 482e30f: The plugin documentation moved from the repository README to the Checkstack documentation site (Integrations > Backstage plugin). The package READMEs now carry the install command, the minimal registration and a link to the matching docs page.
- 772c35e: Stop the Checkstack entity tab from saying a component is "Linked to" a system when Checkstack only suggests one. A suggestion is never applied, so the tab now states that the component is not linked and names the suggested system (accept it in the link review), and "Open in Checkstack" appears only for a real link.
- Updated dependencies [772c35e]
- Updated dependencies [482e30f]
- Updated dependencies [772c35e]
- Updated dependencies [772c35e]
- Updated dependencies [772c35e]
- Updated dependencies [772c35e]
- Updated dependencies [772c35e]
- Updated dependencies [772c35e]
  - @checkstack/backstage-plugin-common@0.2.0
