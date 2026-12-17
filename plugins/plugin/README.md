# @checkstack/backstage-plugin

The Checkstack frontend plugin for Backstage (New Frontend System only). It adds a Checkstack tab and section cards to catalog entities, an instance overview page, home page widgets, a setup checker and the link review, all read as the signed-in viewer.

## Install

```bash
yarn --cwd packages/app add @checkstack/backstage-plugin
```

Feature discovery finds the plugin when `app.packages` is `all`; otherwise add it to `createApp({ features })`. The plugin needs [`@checkstack/backstage-plugin-backend`](https://www.npmjs.com/package/@checkstack/backstage-plugin-backend) and shares its config:

```yaml
# app-config.yaml
checkstack:
  baseUrl: https://checkstack.example.com
```

## Documentation

- [Entity page](https://enyineer.github.io/checkstack/developer-guide/integrations/backstage-plugin/entity-page/): the tab and its cards, and how to compose them
- [Overview page](https://enyineer.github.io/checkstack/developer-guide/integrations/backstage-plugin/overview-page/): the whole instance a viewer may see
- [Home page widgets](https://enyineer.github.io/checkstack/developer-guide/integrations/backstage-plugin/home-widgets/)
- [Installation](https://enyineer.github.io/checkstack/developer-guide/integrations/backstage-plugin/installation/)
