import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';

import { readCheckstackConfig } from './config';
import { deriveKey } from './crypto';
import { redirectUriFor, registerClient } from './dcr';
import { EmbedProxy } from './embed-proxy';
import { LinkReviewProxy } from './link-review-proxy';
import { BACKSTAGE_OAUTH_REDIRECT_PATH } from '@checkstack/backstage-plugin-common';
import { createRouter } from './router';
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
        const redirectUri = redirectUriFor({
          backendBaseUrl: checkstackConfig.backendBaseUrl,
          redirectPath: BACKSTAGE_OAUTH_REDIRECT_PATH,
        });

        // Register the client ONCE: reuse a stored client, otherwise save the
        // static fallback, otherwise try Dynamic Client Registration. A DCR
        // failure at boot is logged, not fatal; the setup checker reports it and
        // the connect flow retries.
        let registration:
          | { method: 'dynamic_client_registration' | 'static'; clientId: string }
          | undefined;
        const existing = await tokenStore.getClient({
          baseUrl: checkstackConfig.baseUrl,
        });
        if (existing) {
          registration = { method: existing.method, clientId: existing.clientId };
        } else if (checkstackConfig.clientId && checkstackConfig.clientSecret) {
          await tokenStore.saveClient({
            baseUrl: checkstackConfig.baseUrl,
            client: {
              clientId: checkstackConfig.clientId,
              clientSecret: checkstackConfig.clientSecret,
              method: 'static',
            },
          });
          registration = {
            method: 'static',
            clientId: checkstackConfig.clientId,
          };
        } else {
          try {
            const result = await registerClient({
              fetchImpl: fetch,
              baseUrl: checkstackConfig.baseUrl,
              redirectUri,
            });
            await tokenStore.saveClient({
              baseUrl: checkstackConfig.baseUrl,
              client: result.client,
            });
            registration = {
              method: result.client.method,
              clientId: result.client.clientId,
            };
          } catch (error) {
            logger.warn(
              `Checkstack Dynamic Client Registration failed at startup: ${String(error)}`,
            );
          }
        }

        httpRouter.use(
          createRouter({
            config: checkstackConfig,
            tokenStore,
            embedProxy,
            linkReviewProxy,
            fetchImpl: fetch,
            logger,
            httpAuth,
            registration,
          }),
        );
        httpRouter.addAuthPolicy({
          path: '/oauth/callback',
          allow: 'unauthenticated',
        });
        logger.info(
          `Checkstack backend plugin ready for ${checkstackConfig.baseUrl} (${
            registration?.method ?? 'registration pending'
          })`,
        );
      },
    });
  },
});

export default checkstackPlugin;
