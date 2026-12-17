---
"@checkstack/backstage-plugin-common": patch
---

Match Checkstack's `sourceUrl` bound on a link claim (at most 2000 characters, as the linking contract declares), found by the new contract suite that compares every schema the plugin parses with the JSON Schema a live Checkstack publishes.
