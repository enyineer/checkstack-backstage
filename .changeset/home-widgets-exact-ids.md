---
"@checkstack/backstage-plugin": minor
"@checkstack/backstage-plugin-common": minor
---

Add the Recent health check runs and Your dashboards home widgets, and bind every home widget to its exact Checkstack widget id.

Checkstack serves six home widgets (`problems.openHome`, `catalog.mySystems`, `maintenance.upcomingHome`, `slo.budgetHome`, `healthcheck.recentRuns`, `dashboards.saved`); the plugin registered four and found them by a substring match. Each widget now names its exact id and keeps the short name only as a fallback for a renamed widget. The ids are exported as `CHECKSTACK_WIDGET_IDS` from the common package, which the contract suite asserts Checkstack still serves. The home page lists widgets in its Add widget dialog; the README shows a `defaultConfig` layout that adds them by default.
