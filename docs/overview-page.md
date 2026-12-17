---
title: "Overview page"
description: "The Checkstack overview shows the whole instance a viewer may see in seven composable sections; it needs Checkstack 1.0.0-rc.12 or later."
sidebar:
  order: 3
---

The Checkstack overview shows the **whole instance** a viewer may see (health,
problems, anomalies, incidents, maintenance and SLO budgets), where the entity
tab shows one component. It is a default, not a fixed page: every part is its own
extension, the default page at `/checkstack/overview` composes the parts attached to it,
and each part also works as a Backstage home page widget or as a plain React
component.

Everything is read AS the viewer. Checkstack decides what each viewer may read (a
global role, or a team grant on some systems), and the overview shows only that:
a viewer who holds a grant on four systems sees four systems, their incidents,
their maintenance and their SLOs, and nothing else. A viewer whose Checkstack
account may read no system sees one note instead of an empty page. Each section
says so in its footer ("Showing what your Checkstack account can access") and
names the filter when one narrows it.

> [!IMPORTANT]
> The overview needs Checkstack **1.0.0-rc.12 or later**. An older Checkstack
> does not serve the instance widgets, and the page then says "The overview needs
> Checkstack 1.0.0-rc.12 or later" once (each section on its own says the same).
> It is not shown as an error and not as an empty overview. The entity tab and
> the six "my systems" home widgets keep working on rc.11.

## What is installed

| Extension id | Kind | Attaches to | Default |
| --- | --- | --- | --- |
| `page:checkstack/overview` | `page` at `/checkstack/overview` (config `path` moves it), sidebar entry "Checkstack"; takes the sections on its `sections` input | the app's routes | enabled |
| `overview-section:checkstack/fleet-health` | section: total, one segmented status bar, count per status | page input `sections`, order 10, full width | enabled |
| `overview-section:checkstack/systems` | section: systems with status, name search, status chips, pages of 10 | `sections`, order 20, full width | enabled |
| `overview-section:checkstack/problems` | section: open-problem count and alert rows | `sections`, order 30 | enabled |
| `overview-section:checkstack/anomalies` | section: active anomalies as signal rows | `sections`, order 40 | enabled |
| `overview-section:checkstack/incidents` | section: active incidents by severity, with the affected systems | `sections`, order 50 | enabled |
| `overview-section:checkstack/maintenance` | section: windows in progress and scheduled, as two lanes | `sections`, order 60 | enabled |
| `overview-section:checkstack/slo` | section: each objective's error budget as a meter, tightest first | `sections`, order 70 | enabled |
| `home-page-widget:checkstack/overview-<name>` | the same seven sections as home widgets (`checkstack-overview-fleet-health`, `-systems`, `-problems`, `-anomalies`, `-incidents`, `-maintenance`, `-slo`) | the home page's widget catalog | in the catalog, not placed by default |

The sections read the instance-scope widgets Checkstack serves on its `home`
surface: `healthcheck.fleetHealth`, `healthcheck.systemsOverview`,
`problems.openOverview`, `anomaly.activeOverview`, `incident.activeOverview`,
`maintenance.overview` and `slo.budgetOverview`. Unlike the six "my systems" home
widgets (`problems.openHome` and friends), which show the systems the viewer's
teams own or follow, these cover every system the viewer may read.

> [!NOTE]
> The pages around it keep their paths: the personal connection stays at
> `/checkstack`, the setup checker at `/checkstack/setup` and the link review at
> `/checkstack/links`. To put the overview at the root of your own area, set the
> page's `path` (for example `path: /ops/fleet`).

Every section card has these states, and never confuses one with another:

- **loading**: a skeleton;
- **connect**: a compact Connect Checkstack prompt (the page shows one for all
  sections, a section on the home page shows its own);
- **needs rc.12**: Checkstack does not serve the widget (older than
  1.0.0-rc.12, or an administrator switched it off in Checkstack's Embeds
  settings);
- **error**: the call failed, with Retry. A failure is never shown as empty;
- **empty**: Checkstack answered and there is nothing: an all-clear for problems,
  anomalies, incidents and maintenance, and "No systems" or "No objectives" where
  nothing exists;
- **nothing you can read**: the section renders nothing, and the page says once
  that the account cannot access any system.

