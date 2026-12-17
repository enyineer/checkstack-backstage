---
"@checkstack/backstage-plugin-scaffolder-backend-module": minor
---

First release: Checkstack actions for the Backstage scaffolder.

`checkstack:system:lookup`, `checkstack:system:create`, `checkstack:healthcheck:create` and `checkstack:system:link-entity`, as a new-backend-system module for the scaffolder. Each validates its input, lists examples on `/create/actions`, supports dry runs, is idempotent and runs as the person who started the template, through the Checkstack backend plugin with that person's own Checkstack connection (set `checkstack.allowScaffolderActions: true`). The module ships no templates.
