import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';

import { readCheckstackConfig } from './config';
import { deriveKey } from './crypto';
import { redirectUriFor } from './dcr';
import { ActionsProxy } from './actions-proxy';
import { EmbedProxy } from './embed-proxy';
import { LinkReviewProxy } from './link-review-proxy';
import { BACKSTAGE_OAUTH_REDIRECT_PATH } from '@checkstack/backstage-plugin-common';
import { createRouter } from './router';
import { requiredScopes, resolveRegistration } from './registration';
import { migrate } from './schema';
import { CheckstackTokenStore } from './token-store';

/**
 * The Checkstack backend plugin for the Backstage new backend system.
 *
 * Install it with `yarn add`; it is discovered automatically. It owns the DCR
 * registration, the per-user encrypted token store in Backstage's shared
 * database, the as-the-viewer embed proxy and the setup-check endpoint.
 */
export const checkstackPlugin = createBackendPlugin({
  pluginId: 'checkstack',
  register(env) {
    env.registerInit({
      deps: {
        config: coreServices.rootConfig,
        logger: coreServices.logger,
        database: coreServices.database,
        httpRouter: coreServices.httpRouter,
        httpAuth: coreServices.httpAuth,
      },
      async init({ config, logger, database, httpRouter, httpAuth }) {
        const checkstackConfig = readCheckstackConfig({ config });
        const knex = await database.getClient();
        await migrate({ knex });

        const tokenStore = new CheckstackTokenStore({
          knex,
          // Scope the key to this plugin, so a key derived from the backend's
          // signing secret is not the same bytes as any other plugin's.
          key: deriveKey({
            secret: `checkstack-backstage:${checkstackConfig.tokenEncryptionSecret}`,
          }),
        });
        const embedProxy = new EmbedProxy({
          fetchImpl: fetch,
          baseUrl: checkstackConfig.baseUrl,
        });
        const linkReviewProxy = new LinkReviewProxy({
          fetchImpl: fetch,
          baseUrl: checkstackConfig.baseUrl,
        });
        const actionsProxy = new ActionsProxy({
          fetchImpl: fetch,
          baseUrl: checkstackConfig.baseUrl,
        });
        const redirectUri = redirectUriFor({
          backendBaseUrl: checkstackConfig.backendBaseUrl,
          redirectPath: BACKSTAGE_OAUTH_REDIRECT_PATH,
        });

        // Reuse the stored client across restarts (see resolveRegistration); a
        // DCR failure at boot is logged, not fatal.
        const client = await resolveRegistration({
          config: checkstackConfig,
          tokenStore,
          fetchImpl: fetch,
          redirectUri,
          logger,
        });

        httpRouter.use(
          createRouter({
            config: checkstackConfig,
            tokenStore,
            embedProxy,
            linkReviewProxy,
            actionsProxy,
            fetchImpl: fetch,
            logger,
            httpAuth,
          }),
        );
        httpRouter.addAuthPolicy({
          path: '/oauth/callback',
          allow: 'unauthenticated',
        });
        logger.info(
          `Checkstack backend plugin ready for ${checkstackConfig.baseUrl} (${
            client?.method ?? 'registration pending'
          })`,
        );
        if (client?.method === 'static') {
          logger.info(
            `The static Checkstack client must be allowed these scopes: ${requiredScopes({ config: checkstackConfig }).join(' ')}`,
          );
        }
      },
    });
  },
});

export default checkstackPlugin;
