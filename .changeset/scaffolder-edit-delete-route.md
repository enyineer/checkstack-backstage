---
"@checkstack/backstage-plugin-backend": minor
---

The scaffolder actions route (`POST /api/checkstack/actions/call`) accepts the procedures of the new edit and delete actions (update and delete a system, remove a group membership or link, update, delete, assign and detach a health check, and the reads their dry runs use). Writes still need the connection's scaffolder rules and run with the runner's own stored token; no new access rule is requested, so connections made for the create actions need no reconnect. Group, environment and other health-check writes stay outside the allow-list.
