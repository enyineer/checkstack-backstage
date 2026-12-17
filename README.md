# checkstack-backstage

The [Checkstack](https://github.com/enyineer/checkstack) plugin for Backstage. It shows Checkstack health, problems,
incidents, maintenance and SLOs inside Backstage, AS the signed-in viewer: the
viewer's Checkstack account decides what they see, and a viewer without access
sees nothing rather than an empty widget.

Four packages, all built against the Checkstack interface
(`docs/src/content/docs/developer-guide/integrations/backstage-interface.md` in
the Checkstack monorepo):

| Package | Role |
| --- | --- |
| `@checkstack/backstage-plugin-common` | Types and zod schemas shared by the frontend and the backend, the vendored widget layout JSON Schema (pinned by sha256) and the annotations, entity-ref helpers and OAuth registration constants. |
| `@checkstack/backstage-plugin` | Frontend (New Frontend System): the entity tab, the status card, four home page widgets, the setup checker page, the Connect Checkstack flow, the link review view and the personal connection. BUI (`@backstage/ui`) only. |
| `@checkstack/backstage-plugin-backend` | Backend (new backend system): DCR confidential-client registration with a static fallback, a per-user encrypted token store in Backstage's shared database, an as-the-viewer embed proxy and the setup-check endpoint. |
| `@checkstack/backstage-plugin-catalog-backend-module` | Catalog module: reads the `checkstack.dev/system-id` and `checkstack.dev/import` annotations, no external calls. |

## Compatibility

| Component | Supported |
| --- | --- |
| Checkstack | 1.0.0-rc.11 and later. The newest release candidate is tested every day (see [Contract tests](#contract-tests)). |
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
