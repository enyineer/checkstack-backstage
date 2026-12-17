import { coreServices, createBackendModule } from '@backstage/backend-plugin-api';
import { scaffolderActionsExtensionPoint } from '@backstage/plugin-scaffolder-node';

import { createHealthcheckCreateAction } from './actions/healthcheck-create';
import { createSystemCreateAction } from './actions/system-create';
import { createSystemLinkEntityAction } from './actions/system-link-entity';
import { createSystemLookupAction } from './actions/system-lookup';
import { CheckstackActionsClient } from './client';

/**
 * The Checkstack scaffolder backend module.
 *
 * Install it next to `@checkstack/backstage-plugin-backend` and the
 * `checkstack:*` actions appear in the scaffolder (and on `/create/actions`).
 * Every call runs as the person who started the template, through the Checkstack
 * backend plugin; set `checkstack.allowScaffolderActions: true` to enable it.
 */
export const scaffolderModuleCheckstack = createBackendModule({
  pluginId: 'scaffolder',
  moduleId: 'checkstack',
  register(env) {
    env.registerInit({
      deps: {
        scaffolder: scaffolderActionsExtensionPoint,
        auth: coreServices.auth,
        discovery: coreServices.discovery,
        config: coreServices.rootConfig,
      },
      async init({ scaffolder, auth, discovery, config }) {
        const baseUrl = (config.getOptionalString('checkstack.baseUrl') ?? '').replace(/\/$/, '');
        const caller = new CheckstackActionsClient({ auth, discovery });
        const deps = { caller, baseUrl };
        scaffolder.addActions(
          createSystemLookupAction(deps),
          createSystemCreateAction(deps),
          createHealthcheckCreateAction(deps),
          createSystemLinkEntityAction(deps),
        );
      },
    });
  },
});

export default scaffolderModuleCheckstack;
