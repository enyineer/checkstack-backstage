# checkstack-backstage

The [Checkstack](https://github.com/enyineer/checkstack) plugin for Backstage. It shows Checkstack health, problems,
incidents, maintenance and SLOs inside Backstage, AS the signed-in viewer: the
viewer's Checkstack account decides what they see, and a viewer without access
sees nothing rather than an empty widget.

Four packages, all built against the frozen Checkstack interface
(`docs/src/content/docs/developer-guide/integrations/backstage-interface.md` in
the Checkstack monorepo):

| Package | Role |
| --- | --- |
| `@checkstack/backstage-plugin-common` | Types and zod schemas shared by the frontend and the backend, the vendored widget layout JSON Schema (pinned by sha256) and the annotations, entity-ref helpers and OAuth registration constants. |
| `@checkstack/backstage-plugin` | Frontend (New Frontend System): the entity tab, the status card, four home page widgets, the setup checker page, the Connect Checkstack flow, the link review view and the personal connection. BUI (`@backstage/ui`) only. |
| `@checkstack/backstage-plugin-backend` | Backend (new backend system): DCR confidential-client registration with a static fallback, a per-user encrypted token store in Backstage's shared database, an as-the-viewer embed proxy and the setup-check endpoint. |
| `@checkstack/backstage-plugin-catalog-backend-module` | Catalog module: reads the `checkstack.dev/system-id` and `checkstack.dev/import` annotations, no external calls. |

## Setup

Add the plugin and the backend plugin, and set one config key. Feature discovery
picks both up automatically.

```bash
yarn workspace app add @checkstack/backstage-plugin
yarn workspace backend add @checkstack/backstage-plugin-backend
yarn workspace backend add @checkstack/backstage-plugin-catalog-backend-module
```

```yaml
# app-config.yaml
checkstack:
  baseUrl: https://checkstack.example.com
  # Optional. Encrypts the per-user Checkstack tokens at rest (AES-256-GCM).
  # When unset, the plugin derives a plugin-scoped key from the backend's own
  # signing secret (backend.auth.keys[0].secret), so setup stays baseUrl-only.
  # tokenEncryptionSecret: ${CHECKSTACK_TOKEN_SECRET}
  # Optional: the pre-registered static client, used when DCR is off.
  # clientId: checkstack-backstage
  # clientSecret: ${CHECKSTACK_CLIENT_SECRET}
```

The setup checker page (`/checkstack/setup`) reports anything missing, including
whether Dynamic Client Registration or the static client is in use.

**Decision on `checkstack.tokenEncryptionSecret`:** the plugin needs no extra
secret. With `checkstack.tokenEncryptionSecret` unset it derives a
plugin-scoped AES-256-GCM key from the backend's own signing secret
(`backend.auth.keys[0].secret`), so setup stays `checkstack.baseUrl`-only. Set
the key explicitly only to use a dedicated secret, for example when the backend
signing key rotates independently. The setup checker states which of the two is
active.

This repo is a preview: the packages are not published to npm, so `yarn add`
resolves them through a workspace or a `file:`/`link:` reference until the owner
publishes them.

## Development

```bash
yarn install
yarn tsc       # typecheck every package
yarn lint      # eslint (includes the no-MUI rule)
yarn test      # jest, 136 tests
```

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

## Known preview limitations

- The link review view wires Link / Reject / Restore to the Checkstack linking
  procedures AS the viewer. A viewer without manage rights on the named system
  gets a denied action, never a widened one.

## Related

- [Checkstack](https://github.com/enyineer/checkstack): the monitoring platform
  this plugin talks to. Its docs describe the Backstage side (linking, catalog
  import, team sync and identity mapping) under Integrations.

## License

[Elastic License 2.0](LICENSE.md), the same as Checkstack.
