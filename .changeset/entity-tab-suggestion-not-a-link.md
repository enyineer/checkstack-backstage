---
"@checkstack/backstage-plugin": patch
---

Stop the Checkstack entity tab from saying a component is "Linked to" a system when Checkstack only suggests one. A suggestion is never applied, so the tab now states that the component is not linked and names the suggested system (accept it in the link review), and "Open in Checkstack" appears only for a real link.
