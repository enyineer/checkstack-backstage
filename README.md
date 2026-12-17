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
| [`checkstack:system:update`](#checkstacksystemupdate) | Changes a system's name, description, metadata, groups, environments and links. | yes |
| [`checkstack:system:delete`](#checkstacksystemdelete) | Deletes a system (needs `confirm: true`). | yes |
| [`checkstack:healthcheck:update`](#checkstackhealthcheckupdate) | Changes a health check's name, config, interval, collectors and enabled flag. | yes |
| [`checkstack:healthcheck:delete`](#checkstackhealthcheckdelete) | Deletes a health check (needs `confirm: true`). | yes |
| [`checkstack:healthcheck:detach`](#checkstackhealthcheckdetach) | Takes a health check off one system and keeps it. | yes |
| [`checkstack:system:unlink-entity`](#checkstacksystemunlink-entity) | Removes the system link from the workspace's `catalog-info.yaml`. | no (edits the workspace) |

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

The edit and delete actions need **no further rule**: updating or deleting a
system, removing a group membership or link, and updating, deleting, assigning
or detaching a health check all pass the same three. A connection made for the
create actions already runs them (Checkstack still applies the runner's own
access to each system and check), so nobody reconnects when you upgrade to a
version with the edit and delete actions.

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
Checkstack calls the route accepts are the twenty-nine the actions need (a fixed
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
created returns the placeholder id `00000000-0000-4000-8000-000000000000`. The
edit and delete actions report what they WOULD do in the step log (and, for
update, in `changed`) and always return `updated` / `deleted` / `detached` as
`false`.

### How the edit and delete actions behave

- **They act only on what the step names**: a system by `systemId` (or
  `byName: true` with the exact `name`), a health check by `healthCheckId` (or by
  `systemId` with the check's `name`). Nothing is guessed, nothing else is touched.
- **Only what you set changes.** Each field of an update is compared with what
  Checkstack has now; one that already matches is not written, so running a step
  again reports `updated: false` and writes nothing.
- **Names are resolved before anything is written**, so a typo in a group or
  environment fails the step without a half-applied update.
- **Deletes need `confirm: true`**, checked before any Checkstack call (a dry run
  too), and a target that is already gone is skipped (`ifMissing: skip`, the
  default for deletes) or fails (`ifMissing: fail`). Checkstack itself answers
  success for deleting something that is not there, so these actions read first
  and report `deleted: false` honestly.
- **Access** is the runner's own: a connection without the scaffolder rules, or a
  runner who may not manage that system, gets Checkstack's message
  (`Missing access: catalog.system.manage`) and nothing changes.

### What Checkstack removes with a system

`checkstack:system:delete` calls `catalog.deleteSystem`. This is what that does
on Checkstack 1.0.0-rc.11 (read from the handlers and proven by the live suite,
`plugins/plugin-backend/src/live/scaffolder-actions.live.test.ts`):

| Attached to the system | After the delete |
| --- | --- |
| Links, contacts, group and environment memberships | Removed with the system. |
| Team grants (who may read or manage it) and its notification resource | Removed. |
| Health check **assignments** | Removed (shortly after, asynchronously). |
| The health checks themselves (the configurations) | **Kept, unassigned.** They run nowhere. Delete them first with `checkstack:healthcheck:delete` if they should go. |
| SLO objectives and achievements | Deleted. |
| Dependencies to and from other systems | Deleted. |
| Dashboards of the system, log, metric and trace stream links | Deleted / unlinked. |
| Incidents | Kept; the system is removed from them. An incident on other systems stays on those. |
| Maintenance windows | Not cleaned up by Checkstack (no handler found): the window keeps the id of the deleted system. |
| The Backstage entity and its `checkstack.dev/system-id` annotation | Not touched (they live in Backstage). Remove the annotation with `checkstack:system:unlink-entity`. |

The dry run of `checkstack:system:delete` prints this for the system it would
delete (counts of links, groups, SLO objectives, dependencies, incidents,
maintenance windows and the names of its health checks), best effort: a plugin
the runner may not read is left out.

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
| `config` | map | no | `{}` | The strategy's own fields (a timeout, auth, a host and port). A field the strategy does not have fails the step (Checkstack would silently drop it). What the check requests, such as an HTTP URL, goes in `collectors`. |
| `intervalSeconds` | integer (1-2592000) | no | `60` | How often the check runs. |
| `enabled` | boolean | no | `true` | Whether it runs on the system. |
| `collectors` | map[] | no | `[]` | The collectors the check runs: `{ collectorId, config, assertions? }`. An `id` is added when you leave it out. For `healthcheck-http.http` the URL is `{ collectorId: healthcheck-http.request, config: { url, method } }`. |

| Output | Type | Notes |
| --- | --- | --- |
| `healthCheckId` | string | The health check (configuration) id; a placeholder in a dry run. |
| `created` | boolean | `false` when the system already had a check with that name. |
| `systemId` | string | |

**Checkstack permission:** `healthcheck.healthcheck.manage`, or manage on the system.
**Idempotency:** by system and check name (case-insensitive). When the system already has that check the step reports it and changes nothing; it does not update the existing check's configuration.
**Errors:** `Unknown health-check strategy "x". Available: healthcheck-http.http, ...` and `The "healthcheck-http.http" strategy has no config field "url" ... Its fields: ...` (both before anything is written); `The Checkstack system <id> was not found, or you may not read it.`; Checkstack's validation message for a bad collector `config`.

```yaml
- id: check
  name: Add a health check
  action: checkstack:healthcheck:create
  input:
    systemId: ${{ steps.system.output.systemId }}
    name: ${{ parameters.name }} health endpoint
    strategyId: healthcheck-http.http
    config:
      timeout: 5000
    collectors:
      - collectorId: healthcheck-http.request
        config:
          url: https://${{ parameters.name }}.example.com/healthz
          method: GET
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

### `checkstack:system:update`

Changes a system. Every field is optional and only the ones you set change.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `systemId` | string | one of | | The system, e.g. the output of `checkstack:system:lookup`. |
| `byName` | boolean | | `false` | Find the system by the exact (case-insensitive) `name` instead. |
| `name` | string | with `byName` | | The CURRENT name, for `byName` only. To rename, set `newName`. |
| `newName` | string (1-200) | no | | The new name. Checkstack requires names to be unique. |
| `description` | string (max 10000) | no | | The new description. An empty string clears it. |
| `groups` | string[] | no | | The EXACT set of groups (by name) the system is in: it joins the missing ones and leaves the others. Not with `addGroups` / `removeGroups`. |
| `addGroups` | string[] | no | | Existing groups to add the system to. |
| `removeGroups` | string[] | no | | Existing groups to take it out of. |
| `environments` | string[] | no | | The EXACT set of environments (by name). `[]` detaches all. |
| `metadata` | map of string | no | | Fields usable as `{{ system.metadata.<key> }}` in health-check templates. Merged into the existing fields unless `metadataMode` is `replace`. |
| `metadataMode` | `merge` or `replace` | no | `merge` | `replace` makes `metadata` the whole set (`metadata: {}` clears it). |
| `removeMetadata` | string[] | no | | Metadata keys to remove. |
| `addLinks` | `{ url, label? }[]` | no | | Links to add. A URL the system already has is skipped. |
| `removeLinks` | string[] | no | | URLs of links to remove. A URL it does not have is skipped. |
| `ifMissing` | `fail` or `skip` | no | `fail` | When the system does not exist (or you cannot read it). |

| Output | Type | Notes |
| --- | --- | --- |
| `found` | boolean | `false` only when skipped. |
| `systemId`, `systemName`, `url` | string | After the update. Not set when skipped. |
| `changed` | string[] | The fields that changed: `name`, `description`, `metadata`, `groups`, `environments`, `links`. In a dry run, the fields that WOULD change. |
| `updated` | boolean | `false` when nothing needed changing, and always in a dry run. |

**Checkstack permission:** manage on the system (`catalog.system.manage`, or a team editor or owner grant on it); `environments` also need `catalog.environment.manage`; a group needs to be readable by you.
**Identity:** the runner's own Checkstack connection.
**Idempotency:** each field is compared with the system's current value first. A second identical run writes nothing and reports `updated: false`. `groups` and `environments` are exact sets; `addGroups`, `removeGroups`, `addLinks` and `removeLinks` only touch what they name.
**Not here:** the owning team. Moving a system to another team is a change of who may manage it (Checkstack requires `auth.teams.manage` for it), which would need a far broader connection scope than a template should hold; do it in Checkstack.
**Errors:** `The Checkstack system <id> was not found, or you may not read it.` (or `There is no Checkstack system named "X" that you can read.`); `There is no Checkstack group named "X" that you can see. Available: ...` (before anything is written); `A system named "X" already exists` for a rename onto a used name; `Set either groups (the exact set) or addGroups / removeGroups, not both.`; Checkstack's own refusals.

```yaml
- id: update
  name: Update the Checkstack system
  action: checkstack:system:update
  input:
    systemId: ${{ parameters.systemId }}
    description: ${{ parameters.description }}
    addGroups: [Backend services]
    environments: [production, staging]
    metadata:
      baseUrl: https://checkout.example.com
    addLinks:
      - label: Runbook
        url: https://wiki.example.com/checkout
# later: ${{ steps.update.output.updated }}, ${{ steps.update.output.changed }}
```

### `checkstack:system:delete`

Deletes a system. Read [what Checkstack removes with a system](#what-checkstack-removes-with-a-system)
first: its health checks are kept, unassigned.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `systemId` | string | one of | | The system to delete. |
| `byName` | boolean | | `false` | Find the system by the exact (case-insensitive) `name` instead. |
| `name` | string | with `byName` | | The system name, for `byName`. |
| `confirm` | boolean | **yes** | | Must be `true`. Without it the step fails before any Checkstack call, in a dry run too. |
| `ifMissing` | `skip` or `fail` | no | `skip` | When the system does not exist (or you cannot read it). |

| Output | Type | Notes |
| --- | --- | --- |
| `deleted` | boolean | `true` when this run deleted it. `false` when it was not there, and always in a dry run. |
| `found` | boolean | Whether the system existed (and you could read it). |
| `systemId`, `systemName` | string | Only when found. |
| `healthChecks` | `{ id, name }[]` | The checks that were assigned to it. They are kept; delete them with `checkstack:healthcheck:delete` (before the system, or by id after it). |

**Checkstack permission:** manage on the system (`catalog.system.manage`, or a team editor or owner grant on it).
**Identity:** the runner's own Checkstack connection.
**Idempotency:** a system that is already gone is skipped (`found: false, deleted: false`), so a second run is a no-op. It deletes only the one system the input names.
**Dry run:** reads the system and what hangs on it and logs `Dry run: would delete the Checkstack system "X" (...). It has: 2 link(s), 1 group membership(s), ... 1 health check assignment(s) ("Checkout health"; the checks themselves are kept, unassigned)`. Nothing is written.
**Errors:** `checkstack:system:delete deletes a Checkstack system and cannot be undone, so it needs confirm: true. Nothing was changed.`; the not-found messages above with `ifMissing: fail`; Checkstack's own refusals (`Missing access: catalog.system.manage`, or "managed by GitOps": a system a GitOps provider owns cannot be deleted here).

```yaml
- id: delete-system
  name: Delete the Checkstack system
  action: checkstack:system:delete
  input:
    systemId: ${{ parameters.systemId }}
    confirm: true
```

### `checkstack:healthcheck:update`

Changes a health check. Every field is optional and only the ones you set change.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `healthCheckId` | string | one of | | The check, e.g. the output of `checkstack:healthcheck:create`. |
| `systemId` | string | with `name`, or for `enabled` | | With `name`: the system the check is on. With `healthCheckId`: the system `enabled` applies to. |
| `name` | string | with `systemId` | | The CURRENT name of the check on that system. To rename, set `newName`. |
| `newName` | string (1-200) | no | | The new check name. |
| `strategyId` | string | no | | Change the strategy. Then `config` is required and replaces the old config. |
| `config` | map | no | | The strategy's own fields. Merged into the current config (your keys win, the rest and secrets stay) unless `configMode` is `replace`. |
| `configMode` | `merge` or `replace` | no | `merge` | `replace` makes `config` the whole strategy config (a secret you leave out is kept either way). |
| `intervalSeconds` | integer (1-2592000) | no | | How often the check runs. |
| `collectors` | map[] | no | | The collectors, as in `healthcheck:create`. This REPLACES the whole list; an entry without `id` keeps the id of the existing collector at its position. |
| `enabled` | boolean | no | | Run (`true`) or stop (`false`) the check on `systemId`, keeping the rest of that assignment (thresholds, recovery time). Needs `systemId`. |
| `ifMissing` | `fail` or `skip` | no | `fail` | When the check (or its system) does not exist. |

| Output | Type | Notes |
| --- | --- | --- |
| `found` | boolean | `false` only when skipped. |
| `healthCheckId` | string | Not set when skipped. |
| `changed` | string[] | `name`, `strategyId`, `config`, `intervalSeconds`, `collectors`, `enabled`. In a dry run, what WOULD change. |
| `updated` | boolean | `false` when nothing needed changing, and always in a dry run. |

**Checkstack permission:** manage on the check (`healthcheck.healthcheck.manage`, or a team editor or owner grant on it); `enabled` also needs manage on the system. A newly added `${{ secrets.NAME }}` reference needs global health-check manage or the secret-use rule, and changing a destination (host, URL, port) while keeping a stored secret needs the same: Checkstack says so.
**Identity:** the runner's own Checkstack connection.
**Idempotency:** each field is compared with the check's current value (Checkstack's filled-in defaults count as equal). A second identical run writes nothing and reports `updated: false`.
**Validation:** like `healthcheck:create`: an unknown strategy lists the valid ids, and a strategy `config` field the strategy does not have fails (Checkstack would drop it silently). Unknown collector ids and collector config fields are rejected by Checkstack with its own message. Everything is checked before the first write.
**Errors:** `The Checkstack health check <id> was not found, or you may not read it.`; `The Checkstack system "S" has no health check named "X".`; `Unknown health-check strategy "x". Available: ...`; `The "healthcheck-http.http" strategy has no config field "url" ... Its fields: ...`; `Changing the strategy of "X" to "y" needs config too`; `enabled is set per system: add the systemId ...`; `The health check "X" is not assigned to the system <id>, so enabled has nothing to change.`

```yaml
- id: update-check
  name: Point the check at the new URL
  action: checkstack:healthcheck:update
  input:
    systemId: ${{ steps.update.output.systemId }}
    name: ${{ parameters.name }} health
    intervalSeconds: 30
    collectors:
      - collectorId: healthcheck-http.request
        config:
          url: https://${{ parameters.name }}.example.com/healthz
          method: GET
```

### `checkstack:healthcheck:delete`

Deletes a health check with its run history and every assignment of it.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `healthCheckId` | string | one of | | The check to delete. |
| `systemId` | string | with `name` | | With `name`: the system the check is on. With `healthCheckId`: scopes the step to that system (see `allowShared`). |
| `name` | string | with `systemId` | | The name of the check on `systemId` (case-insensitive). |
| `confirm` | boolean | **yes** | | Must be `true`; checked before any Checkstack call, in a dry run too. |
| `allowShared` | boolean | no | `false` | With `systemId`: delete even when the check is assigned to OTHER systems too. |
| `ifMissing` | `skip` or `fail` | no | `skip` | When the check does not exist (or you cannot read it). |

| Output | Type | Notes |
| --- | --- | --- |
| `deleted` | boolean | `true` when this run deleted it. `false` when it was not there, and always in a dry run. |
| `found` | boolean | |
| `healthCheckId`, `healthCheckName` | string | Only when found. |
| `systemIds` | string[] | The systems the check was assigned to (they lose it). |

**Checkstack permission:** manage on the check (`healthcheck.healthcheck.manage`, or a team editor or owner grant on it).
**Identity:** the runner's own Checkstack connection.
**Cascade:** the check, its stored secrets, its run history and all its system assignments are deleted; its team grants go with it. A system that had it is no longer monitored by it.
**Idempotency:** a check that is already gone is skipped (`found: false, deleted: false`). A check named THROUGH a system (`systemId`) that is also assigned to other systems is not deleted unless `allowShared: true`: the step names one system and a delete would stop monitoring on the others too. Use `checkstack:healthcheck:detach` to take it off one system. Naming the check by `healthCheckId` alone is the explicit "this check, everywhere".
**Dry run:** logs `Dry run: would delete the health check "X" (...), assigned to "A", "B"`; nothing is written.
**Errors:** `... needs confirm: true. Nothing was changed.`; `The health check "X" is also assigned to 1 other system(s) ("B"); deleting it would stop monitoring there too. Use checkstack:healthcheck:detach ... or set allowShared: true ...`; the not-found messages with `ifMissing: fail`; Checkstack's own refusals.

```yaml
- id: delete-check
  name: Delete the health check
  action: checkstack:healthcheck:delete
  input:
    systemId: ${{ parameters.systemId }}
    name: ${{ parameters.name }} health
    confirm: true
```

### `checkstack:healthcheck:detach`

Takes a health check off ONE system and keeps the check and its other systems.
(Checkstack separates the two: `disassociateSystem` removes the assignment,
`deleteConfiguration` removes the check.) The assignment's own settings
(thresholds, enabled flag, recovery time) are lost with it.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `systemId` | string | **yes** | | The system to take the check off. |
| `healthCheckId` | string | one of | | The check to detach. |
| `name` | string | one of | | The name of the check on the system (case-insensitive). |
| `confirm` | boolean | **yes** | | Must be `true`; checked before any Checkstack call. |
| `ifMissing` | `skip` or `fail` | no | `skip` | When the check is not on the system (or does not exist). |

| Output | Type | Notes |
| --- | --- | --- |
| `detached` | boolean | `true` when this run removed it. `false` when it was not on the system, and always in a dry run. |
| `found` | boolean | Whether the check was on the system. |
| `healthCheckId` | string | Only when found. |
| `systemId` | string | |

**Checkstack permission:** manage on the system and on health checks (`catalog.system.manage` and `healthcheck.healthcheck.manage`, or team grants).
**Identity:** the runner's own Checkstack connection.
**Idempotency:** a check that is not on the system is skipped, so a second run is a no-op.
**Errors:** `... needs confirm: true. Nothing was changed.`; `The health check "X" is not assigned to the system <id>.` with `ifMissing: fail`.

```yaml
- id: detach
  name: Stop monitoring this system with the shared check
  action: checkstack:healthcheck:detach
  input:
    systemId: ${{ parameters.systemId }}
    name: Shared TLS expiry
    confirm: true
```

### `checkstack:system:unlink-entity`

The inverse of `checkstack:system:link-entity`: removes the
`checkstack.dev/system-id` annotation from the entity in the workspace's
`catalog-info.yaml`. It edits the YAML in place (comments, key order and other
entities are kept), drops the `annotations` map when the link was its only
entry, and does nothing when the annotation is not there. It makes **no
Checkstack call**; the link lives in the file.

| Input | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `path` | string | no | `catalog-info.yaml` | The catalog file, relative to the workspace root. |
| `entityName` | string | no | | The `metadata.name` of the entity. Needed when the file holds several entities. |
| `systemId` | string | no | | Only remove the link when it points at this system; a link to another system is left alone. |

| Output | Type | Notes |
| --- | --- | --- |
| `annotation` | string | `checkstack.dev/system-id`. |
| `entityName` | string | |
| `changed` | boolean | `false` when the entity had no link (or one to another system than `systemId`). |
| `previousSystemId` | string | The system it was linked to, when it had the annotation. |
| `path` | string | |

**Checkstack permission:** none.
**Idempotency:** running it again changes nothing and reports `changed: false`.
**Errors:** `There is no catalog-info.yaml in the workspace. Fetch the repository (fetch:plain) before this step.`; `The catalog file holds N entities (...); set entityName to choose one.`; a path outside the workspace is refused.

The action edits the workspace only. To change the repository, check it out with
`fetch:plain`, run this step and open a pull request with
`publish:github:pull-request` (see the teardown template below).

```yaml
- id: unlink
  name: Remove the Checkstack link
  action: checkstack:system:unlink-entity
  input:
    systemId: ${{ parameters.systemId }}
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
          timeout: 5000
        collectors:
          - collectorId: healthcheck-http.request
            config:
              url: ${{ parameters.healthUrl }}
              method: GET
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

### A template that updates a system and its check

Changes the description, the environments and the health check of an existing
service. Run it again and every step reports `updated: false`.

```yaml
apiVersion: scaffolder.backstage.io/v1beta3
kind: Template
metadata:
  name: update-monitoring
  title: Update monitoring
  description: Change what Checkstack monitors for a service.
spec:
  owner: group:platform
  type: service
  parameters:
    - title: The service
      required: [name, healthUrl]
      properties:
        name:
          title: Service name (the Checkstack system)
          type: string
        description:
          title: Description
          type: string
        healthUrl:
          title: Health endpoint
          type: string
        intervalSeconds:
          title: Check every (seconds)
          type: integer
          default: 60
  steps:
    - id: system
      name: Update the system
      action: checkstack:system:update
      input:
        byName: true
        name: ${{ parameters.name }}
        description: ${{ parameters.description }}
        environments: [production]
        ifMissing: fail
    - id: check
      name: Update the health check
      action: checkstack:healthcheck:update
      input:
        systemId: ${{ steps.system.output.systemId }}
        name: ${{ parameters.name }} health
        intervalSeconds: ${{ parameters.intervalSeconds }}
        collectors:
          - collectorId: healthcheck-http.request
            config:
              url: ${{ parameters.healthUrl }}
              method: GET
  output:
    links:
      - title: Open in Checkstack
        url: ${{ steps.system.output.url }}
    text:
      - title: What changed
        content: |
          System: ${{ steps.system.output.changed }}
          Health check: ${{ steps.check.output.changed }}
```

### A teardown template

Deletes the health check, deletes the system and removes the link from the
component's repository. Run a dry run first: it lists what would go and writes
nothing. The check is deleted first because deleting a system only unassigns its
checks.

```yaml
apiVersion: scaffolder.backstage.io/v1beta3
kind: Template
metadata:
  name: decommission-monitoring
  title: Decommission monitoring
  description: Remove a service from Checkstack.
spec:
  owner: group:platform
  type: service
  parameters:
    - title: The service
      required: [name, repoUrl, repoContentsUrl]
      properties:
        name:
          title: Service name (the Checkstack system)
          type: string
        repoContentsUrl:
          title: Repository contents URL (where catalog-info.yaml lives)
          type: string
          description: For example https://github.com/acme/checkout/tree/main
        repoUrl:
          title: Repository (for the pull request)
          type: string
          ui:field: RepoUrlPicker
          ui:options:
            allowedHosts: [github.com]
    - title: Confirm
      required: [confirm]
      properties:
        confirm:
          title: Delete the Checkstack system and its health check. This cannot be undone.
          type: boolean
  steps:
    - id: system
      name: Find the system
      action: checkstack:system:lookup
      input:
        name: ${{ parameters.name }}
    - id: delete-check
      name: Delete the health check
      action: checkstack:healthcheck:delete
      if: ${{ steps.system.output.found }}
      input:
        systemId: ${{ steps.system.output.systemId }}
        name: ${{ parameters.name }} health
        confirm: ${{ parameters.confirm }}
    - id: delete-system
      name: Delete the system
      action: checkstack:system:delete
      input:
        byName: true
        name: ${{ parameters.name }}
        confirm: ${{ parameters.confirm }}
    - id: fetch
      name: Check out the repository
      action: fetch:plain
      input:
        url: ${{ parameters.repoContentsUrl }}
    - id: unlink
      name: Remove the Checkstack link
      action: checkstack:system:unlink-entity
      input: {}
    - id: pr
      name: Open a pull request
      action: publish:github:pull-request
      if: ${{ steps.unlink.output.changed }}
      input:
        repoUrl: ${{ parameters.repoUrl }}
        branchName: remove-checkstack-link
        title: Remove the Checkstack link
        description: The Checkstack system was deleted.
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
