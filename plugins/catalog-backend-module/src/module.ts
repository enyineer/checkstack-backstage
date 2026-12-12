import { coreServices, createBackendModule } from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';

import { CheckstackAnnotationProcessor } from './processor';

/**
 * The Checkstack catalog backend module.
 *
 * Install it with `yarn add`; it is discovered automatically and registers the
 * annotation processor with the catalog. It makes no external calls.
 */
export const catalogModuleCheckstack = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'checkstack-annotations',
  register(env) {
    env.registerInit({
      deps: {
        catalog: catalogProcessingExtensionPoint,
        logger: coreServices.logger,
      },
      async init({ catalog, logger }) {
        catalog.addProcessor(new CheckstackAnnotationProcessor());
        logger.info('Registered the Checkstack catalog annotation processor');
      },
    });
  },
});

export default catalogModuleCheckstack;
