---
title: "Installation"
description: "Install the Checkstack plugin packages, register them in Backstage and connect the backend to your Checkstack instance."
sidebar:
  order: 1
---

Install the three packages that carry code (the shared types come as a dependency), register them in your Backstage app and set `checkstack.baseUrl`. Optional packages and options are listed at the end.

## Install the packages

The plugin needs Checkstack 1.0 or later (release candidates from 1.0.0-rc.27 on count).

```bash
yarn --cwd packages/app add @checkstack/backstage-plugin
yarn --cwd packages/backend add @checkstack/backstage-plugin-backend @checkstack/backstage-plugin-catalog-backend-module
```

Register the backend packages:

```ts
// packages/backend/src/index.ts
backend.add(import('@checkstack/backstage-plugin-backend'));
backend.add(import('@checkstack/backstage-plugin-catalog-backend-module'));
```

The frontend plugin is discovered when `app.packages` is `all`. Otherwise pass it to `createApp({ features: [...] })`:

```tsx
// packages/app/src/App.tsx
import checkstackPlugin from '@checkstack/backstage-plugin';

const app = createApp({ features: [checkstackPlugin] });
```

## Configure the connection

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

All keys are listed in the [configuration reference](/checkstack/developer-guide/integrations/backstage-plugin/configuration/).

### The token encryption secret

A default Backstage app configures no `backend.auth.keys`, so the plugin refuses to start without a secret rather than store refresh tokens under a guessable key. Set `checkstack.tokenEncryptionSecret` explicitly (a long random string). If your backend already has `backend.auth.keys[0].secret`, the plugin derives a plugin-scoped key from it and the option can stay unset. The setup checker states which of the two is active.

## Prepare Checkstack

Checkstack needs its MCP OAuth server and **Allow dynamic client registration** turned on once (Settings > Organization > AI tools). The backend then registers itself on first start and reuses the client.

If you would rather not allow dynamic registration, register a client by hand on the Checkstack side and set `checkstack.clientId` and `checkstack.clientSecret` together (or neither). The scopes the connection asks for, the annotations and the rest of the Checkstack-side setup are in [Integrations > Backstage](/checkstack/developer-guide/integrations/backstage/).

## Check the setup

Open `/checkstack/setup` in Backstage. The setup checker reports anything missing, including whether Dynamic Client Registration or the static client is in use and which token encryption key is active. Each viewer then opens `/checkstack` once and chooses **Connect Checkstack** (one pop-up, one click with an existing Checkstack session).

## Optional packages and options

| You want | Add |
| --- | --- |
| The `checkstack:*` template actions | `@checkstack/backstage-plugin-scaffolder-backend-module` and `checkstack.allowScaffolderActions: true`. See [Scaffolder actions](/checkstack/developer-guide/integrations/backstage-plugin/scaffolder-actions/). |
| Link, Reject and Restore in the link review | `checkstack.allowLinkManagement: true`. See [Link review](/checkstack/developer-guide/integrations/backstage-plugin/link-review/). |
| The six "my systems" widgets on the home page | A `defaultConfig` layout. See [Home page widgets](/checkstack/developer-guide/integrations/backstage-plugin/home-widgets/). |

Annotate your catalog entities with `checkstack.dev/system-id` (or `checkstack.dev/import: "true"`) so the entity tab has something to show. The annotations are described on the [catalog module](/checkstack/developer-guide/integrations/backstage-plugin/catalog-module/) page.
