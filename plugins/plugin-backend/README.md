# @checkstack/backstage-plugin-backend

The Checkstack backend plugin for Backstage (new backend system only).

## Install

```bash
yarn --cwd packages/backend add @checkstack/backstage-plugin-backend
```

Register it in `packages/backend/src/index.ts` with
`backend.add(import('@checkstack/backstage-plugin-backend'))`.

```yaml
checkstack:
  baseUrl: https://checkstack.example.com
  # Encrypts the per-user Checkstack tokens at rest (AES-256-GCM). Required
  # unless backend.auth.keys[0].secret is set (a scoped key is derived from it).
  tokenEncryptionSecret: ${CHECKSTACK_TOKEN_SECRET}
  # Optional: the pre-registered static client, used when DCR is off.
  # clientId: checkstack-backstage
  # clientSecret: ${CHECKSTACK_CLIENT_SECRET}
  # Optional: request the one `catalog.system.manage` rule so people who manage
  # a system can Link / Reject / Restore links. Off by default (read-only).
  # allowLinkManagement: true
  # Optional: let the scaffolder module's checkstack:* actions call Checkstack AS
  # the person who started the template. Off by default. Adds the rules
  # catalog.system.manage, catalog.environment.manage and
  # healthcheck.healthcheck.manage to the connection (people reconnect once).
  # allowScaffolderActions: true
```

## What it does

- **Registers itself once** with Checkstack via Dynamic Client Registration as a
  confidential client (`client_secret_basic`), stores the credentials encrypted
  in Backstage's shared database, and falls back to the pre-registered static
  client when DCR is off. The setup checker names the active method.
- **Holds per-user tokens server-side.** The refresh token is encrypted with
  AES-256-GCM using `checkstack.tokenEncryptionSecret` and keyed by
  `(userEntityRef, baseUrl, clientId)` in `coreServices.database`. The OAuth
  `state` is a single-use row, and a per-user refresh lease makes refresh
  single-flight, so N backend instances behave as one store. Tokens are never
  sent to the frontend.
- **Proxies the embed read procedures AS the viewer.** `listWidgets`,
  `resolveWidgetData` and `resolveEntityLinks` are called with the viewer's own
  access token, so a viewer can only read what their Checkstack account can read.
  A denied read is a 403, which the frontend renders as nothing.
- **Proxies the linking procedures AS the viewer** (`/links/*`): list, accept,
  reject, restore and read one entry. A read-only connection is denied the writes
  by Checkstack; `canManage` in `/connection` tells the frontend to hide them.
- **Serves the scaffolder actions' route** (`POST /actions/call`, only with
  `allowScaffolderActions`): one allow-listed Checkstack procedure per call, made
  with the stored token of the person an on-behalf-of token names. It accepts only
  the procedures in `ACTION_PROCEDURES` (the create, edit and delete actions'
  reads and writes; the writes pass the same three scaffolder access rules),
  refuses a request with no signed-in
  person and never uses a service identity. See
  [Scaffolder actions](https://github.com/enyineer/checkstack-backstage#scaffolder-actions).
- **Serves the setup check** at `GET /api/checkstack/setup-check`.
- **Disconnects both ways**: revokes the refresh token at Checkstack and forgets
  it locally.

## Routes

| Method | Path |
| --- | --- |
| `GET` | `/api/checkstack/connection` |
| `POST` | `/api/checkstack/connect/start` |
| `GET` | `/api/checkstack/oauth/callback` |
| `POST` | `/api/checkstack/disconnect` |
| `GET` | `/api/checkstack/setup-check` |
| `POST` | `/api/checkstack/actions/call` (scaffolder actions only) |
| `POST` | `/api/checkstack/embed/listWidgets` |
| `POST` | `/api/checkstack/embed/resolveWidgetData` |
| `POST` | `/api/checkstack/embed/resolveEntityLinks` |
| `GET` | `/api/checkstack/links/review` |
| `POST` | `/api/checkstack/links/accept`, `/links/reject`, `/links/restore`, `/links/entry` |

## Tests

`src/live/` holds the contract suite that runs this code against a real
Checkstack (`yarn test:live:docker` at the repository root); it is skipped by
`yarn test`.

`token-store.test.ts` runs two stores against one database file and proves the
shared-state guarantees; `router.test.ts` drives the whole flow over a real HTTP
server with a fake Checkstack.
