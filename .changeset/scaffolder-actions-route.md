---
"@checkstack/backstage-plugin-backend": minor
"@checkstack/backstage-plugin-common": minor
---

Add `checkstack.allowScaffolderActions` and the route the scaffolder actions use.

With the option on (off by default) the connection also requests exactly three Checkstack access rules (`catalog.system.manage`, `catalog.environment.manage`, `healthcheck.healthcheck.manage`, never the broad `checkstack:write` bundle) and the backend serves `POST /api/checkstack/actions/call`. The route takes the person from a Backstage on-behalf-of token, makes one allow-listed Checkstack call with that person's own stored token and returns Checkstack's own error message. It refuses a request with no signed-in person, a person who has not connected, and a write on a read-only connection, each with a message that says what to do; there is no service identity. `GET /connection` reports `canScaffold` when the option is on. New common exports: `ACTION_PROCEDURES`, `ACTION_WRITE_PROCEDURES`, `ACTIONS_CALL_PATH`, `BACKSTAGE_OAUTH_SCAFFOLDER_SCOPES`, `scopesAllowScaffolderActions` and the call schemas.
