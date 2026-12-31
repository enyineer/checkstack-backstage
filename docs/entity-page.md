---
title: "Entity page"
description: "The Checkstack tab and its section cards on a catalog entity: what is installed, how to compose it in app-config.yaml or in code."
sidebar:
  order: 2
---

The Checkstack tab on a catalog entity is a default, not a fixed page. Every
section is its own extension (an `entity-card`), the tab composes the sections
attached to it, and each section can also be placed anywhere else an entity card
fits, or used as a plain React component.

## What is installed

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
> (`anomaly.activeSection`) and the budget burn (`slo.burn`) are additions. When
> Checkstack does not serve one to this viewer (no access, or an administrator
> switched it off), the card shows the rest, with no error and no placeholder.
> What Checkstack serves bounds what a card can show: the burn rate and trend are
> Checkstack's own numbers.

## Zero config

Install the plugin and open a component that carries a Checkstack annotation:
the **Checkstack** tab is there, with the four cards. Nothing to configure beyond
`checkstack.baseUrl`.

## Compose it with `app-config.yaml`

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

## Compose it in code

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

## Related

- [Overview page](/checkstack/developer-guide/integrations/backstage-plugin/overview-page/) shows the whole instance a viewer may see.
- [Configuration reference](/checkstack/developer-guide/integrations/backstage-plugin/configuration/) lists every `app-config.yaml` key.
- [Integrations > Backstage](/checkstack/developer-guide/integrations/backstage/) covers annotations and the Checkstack side.