Maintenance windows show their effective status: in progress while now is inside
the window (Checkstack's stored status can lag the clock), scheduled before it.
A problem lists the readable systems it affects, and problems that belong to no
system (Checkstack itself, a satellite) are listed, with no system, when the
viewer may read them. With `environment` set, a system that is not attached to
that environment is left out, and a system with no run there reads "No data".
Incidents, maintenance and SLOs have no environment of their own, so they follow
the systems the environment holds.

The systems list shows the 200 most urgent systems (down first) and says so when
more exist, with the filter and the pages in the browser; open Checkstack for the
rest. Other lists are capped at 50 rows and say so.

## Zero config

Install the plugin: **Checkstack** appears in the sidebar and `/checkstack/overview` shows
the seven sections. Connect once and the viewer sees their own instance.

## Compose it with `app-config.yaml`

Every section takes `order` (lower first), `width` (`half` or `full`), `environment` (a Checkstack environment name, default `production` like the entity cards: only systems attached to it, with their status there), `groupId`
(a Checkstack group id: only that group's systems) and `mineOnly` (only the
systems the viewer's teams own, edit or follow). The page takes `groupId`,
`mineOnly`, `environment` and `intro` (the line under the header) for every section at once; a
section's own value wins, field by field. A filter only narrows what the viewer's
account may already read, it never widens it, and a group the viewer cannot read
matches nothing.

```yaml
# app-config.yaml
app:
  extensions:
    # Drop a section.
    - overview-section:checkstack/anomalies: false
    # Reorder: SLO budgets first, maintenance across the whole row.
    - overview-section:checkstack/slo:
        config: { order: 5 }
    - overview-section:checkstack/maintenance:
        config: { width: full }
    # Show only one group's systems on the whole page (a Checkstack group id).
    - page:checkstack/overview:
        config:
          groupId: 5b33c671-75af-4c31-8624-a7b84f06825e
          intro: Commerce platform, as you can see it.
```

To turn the page off and build your own, set `page:checkstack/overview: false`
(sections that stay enabled are then attached to nothing). To show only your
teams' systems on the whole page, set `mineOnly: true` on the page.

A section overrides the page per field: with `mineOnly: true` on the page, a
section that sets `mineOnly: false` shows the viewer's whole readable instance,
and a section that sets `groupId` shows that group instead of the page's.

## Add your own section

Attach any extension to the page's `sections` input. `OverviewSectionBlueprint`
does it for you, and gives the section `order`, `width`, `groupId` and `mineOnly`
in app-config like the built-in ones:

```tsx
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import {
  OverviewProblemsSection,
  OverviewSectionBlueprint,
} from '@checkstack/backstage-plugin';

const ownProblems = OverviewSectionBlueprint.make({
  name: 'payments-problems',
  params: {
    order: 25, // between systems (20) and problems (30)
    width: 'half',
    // `filter` is the section's own config; the page's filter fills the rest.
    loader: async ({ filter }) => <OverviewProblemsSection filter={filter} />,
  },
});

export const checkstackOverviewModule = createFrontendModule({
  pluginId: 'checkstack',
  extensions: [ownProblems],
});
```

A section of yours stays on the page when Checkstack cannot serve the overview;
only the built-in ones are replaced by the "needs rc.12" note.

## Home page

Each section is also a `home-page-widget` (`checkstack-overview-<name>`, listed
above). They render without a card frame of their own, because the home page
frames every widget. Place them by default with the home page's `defaultConfig`,
and narrow one with `groupId` or `mineOnly` on its extension:

```yaml
app:
  extensions:
    - page:home:
        config:
          defaultConfig:
            - { component: checkstack-overview-fleet-health, column: 0, row: 0, width: 6, height: 6 }
            - { component: checkstack-overview-problems, column: 6, row: 0, width: 6, height: 6 }
            - { component: checkstack-overview-incidents, column: 0, row: 6, width: 6, height: 7 }
            - { component: checkstack-overview-slo, column: 6, row: 6, width: 6, height: 7 }
    - home-page-widget:checkstack/overview-incidents:
        config: { mineOnly: true }
```

This relies on the home page's new frontend system support
(`@backstage/plugin-home` 0.9 with `@backstage/plugin-home-react/alpha`'s
`HomePageWidgetBlueprint`, Backstage 1.57 and later), the same support the six
"my systems" widgets use. On a Backstage without it the widgets are never
collected and the page and the sections still work.

## Compose it in code

Apps that build their own page (or still run the legacy frontend system) use the
sections as plain components. They need the Checkstack API from the plugin
(`checkstackApiRef`); no entity is involved.

```tsx
import {
  OverviewFleetHealthSection,
  OverviewIncidentsSection,
  OverviewPage,
} from '@checkstack/backstage-plugin';

// A page with your own selection of sections (the page owns connect, rc.12 and
// no-access, once).
<OverviewPage
  filter={{ mineOnly: true }}
  sections={[
    { key: 'fleet', element: <OverviewFleetHealthSection />, width: 'full' },
    { key: 'incidents', element: <OverviewIncidentsSection /> },
  ]}
/>

// Or one section on its own, anywhere.
<OverviewIncidentsSection filter={{ groupId: '5b33c671-75af-4c31-8624-a7b84f06825e' }} />
```

| Export | What it is |
| --- | --- |
| `OverviewPage` | The page body: the shared connect, rc.12, no-access and unreachable states, then the sections you pass, ordered. |
| `OverviewFleetHealthSection`, `OverviewSystemsSection`, `OverviewProblemsSection`, `OverviewAnomaliesSection`, `OverviewIncidentsSection`, `OverviewMaintenanceSection`, `OverviewSloSection` | The sections. Props: `filter` (`{ groupId?, mineOnly? }`), `now` (a clock for tests), `bare` (no card frame); the systems section also takes `pageSize`. |
| `OverviewSectionBlueprint`, `CHECKSTACK_OVERVIEW_PAGE_ID` | Make an extension that attaches to the page. |
| `OverviewSectionCard` | The card chrome (header, states, footer hint) to build a section of your own on. |
| `useOverviewSection({ section, filter })` | The data layer of one section: connection, the advertised widget and its payload, reduced to one state (`loading`, `needs-connect`, `unsupported`, `hidden`, `error`, `ready`). |
| `useOverviewAccess({ filter })` | The page-level decision (`needs-connect`, `unsupported`, `no-access`, `error`, `ready`). |
| `OverviewFilterProvider`, `useOverviewFilter` | Give a group of sections one filter. |
| `OVERVIEW_WIDGET_IDS`, `OVERVIEW_DATA_SCHEMAS` and the `*OverviewData` schemas (from `@checkstack/backstage-plugin-common`) | The Checkstack widget behind each section and its payload as zod schemas, which the contract suite checks against a real Checkstack. |

## Related

- [Home page widgets](/checkstack/developer-guide/integrations/backstage-plugin/home-widgets/) covers the six "my systems" widgets.
- [Entity page](/checkstack/developer-guide/integrations/backstage-plugin/entity-page/) shows one component instead of the whole instance.
- [Configuration reference](/checkstack/developer-guide/integrations/backstage-plugin/configuration/) lists every `app-config.yaml` key.
