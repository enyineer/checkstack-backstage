---
"@checkstack/backstage-plugin": minor
"@checkstack/backstage-plugin-common": minor
---

Make the entity page composable: four Checkstack section cards, and a tab that composes them.

The Checkstack tab (`entity-content:checkstack/checkstack`) now composes four `entity-card` extensions that attach to its `cards` input: health (`entity-card:checkstack/health`), problems (`.../problems`), incidents and maintenance (`.../incidents`) and SLO budget (`.../slo`). Each section has its own shape (a check strip and list, a count with alert rows, a two-lane timeline, a budget meter), its own connect, not-linked, error and empty states, a deep link into Checkstack and a default filter that keeps it off entities with no Checkstack annotation. From `app-config.yaml` you can disable the tab, move a card to the overview with `attachTo`, reorder cards with `order`, set an `environment`, replace the filter, or attach your own extension to the tab. The four cards, `EntityCheckstackTab` (now taking children), `useCheckstackSection` and `checkstackCardOrderDataRef` are exported for apps that compose pages in code. The common package exports the payload schemas of the widgets the cards read (`SECTION_WIDGET_IDS`, `problemsDataSchema` and friends), which the contract suite checks against a real Checkstack.

The tab no longer renders every widget Checkstack serves for the entity generically; it renders the four sections. A section whose payload has an unknown shape falls back to the widget's own layout.

Fixes: the published build dropped the tone stylesheet, so status dots, badges and meters rendered grey in an installed app (the visual gallery imported the source and hid it); and a widget's path-style `openUrl` (`/systems/<id>`) was used as a link on the Backstage origin, so "Open in Checkstack" opened a Backstage page.
