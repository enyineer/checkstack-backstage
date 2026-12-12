# @checkstack/backstage-plugin-backend

The Checkstack backend plugin for Backstage (new backend system only).

## Install

```bash
yarn --cwd packages/backend add @checkstack/backstage-plugin-backend
```

That is the whole setup. Feature discovery finds the plugin.

```yaml
checkstack:
  baseUrl: https://checkstack.example.com
  # Encrypts the per-user Checkstack tokens at rest (AES-256-GCM). Required.
  tokenEncryptionSecret: ${CHECKSTACK_TOKEN_SECRET}
  # Optional: the pre-registered static client, used when DCR is off.
  # clientId: checkstack-backstage
  # clientSecret: ${CHECKSTACK_CLIENT_SECRET}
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
| `POST` | `/api/checkstack/embed/listWidgets` |
| `POST` | `/api/checkstack/embed/resolveWidgetData` |
| `POST` | `/api/checkstack/embed/resolveEntityLinks` |

## Tests

`token-store.test.ts` runs two stores against one database file and proves the
shared-state guarantees; `router.test.ts` drives the whole flow over a real HTTP
server with a fake Checkstack.
