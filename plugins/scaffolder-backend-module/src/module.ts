import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { scaffolderActionsExtensionPoint } from '@backstage/plugin-scaffolder-node';

import { createHealthcheckCreateAction } from './actions/healthcheck-create';
import { createHealthcheckDeleteAction } from './actions/healthcheck-delete';
import { createHealthcheckDetachAction } from './actions/healthcheck-detach';
import { createHealthcheckUpdateAction } from './actions/healthcheck-update';
import { createSystemCreateAction } from './actions/system-create';
import { createSystemDeleteAction } from './actions/system-delete';
import { createSystemLinkEntityAction } from './actions/system-link-entity';
import { createSystemLookupAction } from './actions/system-lookup';
import { createSystemUnlinkEntityAction } from './actions/system-unlink-entity';
import { createSystemUpdateAction } from './actions/system-update';
import { CheckstackActionsClient } from './client';

/**
 * Every `checkstack:*` action the module registers, built from its dependencies.
 *
 * @public
 */
export function createCheckstackActions({
  caller,
  baseUrl,
}: {
  caller: CheckstackActionsClient;
  baseUrl: string;
}) {
  const deps = { caller, baseUrl };
  return [
    createSystemLookupAction(deps),
    createSystemCreateAction(deps),
    createHealthcheckCreateAction(deps),
    createSystemLinkEntityAction(deps),
    createSystemUpdateAction(deps),
    createSystemDeleteAction(deps),
    createHealthcheckUpdateAction(deps),
    createHealthcheckDeleteAction(deps),
    createHealthcheckDetachAction(deps),
    createSystemUnlinkEntityAction(deps),
  ];
}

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
        const baseUrl = (
          config.getOptionalString('checkstack.baseUrl') ?? ''
        ).replace(/\/$/, '');
        const caller = new CheckstackActionsClient({ auth, discovery });
        scaffolder.addActions(...createCheckstackActions({ caller, baseUrl }));
      },
    });
  },
});

export default scaffolderModuleCheckstack;
