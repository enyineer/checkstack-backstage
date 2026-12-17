# @checkstack/backstage-plugin

The Checkstack frontend plugin for Backstage (New Frontend System only).

## Install

```bash
yarn --cwd packages/app add @checkstack/backstage-plugin
```

Feature discovery finds the plugin when `app.packages` is `all` (otherwise add it
to `createApp({ features })`). The config is shared with the backend plugin,
which also needs `checkstack.tokenEncryptionSecret` (see its README):

```yaml
checkstack:
  baseUrl: https://checkstack.example.com
```

## What you get

| Surface | Where |
| --- | --- |
| Checkstack tab | A catalog entity page (component, system, resource). It composes the four section cards below |
| Section cards: health, problems, incidents and maintenance, SLO budget | Inside the tab by default; each is an `entity-card` extension you can move to the overview, reorder or disable from `app-config.yaml`, and each is exported as a React component |
| Checkstack status card | A catalog entity page, next to the tab |
| Six home page widgets | The Backstage home page (add them with **Add widget** or a `defaultConfig` layout) |
| Setup checker | `/checkstack/setup` |
| Link review | `/checkstack/links` |
| Personal connection | `/checkstack` |

Every read goes through `@checkstack/backstage-plugin-backend`, which holds the
viewer's Checkstack token server-side, so a viewer only ever sees what their own
Checkstack account can read. Before a viewer connects, every surface shows one
"Connect Checkstack" button (one pop-up, one click with an existing Checkstack
session); a viewer without access to a linked system sees the denied state, which
renders nothing at all.

## Compose the entity page

The tab and each section are separate extensions
(`entity-content:checkstack/checkstack`, `entity-card:checkstack/health`,
`.../problems`, `.../incidents`, `.../slo`). Disable the tab, place cards on the
overview with `attachTo`, reorder them with `order`, or use the components in code
(`EntityCheckstackTab`, `EntityHealthCard`, `EntityProblemsCard`,
`EntityIncidentsCard`, `EntitySloCard`, `useCheckstackSection`). The recipes are
in the repository README, section
[Entity page](https://github.com/enyineer/checkstack-backstage#entity-page).

## The renderer

The widget vocabulary is data, and the renderer maps it onto BUI:

- elements that BUI ships (`Badge`, `Link`, `Text`, `Card`, `Skeleton`, `Alert`)
  use BUI directly;
- the primitives BUI lacks (chart, sparkline, time series, bar, heat strip,
  gauge/progress, status dot, divider, key-value) are built from BUI primitives
  and BUI token families in `src/renderer/primitives.tsx`;
- the semantic tone/accent bridge (`src/renderer/tokens.module.css`) maps each token
  onto `--bui-*` variables, so light and dark both work without shipping a
  colour.

`@material-ui/*` and `@mui/*` are forbidden: an ESLint `no-restricted-imports`
rule fails the lint, and `src/guards/no-mui.test.ts` scans every package's source
and manifest.

## Config

Only `checkstack.baseUrl`. Everything else (the OAuth registration, the token
encryption secret) belongs to the backend plugin.
