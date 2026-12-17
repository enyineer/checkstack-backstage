---
"@checkstack/backstage-plugin": major
"@checkstack/backstage-plugin-common": minor
---

Add the instance overview: seven composable sections, a default page at `/checkstack`, home page widgets and plain components for the whole Checkstack instance a viewer may see.

The sections (fleet health, systems with status, open problems, active anomalies, active incidents, maintenance, SLO error budgets) are `overview-section` extensions (`overview-section:checkstack/<name>`) that attach to the `sections` input of the default page (`page:checkstack/overview`, with a sidebar entry), and the same seven are `home-page-widget` extensions (`checkstack-overview-<name>`). They read Checkstack's new instance-scope widgets AS the viewer: a viewer with a team grant on four systems sees four systems, and one whose account may read none sees a single note. Each section has loading, empty (an all-clear where that is true), error with Retry, a compact connect prompt and a footer that says it shows what the account can access and names any filter. From `app-config.yaml` you can disable the page or a section, reorder with `order`, set `width`, and narrow with `groupId` (a Checkstack group) or `mineOnly` (the viewer's own teams' systems), on the page or per section. `OverviewSectionBlueprint` adds your own section to the page. `OverviewPage`, the seven `Overview*Section` components, `OverviewSectionCard`, `useOverviewSection`, `useOverviewAccess` and the filter helpers are exported for code-composed pages. The common package gains the `scope` of a widget descriptor, the `filter` of `resolveWidgetData` and the payload schemas of the seven widgets (`OVERVIEW_WIDGET_IDS`, `OVERVIEW_DATA_SCHEMAS`), which the contract suite checks against a real Checkstack.

The overview needs Checkstack 1.0.0-rc.12 or later. Against an older Checkstack the page, and each section on its own, says so ("needs Checkstack 1.0.0-rc.12 or later") instead of showing an error or an empty page. The entity cards are unchanged: a card whose widget is not served still renders nothing, because there an administrator may have switched it off.

BREAKING CHANGES:

- The personal connection page moved from `/checkstack` to `/checkstack/connection`; `/checkstack` is now the overview. Link to `/checkstack/connection` if you linked to the old path.

Also: a home widget now reads only its own Checkstack widget instead of resolving every widget the home surface lists (the surface also lists the instance widgets now), and its fuzzy fallback for a renamed widget never picks an instance one.
