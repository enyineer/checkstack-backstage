# checkstack-backstage

The [Checkstack](https://github.com/enyineer/checkstack) plugin for Backstage. It shows Checkstack health, problems,
incidents, maintenance and SLOs inside Backstage, AS the signed-in viewer: the
viewer's Checkstack account decides what they see, and a viewer without access
sees nothing rather than an empty widget.

Five packages, all built against the Checkstack interface
(`docs/src/content/docs/developer-guide/integrations/backstage-interface.md` in
the Checkstack monorepo):

| Package | Role |
| --- | --- |
| `@checkstack/backstage-plugin-common` | Types and zod schemas shared by the frontend and the backend, the vendored widget layout JSON Schema (pinned by sha256) and the annotations, entity-ref helpers and OAuth registration constants. |
| `@checkstack/backstage-plugin` | Frontend (New Frontend System): the Checkstack entity tab and its four section cards (health, problems, incidents and maintenance, SLO budget), the instance overview page and its seven sections, the status card, six "my systems" home page widgets (and the seven overview sections as home widgets), the setup checker page, the Connect Checkstack flow, the link review view and the personal connection. BUI (`@backstage/ui`) only. |
| `@checkstack/backstage-plugin-backend` | Backend (new backend system): DCR confidential-client registration with a static fallback, a per-user encrypted token store in Backstage's shared database, an as-the-viewer embed proxy, the setup-check endpoint and the allow-listed route the scaffolder actions use. |
| `@checkstack/backstage-plugin-catalog-backend-module` | Catalog module: reads the `checkstack.dev/system-id` and `checkstack.dev/import` annotations, no external calls. |
| `@checkstack/backstage-plugin-scaffolder-backend-module` | Scaffolder module: the `checkstack:*` actions (look up and create systems, add health checks, link a generated entity), run as the person who started the template. |

## Compatibility

| Component | Supported |
| --- | --- |
| Checkstack | 1.0.0-rc.11 and later; the [overview page](#overview-page) needs 1.0.0-rc.12 and says so on rc.11. The newest release candidate is tested every day (see [Contract tests](#contract-tests)). |
| Backstage | 1.57 and later, New Frontend System and new backend system |
| Node.js | 24 or later |

The plugin talks to Checkstack over its public HTTP API only (the embed widget
procedures, the linking procedures, the OAuth server and the served widget layout
schema), so it does not have to be installed into Checkstack.

## Setup

Install the three packages that carry code (the shared types come as a dependency):

```bash
yarn --cwd packages/app add @checkstack/backstage-plugin
yarn --cwd packages/backend add @checkstack/backstage-plugin-backend @checkstack/backstage-plugin-catalog-backend-module
```

```ts
// packages/backend/src/index.ts
backend.add(import('@checkstack/backstage-plugin-backend'));
backend.add(import('@checkstack/backstage-plugin-catalog-backend-module'));
```

The frontend plugin is discovered when `app.packages` is `all`; otherwise pass it
to `createApp({ features: [...] })`.

To use the [scaffolder actions](#scaffolder-actions) add the scaffolder module as
well and turn the actions on (see that section):

```bash
yarn --cwd packages/backend add @checkstack/backstage-plugin-scaffolder-backend-module
```

```ts
backend.add(import('@checkstack/backstage-plugin-scaffolder-backend-module'));
```

```yaml
# app-config.yaml
checkstack:
  baseUrl: https://checkstack.example.com
  # Encrypts the per-user Checkstack tokens at rest (AES-256-GCM). Required unless
  # backend.auth.keys[0].secret is set, from which a plugin-scoped key is derived.
  tokenEncryptionSecret: ${CHECKSTACK_TOKEN_SECRET}
  # Optional: the pre-registered static client, used when DCR is off.
  # clientId: checkstack-backstage
  # clientSecret: ${CHECKSTACK_CLIENT_SECRET}
  # Optional: let people who manage a system Link / Reject / Restore component
  # links in the link review. Off by default (the connection is read-only).
  # allowLinkManagement: true
```

Checkstack needs its MCP OAuth server and **Allow dynamic client registration**
turned on once (Settings > Organization > Sign-in > MCP server); the backend then
registers itself on first start and reuses the client. The setup checker page
(`/checkstack/setup`) reports anything missing, including whether Dynamic Client
Registration or the static client is in use.

**On `checkstack.tokenEncryptionSecret`:** a default Backstage app configures no
`backend.auth.keys`, so the plugin refuses to start without a secret rather than
store refresh tokens under a guessable key. Set the key explicitly (a long random
string). If your backend already has `backend.auth.keys[0].secret`, the plugin
derives a plugin-scoped key from it and the option can stay unset. The setup
checker states which of the two is active.

### Home page widgets

Backstage's home page lists widgets in its **Add widget** dialog. To show the
Checkstack widgets by default, give the page a default layout:

```yaml
app:
  extensions:
    - page:home:
        config:
          defaultConfig:
            - { component: checkstack-problems, column: 0, row: 0, width: 6, height: 5 }
            - { component: checkstack-my-systems, column: 6, row: 0, width: 6, height: 5 }
            - { component: checkstack-maintenance, column: 0, row: 5, width: 6, height: 5 }
            - { component: checkstack-slo-budget, column: 6, row: 5, width: 6, height: 5 }
            - { component: checkstack-recent-runs, column: 0, row: 10, width: 6, height: 5 }
            - { component: checkstack-dashboards, column: 6, row: 10, width: 6, height: 5 }
```

The full setup guide (annotations, catalog import, team sync, identity mapping,
link review, troubleshooting) is in the Checkstack docs:
[Integrations > Backstage](https://enyineer.github.io/checkstack/developer-guide/integrations/backstage/).

## Development

```bash
yarn install
yarn tsc       # typecheck every package
yarn lint      # eslint (includes the no-MUI rule)
yarn test      # jest
```

### Contract tests

`yarn test` is hermetic. The contract suite runs the plugin's own code against a
real Checkstack and fails when Checkstack changes something the plugin depends on:

- every procedure schema the plugin parses (embed and linking) is compared with
  the JSON Schema the live Checkstack publishes (`api-docs.getEndpoint`), as are
  the OAuth endpoints, scopes and the served widget layout schema;
- a real DCR registration, the authorization-code + PKCE flow (headless), the
  catalog import of a fixture catalog, every default widget's data on every
  surface and a Reject / Restore / Link run through the link review proxy.

```bash
yarn test:live:docker                                   # newest Checkstack release candidate
CHECKSTACK_IMAGE_TAG=1.0.0-rc.11 yarn test:live:docker  # a specific image tag
CHECKSTACK_LIVE_URL=http://localhost:3000 yarn test:live  # an instance you already run
yarn sync:contract --repo ../checkstack                 # refresh the vendored widget schema
```

It needs Docker and runs in CI on every PR and daily against the newest tag
(`.github/workflows/checkstack-contract.yml`). See `scripts/live/` for the harness.

Visual gallery (every element and every surface, light and dark):

```bash
yarn visual:build
SHOTS_DIR=/some/dir yarn visual:shots
```

## Design notes

- **BUI only.** Every screen and every widget primitive renders with
  `@backstage/ui`. `@material-ui/*` and `@mui/*` are forbidden by a
  `no-restricted-imports` ESLint rule and by a guard test that scans each
  package's source and manifest.
- **The widget vocabulary is data.** Checkstack contributes widgets as JSON
  layouts; the renderer maps semantic tokens (`tone`, `accent`, `emphasis`,
  `size`, `density`) onto BUI token families, so the same layout follows the host
  theme in light and dark. There is no colour literal, raw CSS, HTML or JS in the
  vocabulary.
- **The JSON Schema is the contract.** `widget-layout.v1.schema.json` is vendored
  byte-for-byte and pinned by sha256; a zod mirror of it is validated against the
  same fixtures with Ajv (`schema-parity.test.ts`), and a cross-repo test compares
  the vendored bytes with the Checkstack copy when `CHECKSTACK_REPO` is set.
- **Tokens never reach the frontend.** The backend holds the viewer's refresh
  token encrypted in Backstage's shared database, keyed by
  `(userEntityRef, baseUrl, clientId)`, with a single-use OAuth `state` and a
  per-user refresh lease so N pods behave as one store.
- **The transport is Checkstack's oRPC RPC wire protocol.** Every Checkstack
  procedure is called with the request body `{ json: input }` and read back from
  `{ json: output }` (`orpc-transport.ts`). The embed reads and the linking
  procedures share this one transport.
- **Home widgets resolve against the viewer's own entity ref.** A `home` widget
  is not entity-scoped, but the frozen `resolveWidgetData` contract requires an
  entity ref, so the host passes the viewer's own Backstage user entity ref. The
  Checkstack provider maps it to the systems that user may read, so a home widget
  can only ever show the viewer's own systems.

## Entity page

The Checkstack tab on a catalog entity is a default, not a fixed page. Every
section is its own extension (an `entity-card`), the tab composes the sections
attached to it, and each section can also be placed anywhere else an entity card
fits, or used as a plain React component.

### What is installed

| Extension id | Kind | Attaches to | Enabled by default |
| --- | --- | --- | --- |
| `entity-content:checkstack/checkstack` | `entity-content` (the tab, path `checkstack`, group `operation`) | `page:catalog/entity` `contents`; takes the sections on its `cards` input | yes (on components, systems and resources) |
| `entity-card:checkstack/health` | `entity-card` (health status, result strip, each check with its recent runs as a strip) | tab input `cards`, order 10 | yes |
| `entity-card:checkstack/problems` | `entity-card` ("Problems and anomalies": open-problem count and alert rows, then the active anomalies) | tab input `cards`, order 20 | yes |
| `entity-card:checkstack/incidents` | `entity-card` (incidents and maintenance on one timeline) | tab input `cards`, order 30 | yes |
| `entity-card:checkstack/slo` | `entity-card` (error budget remaining, meter and verdict, and each objective's burn rate and trend) | tab input `cards`, order 40 | yes |
| `entity-card:checkstack/checkstack-status` | `entity-card` (compact status badge, type `info`) | `entity-content:catalog/overview` `cards` | yes (on components) |

Each section card

- reads only widgets Checkstack serves (`embed.listWidgets` and
  `embed.resolveWidgetData`, the `healthcheck.*`, `problems.openSection`,
  `incident.open`, `maintenance.forEntity` and `slo.budget` widgets) AS the
  viewer, so a viewer without access sees nothing they cannot read;
- links to the linked system ("Open in Checkstack");
- shows four states that are not data and never confuses them with an empty
  result: **connect** (the viewer has not connected Checkstack), **not linked**
  (the entity has no applied link; a suggestion is not a link), **error** (the
  call failed, with Retry) and **empty** (Checkstack answered and there is
  nothing, shown as an all-clear for problems and incidents). A section the
  viewer may not read at all renders nothing;
- has a default entity filter that keeps it off entities with no Checkstack
  annotation (`checkstack.dev/system-id`, or `checkstack.dev/import: "true"`);
- takes the config `order` (number, lower first in the tab), `environment`
  (default `production`; inside the tab the tab's picker wins), `filter` (an
  entity predicate that replaces the default filter) and `type` (`content` or
  `info`, the overview column).

The tab itself owns what is shared: the line that states the link ("Linked to
Checkout by annotation in catalog-info.yaml"), the environment picker, the one
Connect Checkstack card and the one not-linked message, so those appear once and
not once per card.

> [!NOTE]
> The recent runs per check (`healthcheck.checkHistory`), the anomalies
> (`anomaly.activeSection`) and the budget burn (`slo.burn`) come from
> Checkstack 1.0.0-rc.12. On an older Checkstack a card shows exactly what it
> showed before, with no error and no placeholder. What Checkstack serves bounds
> what a card can show: the burn rate and trend are Checkstack's own numbers.

### 1. Zero config

Install the plugin and open a component that carries a Checkstack annotation:
the **Checkstack** tab is there, with the four cards. Nothing to configure beyond
`checkstack.baseUrl`.

### 2. Compose it with `app-config.yaml`

Everything below is app config, in the standard `app.extensions` list. A key is
an extension id; `false` disables it; `attachTo` moves it; `config` configures
it.

**Disable the tab** (the cards stay available to place elsewhere):

```yaml
app:
  extensions:
    - entity-content:checkstack/checkstack: false
```

**Place cards individually on the overview** and drop the tab:

```yaml
app:
  extensions:
    - entity-content:checkstack/checkstack: false
    - entity-card:checkstack/health:
        attachTo: { id: 'entity-content:catalog/overview', input: cards }
    - entity-card:checkstack/problems:
        attachTo: { id: 'entity-content:catalog/overview', input: cards }
```

**Keep the tab, reorder and disable cards.** Lower `order` comes first; the
defaults are health 10, problems 20, incidents 30, SLO 40:

```yaml
app:
  extensions:
    - entity-card:checkstack/problems: false        # no problems card
    - entity-card:checkstack/slo:
        config:
          order: 1                                   # SLO first
```

**Show a card on entities with no annotation** (for example links you accepted
in the link review, which carry no annotation). `filter` replaces the default
filter; the card then shows its not-linked state until the entity is linked:

```yaml
app:
  extensions:
    - entity-card:checkstack/health:
        config:
          filter: { kind: component }
```

**Read another environment:**

```yaml
app:
  extensions:
    - entity-card:checkstack/health:
        config:
          environment: staging
```

**Add your own section to the tab.** The tab composes anything attached to its
`cards` input that provides an element, the same data an entity card provides.
Its `filter` is honoured, and a section with no order is placed after the
Checkstack cards:

```tsx
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { createFrontendModule } from '@backstage/frontend-plugin-api';

const runbookCard = EntityCardBlueprint.make({
  name: 'runbook',
  attachTo: { id: 'entity-content:checkstack/checkstack', input: 'cards' },
  params: {
    loader: async () => <RunbookCard />,
    filter: entity => Boolean(entity.metadata.annotations?.['acme.dev/runbook']),
  },
});

export default createFrontendModule({
  pluginId: 'checkstack',
  extensions: [runbookCard],
});
```

To place it among the Checkstack cards, give it the order data (here between
health, 10, and problems, 20); the extra output restates the blueprint's own:

```tsx
import { coreExtensionData } from '@backstage/frontend-plugin-api';
import { checkstackCardOrderDataRef } from '@checkstack/backstage-plugin';

const orderedCard = EntityCardBlueprint.makeWithOverrides({
  name: 'runbook',
  attachTo: { id: 'entity-content:checkstack/checkstack', input: 'cards' },
  output: [
    coreExtensionData.reactElement,
    EntityCardBlueprint.dataRefs.filterFunction.optional(),
    EntityCardBlueprint.dataRefs.filterExpression.optional(),
    EntityCardBlueprint.dataRefs.type.optional(),
    checkstackCardOrderDataRef.optional(),
  ],
  factory(originalFactory) {
    return [
      ...originalFactory({ loader: async () => <RunbookCard /> }),
      checkstackCardOrderDataRef(15),
    ];
  },
});
```

> [!NOTE]
> The sections reach the tab through the extension tree, so they follow the app
> config of the app they run in. If you disable the tab, cards still attached to
> it are not rendered; re-attach them with `attachTo` (above) first.

### 3. Compose it in code

Apps that build entity pages in code (the legacy frontend system or a custom
page) use the same sections as plain components. They need an entity context
(`EntityProvider`) or an `entityRef` prop, and the Checkstack API from the
plugin (`checkstackApiRef`).

```tsx
import {
  EntityCheckstackTab,
  EntityHealthCard,
  EntityIncidentsCard,
  EntityProblemsCard,
  EntitySloCard,
} from '@checkstack/backstage-plugin';

// The whole tab, with its own selection of sections.
<EntityCheckstackTab>
  <EntityHealthCard />
  <EntitySloCard />
</EntityCheckstackTab>

// Or one section on its own, for any entity.
<EntityProblemsCard entityRef="component:default/checkout-api" environment="staging" />
```

| Export | What it is |
| --- | --- |
| `EntityCheckstackTab` | The tab: link line, environment picker, connect and not-linked states, then its children (or the four cards). |
| `EntityHealthCard`, `EntityProblemsCard`, `EntityIncidentsCard`, `EntitySloCard` | The sections. Props: `entityRef`, `environment`, `now` (a clock for tests). |
| `useCheckstackSection({ widgetIds, entityRef, environment })` | The data layer of a section: connection, link and widgets, reduced to one `SectionState` (`loading`, `needs-connect`, `not-linked`, `error`, `hidden`, `ready`). Build your own section with it. |
| `SECTION_WIDGET_IDS` | The Checkstack widget ids each section reads. |
| `checkstackCardOrderDataRef` | The extension data that orders a section in the tab. |
| `healthSummaryDataSchema`, `healthChecksDataSchema`, `problemsDataSchema`, `incidentsDataSchema`, `maintenanceDataSchema`, `sloDataSchema` (from `@checkstack/backstage-plugin-common`) | The payload of each widget, as zod schemas the contract suite checks against a real Checkstack. |

If Checkstack serves a payload a card does not recognise (a newer Checkstack),
the card renders the widget's own layout instead of a blank card.

## Overview page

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

### What is installed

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

### 1. Zero config

Install the plugin: **Checkstack** appears in the sidebar and `/checkstack/overview` shows
the seven sections. Connect once and the viewer sees their own instance.

### 2. Compose it with `app-config.yaml`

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

### 3. Add your own section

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

### 4. Home page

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

### 5. Compose it in code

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

## Scaffolder actions

`@checkstack/backstage-plugin-scaffolder-backend-module` adds `checkstack:*`
actions that your own templates use. It ships **no templates**: you decide what a
new service gets, and these are the building blocks.

| Action | Does | Changes Checkstack |
| --- | --- | --- |
| [`checkstack:system:lookup`](#checkstacksystemlookup) | Finds a system by name. | no |
| [`checkstack:system:create`](#checkstacksystemcreate) | Creates a system (or reuses it) and places it in a group, environments and links. | yes |
| [`checkstack:healthcheck:create`](#checkstackhealthcheckcreate) | Adds a health check to a system. | yes |
| [`checkstack:system:link-entity`](#checkstacksystemlink-entity) | Links the generated catalog entity to a system. | no (edits the workspace) |

They appear on `/create/actions` with their schemas and examples.

### Install and turn on

```bash
yarn --cwd packages/backend add @checkstack/backstage-plugin-scaffolder-backend-module
```

```ts
// packages/backend/src/index.ts
backend.add(import('@checkstack/backstage-plugin-scaffolder-backend-module'));
```

The actions are **off** until you opt in, because they make the connection
write-capable:

```yaml
# app-config.yaml
checkstack:
  baseUrl: https://checkstack.example.com
  allowScaffolderActions: true
```

With it on, the Connect Checkstack consent also asks for exactly three
Checkstack access rules, never the broad `checkstack:write` bundle:
`catalog.system.manage`, `catalog.environment.manage` and
`healthcheck.healthcheck.manage`. People who connected before you turned it on
reconnect once from `/checkstack`; a run by someone who has not says so. No
re-registration of the Backstage client is needed.

### Whose identity the actions run under

**The person who started the template.** Nothing else, and there is no fallback.

1. The scaffolder module asks the Checkstack backend plugin to make one Checkstack
   call, with a Backstage on-behalf-of token for the person who started the
   task. The module never holds a Checkstack token.
2. The backend plugin takes the person from that token and uses **their own**
   stored Checkstack token (the one they created with Connect Checkstack).
3. Checkstack applies that person's own access to the call. If they could not
   create the system in Checkstack, the step fails with Checkstack's message.

So a template cannot do more in Checkstack than the person running it. The only
Checkstack calls the route accepts are the fifteen the actions need (a fixed
allow-list, `ACTION_PROCEDURES` in the common package); a template cannot reach
any other procedure through it.

A run with no signed-in person (a task started by a service, a schedule) or by
someone who has not connected Checkstack **fails** with a message that says what
to do. There is no service-account mode and nothing in this plugin reads a
Checkstack service token; if you need unattended provisioning, run it with
Checkstack's own automation or API keys, not through this plugin.

| You see | Meaning and fix |
| --- | --- |
| `... has not connected a Checkstack account. Open the Checkstack page in Backstage (/checkstack), choose Connect Checkstack, then run the template again.` | The runner has no connection. |
| `... connected Checkstack before the scaffolder actions were enabled, so the connection is read-only. Reconnect Checkstack ...` | The connection lacks the write rules. Reconnect once. |
| `The Checkstack scaffolder actions are off. Set checkstack.allowScaffolderActions: true ...` | The option is not set on the Backstage backend. |
| `The Checkstack scaffolder actions run as the person who started the template. This run has no signed-in user.` | A service-started task. Start it as a person. |
| Checkstack's own message (`A system named "X" already exists`, `Missing access: catalog.system.manage`, `Unknown health-check strategy "x". Available: ...`) | Checkstack refused the call; the message is passed through verbatim. |

Every action supports **dry runs** (the template editor's dry run): reads happen,
nothing in Checkstack or the workspace is written, and a system that would be
created returns the placeholder id `00000000-0000-4000-8000-000000000000`.

### `checkstack:system:lookup`

Finds a Checkstack system by its exact name (case-insensitive), for templates
that should reuse a system. Read-only.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `name` | string | yes | | The exact system name. |
| `failIfMissing` | boolean | no | `false` | Fail the step when there is no such system. |

| Output | Type | Notes |
| --- | --- | --- |
| `found` | boolean | |
| `systemId` | string | Only when found. |
| `systemName` | string | The name as Checkstack spells it. Only when found. |
| `url` | string | A link to the system. Only when found. |

**Checkstack permission:** read access to the system (`catalog.system.read`, or a team read grant); the plain connection has it.
**Idempotency:** read-only.
**Errors:** `There is no Checkstack system named "X" that you can read.` (with `failIfMissing`).

```yaml
- id: lookup
  name: Find the platform system
  action: checkstack:system:lookup
  input:
    name: Platform
    failIfMissing: true
# later: ${{ steps.lookup.output.systemId }}
```

### `checkstack:system:create`

Creates a system, or reuses the one with that name, and optionally places it in a
group and environments and adds links.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `name` | string (1-200) | yes | | The system name. Checkstack requires it to be unique; it is the idempotency key. |
| `description` | string | no | | |
| `team` | string | no | | The owning team's name. Needed when you hold a team grant and no global rule. Ignored for a system that exists. |
| `teamId` | string | no | | The team id instead of `team`. Not both. |
| `group` | string | no | | The name of an existing group to put the system in. |
| `environments` | string[] | no | | Names of existing environments to attach (added to the ones it has). |
| `metadata` | map of string | no | | Key/value fields on a NEW system, usable as `{{ system.metadata.<key> }}` in health-check templates. |
| `links` | `{ url, label? }[]` | no | | Links on the system, e.g. its Backstage page. A URL already on the system is skipped. |
| `ifExists` | `reuse` or `fail` | no | `reuse` | What to do when the name exists. |

| Output | Type | Notes |
| --- | --- | --- |
| `systemId` | string | The system id (the placeholder in a dry run for a system that does not exist). |
| `systemName` | string | |
| `url` | string | A link to the system in Checkstack. |
| `created` | boolean | `false` when the system already existed. |

**Checkstack permission:** `catalog.system.manage`, or a team create-capability grant on `catalog.system` (then set `team`); `group` and `links` need manage on the system and read on the group; `environments` need `catalog.environment.manage`.
**Idempotency:** by system name. A second run finds the system, adds only the group, environments and links it lacks and reports `created: false`; it never creates a duplicate and never updates an existing system's description. Names (`team`, `group`, `environments`) are resolved before anything is written, so a typo fails the step without leaving a half-configured system.
**Errors:** `A Checkstack system named "X" already exists (...) and ifExists is "fail".`; `There is no Checkstack group named "X" that you can see. Available: "A", "B".` (also for `team` and environments); `Set either team or teamId, not both.`; Checkstack's own refusals.

```yaml
- id: system
  name: Create the Checkstack system
  action: checkstack:system:create
  input:
    name: ${{ parameters.name }}
    description: ${{ parameters.description }}
    team: Payments
    group: Backend services
    environments: [production]
    links:
      - label: Backstage
        url: https://backstage.example.com/catalog/default/component/${{ parameters.name }}
# later: ${{ steps.system.output.systemId }}, ${{ steps.system.output.url }}
```

### `checkstack:healthcheck:create`

Creates a health check and attaches it to a system.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `systemId` | string | yes | | The system, e.g. `${{ steps.system.output.systemId }}`. |
| `name` | string (1-200) | yes | | The check name. With the system it is the idempotency key. |
| `strategyId` | string | yes | | e.g. `healthcheck-http.http`, `healthcheck-tcp.tcp`. Checked against the strategies Checkstack lists. |
| `config` | map | no | `{}` | The strategy's configuration. |
| `intervalSeconds` | integer (1-2592000) | no | `60` | How often the check runs. |
| `enabled` | boolean | no | `true` | Whether it runs on the system. |
| `collectors` | map[] | no | `[]` | Collectors that extend the strategy, as Checkstack defines them. |

| Output | Type | Notes |
| --- | --- | --- |
| `healthCheckId` | string | The health check (configuration) id; a placeholder in a dry run. |
| `created` | boolean | `false` when the system already had a check with that name. |
| `systemId` | string | |

**Checkstack permission:** `healthcheck.healthcheck.manage`, or manage on the system.
**Idempotency:** by system and check name (case-insensitive). When the system already has that check the step reports it and changes nothing; it does not update the existing check's configuration.
**Errors:** `Unknown health-check strategy "x". Available: healthcheck-http.http, ...` (before anything is written); `The Checkstack system <id> was not found, or you may not read it.`; Checkstack's validation message for a bad `config`.

```yaml
- id: check
  name: Add a health check
  action: checkstack:healthcheck:create
  input:
    systemId: ${{ steps.system.output.systemId }}
    name: ${{ parameters.name }} health endpoint
    strategyId: healthcheck-http.http
    config:
      url: https://${{ parameters.name }}.example.com/healthz
      method: GET
      timeout: 5000
    intervalSeconds: 60
```

### `checkstack:system:link-entity`

Links the entity a template generates to a Checkstack system by writing the
`checkstack.dev/system-id` annotation into the workspace's `catalog-info.yaml`.

Checkstack links a Backstage entity to a system through that annotation, which it
reads from the catalog; there is no API call that creates the link, and it is not
made when the system is created. So this action edits the file before it is
published and registered, the same link the annotation gives by hand. It edits
the YAML in place (comments, key order and other entities in the file are kept).

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `systemId` | string | yes | | The system to link. |
| `path` | string | no | `catalog-info.yaml` | The catalog file, relative to the workspace root. |
| `entityName` | string | no | | The `metadata.name` of the entity. Needed when the file holds several entities. |
| `onConflict` | `fail` or `replace` | no | `fail` | What to do when the entity is already linked to a different system. |
| `verify` | boolean | no | `true` | Check that the system exists and you can read it before writing. |

| Output | Type | Notes |
| --- | --- | --- |
| `annotation` | string | `checkstack.dev/system-id`. |
| `systemId` | string | |
| `entityName` | string | The entity that was linked. |
| `changed` | boolean | `false` when it already carried this link. |
| `path` | string | |

**Checkstack permission:** read on the system (only for `verify`; no Checkstack write).
**Idempotency:** running it again changes nothing and reports `changed: false`.
**Errors:** `There is no catalog-info.yaml in the workspace. Run fetch:template ... before this step.`; `The catalog file holds N entities (...); set entityName to choose one.`; `"x" is already linked to the Checkstack system <id>. Set onConflict to "replace" ...`; a path outside the workspace is refused.

Run it after the step that creates the file and before the one that publishes it.
Checkstack picks the link up on its next catalog sync (about five minutes, or
trigger a sync on the provider); to have Checkstack create the system itself
instead, put `checkstack.dev/import: "true"` in the skeleton and skip these actions.

```yaml
- id: link
  name: Link the component to the system
  action: checkstack:system:link-entity
  input:
    systemId: ${{ steps.system.output.systemId }}
```

### A complete template

Creates a system, adds a health check, generates the service, links it and
publishes it:

```yaml
apiVersion: scaffolder.backstage.io/v1beta3
kind: Template
metadata:
  name: monitored-service
  title: Monitored service
  description: A service with a Checkstack system and health check from day one.
spec:
  owner: group:platform
  type: service
  parameters:
    - title: The service
      required: [name, healthUrl]
      properties:
        name:
          title: Name
          type: string
          ui:field: EntityNamePicker
        description:
          title: Description
          type: string
        healthUrl:
          title: Health endpoint
          type: string
          description: The URL Checkstack should probe.
    - title: Where it lives
      required: [repoUrl]
      properties:
        repoUrl:
          title: Repository
          type: string
          ui:field: RepoUrlPicker
          ui:options:
            allowedHosts: [github.com]
  steps:
    - id: system
      name: Create the Checkstack system
      action: checkstack:system:create
      input:
        name: ${{ parameters.name }}
        description: ${{ parameters.description }}
        team: Platform
        environments: [production]
    - id: check
      name: Add a health check
      action: checkstack:healthcheck:create
      input:
        systemId: ${{ steps.system.output.systemId }}
        name: ${{ parameters.name }} health
        strategyId: healthcheck-http.http
        config:
          url: ${{ parameters.healthUrl }}
          method: GET
          timeout: 5000
    - id: fetch
      name: Generate the service
      action: fetch:template
      input:
        url: ./skeleton            # holds a catalog-info.yaml for ${{ values.name }}
        values:
          name: ${{ parameters.name }}
          description: ${{ parameters.description }}
    - id: link
      name: Link the component to the system
      action: checkstack:system:link-entity
      input:
        systemId: ${{ steps.system.output.systemId }}
    - id: publish
      name: Publish
      action: publish:github
      input:
        repoUrl: ${{ parameters.repoUrl }}
        description: ${{ parameters.description }}
    - id: register
      name: Register the component
      action: catalog:register
      input:
        repoContentsUrl: ${{ steps['publish'].output.repoContentsUrl }}
        catalogInfoPath: /catalog-info.yaml
  output:
    links:
      - title: Open in Checkstack
        url: ${{ steps.system.output.url }}
      - title: Open the component
        icon: catalog
        entityRef: ${{ steps['register'].output.entityRef }}
```

## Link review and write access

The link review view wires Link / Reject / Restore to the Checkstack linking
procedures AS the viewer. By default the connection is read-only
(`checkstack:write:none`), so those actions are hidden. With
`checkstack.allowLinkManagement: true` the connection also asks for exactly the
`catalog.system.manage` rule (never the broad write bundle); Checkstack still
checks the viewer's own access on every action, so a viewer without manage rights
on the named system gets a denied action, never a widened one. People connected
before the option was turned on reconnect once to pick up the rule.

## Related

- [Checkstack](https://github.com/enyineer/checkstack): the monitoring platform
  this plugin talks to. Its docs describe the Backstage side (linking, catalog
  import, team sync and identity mapping) under Integrations.

## License

[Elastic License 2.0](LICENSE.md), the same as Checkstack.
