# checkstack-backstage

The [Checkstack](https://github.com/enyineer/checkstack) plugin for Backstage. It shows Checkstack health, problems,
incidents, maintenance and SLOs inside Backstage, AS the signed-in viewer: the
viewer's Checkstack account decides what they see, and a viewer without access
sees nothing rather than an empty widget.

## Install

The plugin needs Checkstack 1.0 or later (release candidates from 1.0.0-rc.25 on count).

```bash
yarn --cwd packages/app add @checkstack/backstage-plugin
yarn --cwd packages/backend add @checkstack/backstage-plugin-backend @checkstack/backstage-plugin-catalog-backend-module
```

```ts
// packages/backend/src/index.ts
backend.add(import('@checkstack/backstage-plugin-backend'));
backend.add(import('@checkstack/backstage-plugin-catalog-backend-module'));
```

```yaml
# app-config.yaml
checkstack:
  baseUrl: https://checkstack.example.com
  tokenEncryptionSecret: ${CHECKSTACK_TOKEN_SECRET}
```

## Documentation

The user documentation lives on the Checkstack docs site, built from the
[`docs/`](docs) folder of this repository:

- [Backstage plugin](https://enyineer.github.io/checkstack/developer-guide/integrations/backstage-plugin/): the packages and compatibility
- [Installation](https://enyineer.github.io/checkstack/developer-guide/integrations/backstage-plugin/installation/)
- [Entity page](https://enyineer.github.io/checkstack/developer-guide/integrations/backstage-plugin/entity-page/)
- [Overview page](https://enyineer.github.io/checkstack/developer-guide/integrations/backstage-plugin/overview-page/)
- [Home page widgets](https://enyineer.github.io/checkstack/developer-guide/integrations/backstage-plugin/home-widgets/)
- [Scaffolder actions](https://enyineer.github.io/checkstack/developer-guide/integrations/backstage-plugin/scaffolder-actions/)
- [Configuration reference](https://enyineer.github.io/checkstack/developer-guide/integrations/backstage-plugin/configuration/)

The Checkstack side of the integration (annotations, catalog import, team sync,
identity mapping, troubleshooting) is in
[Integrations > Backstage](https://enyineer.github.io/checkstack/developer-guide/integrations/backstage/).

## Documentation changes

The pages in `docs/` are Starlight content that the Checkstack site downloads
at a pinned commit. Write them to the rules `yarn docs:check` enforces
(frontmatter with `title` and `description`, no H1, no dashes, fenced code with
a language, absolute `/checkstack/...` links) and run it before opening a pull
request.

## Development

```bash
yarn install
yarn tsc       # typecheck every package
yarn lint      # eslint (includes the no-MUI rule)
yarn test      # jest
yarn test:scripts  # repository script tests
yarn docs:check    # validate docs/ for the Checkstack docs site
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
CHECKSTACK_IMAGE_TAG=1.0.0-rc.25 yarn test:live:docker  # a specific image tag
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

## Related

- [Checkstack](https://github.com/enyineer/checkstack): the monitoring platform
  this plugin talks to. Its docs describe the Backstage side (linking, catalog
  import, team sync and identity mapping) under Integrations.

## License

[Elastic License 2.0](LICENSE.md), the same as Checkstack.
