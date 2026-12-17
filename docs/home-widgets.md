---
title: "Home page widgets"
description: "The six Checkstack \"my systems\" widgets for the Backstage home page, and how to place them by default with a defaultConfig layout."
sidebar:
  order: 4
---

The plugin adds six widgets to Backstage's home page. Backstage lists them in its **Add widget** dialog, and you can place them by default with a `defaultConfig` layout. The widgets show the systems the viewer's teams own or follow, read AS the viewer.

## Widgets

| Component id | Checkstack widget | Title |
| --- | --- | --- |
| `checkstack-problems` | `problems.openHome` | Problems in my systems |
| `checkstack-my-systems` | `catalog.mySystems` | My systems |
| `checkstack-maintenance` | `maintenance.upcomingHome` | Upcoming maintenance |
| `checkstack-slo-budget` | `slo.budgetHome` | SLO budget |
| `checkstack-recent-runs` | `healthcheck.recentRuns` | Recent health check runs |
| `checkstack-dashboards` | `dashboards.saved` | Your dashboards |

Each widget names its exact Checkstack widget id and keeps a short name only as a fallback for a renamed widget. The ids are exported as `CHECKSTACK_WIDGET_IDS` from `@checkstack/backstage-plugin-common`.

A home widget is not entity-scoped, but the frozen `resolveWidgetData` contract requires an entity ref, so the host passes the viewer's own Backstage user entity ref. Checkstack maps it to the systems that user may read, so a home widget can only ever show the viewer's own systems.

## Place the widgets by default

Give the home page a default layout:

```yaml
# app-config.yaml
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

## Requirements

The widgets rely on the home page's New Frontend System support (`@backstage/plugin-home` 0.9 with `@backstage/plugin-home-react/alpha`'s `HomePageWidgetBlueprint`, Backstage 1.57 and later). On a Backstage without it the widgets are never collected and the rest of the plugin still works. The six widgets work on Checkstack 1.0.0-rc.11 and later.

## Overview widgets

The seven sections of the [overview page](/checkstack/developer-guide/integrations/backstage-plugin/overview-page/) are also home page widgets (`checkstack-overview-<name>`). They cover every system the viewer may read, not only the ones their teams own, and need Checkstack 1.0.0-rc.12 or later. See [Home page](/checkstack/developer-guide/integrations/backstage-plugin/overview-page/#home-page) on that page for the layout.
