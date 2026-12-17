import type { LoggerService } from '@backstage/backend-plugin-api';

import type { CheckstackConfig } from './config';
import { registerClient } from './dcr';
import type { CheckstackTokenStore } from './token-store';

/**
 * Resolve the Backstage OAuth client ONCE at startup.
 *
 * The plugin must register at most ONCE and then REUSE the stored client across
 * restarts: Checkstack's Dynamic Client Registration is rate-limited per IP, so
 * re-registering on every boot exhausts the limit. The order is:
 *
 *  1. a client already stored in Backstage's shared database (reuse, no call);
 *  2. the configured static client (`checkstack.clientId` / `clientSecret`);
 *  3. Dynamic Client Registration, stored for the next boot.
 *
 * A DCR failure at boot is logged, not fatal: the setup checker reports it and
 * the connect flow retries.
 */
export interface RegistrationSummary {
  method: 'dynamic_client_registration' | 'static';
  clientId: string;
}

export async function resolveRegistration({
  config,
  tokenStore,
  fetchImpl,
  redirectUri,
  logger,
}: {
  config: CheckstackConfig;
  tokenStore: CheckstackTokenStore;
  fetchImpl: typeof fetch;
  redirectUri: string;
  logger: LoggerService;
}): Promise<RegistrationSummary | undefined> {
  const existing = await tokenStore.getClient({ baseUrl: config.baseUrl });
  if (existing) {
    return { method: existing.method, clientId: existing.clientId };
  }

  if (config.clientId && config.clientSecret) {
    await tokenStore.saveClient({
      baseUrl: config.baseUrl,
      client: {
        clientId: config.clientId,
        clientSecret: config.clientSecret,
        method: 'static',
      },
    });
    return { method: 'static', clientId: config.clientId };
  }

  try {
    const result = await registerClient({
      fetchImpl,
      baseUrl: config.baseUrl,
      redirectUri,
      manageLinks: config.allowLinkManagement,
      scaffolderActions: config.allowScaffolderActions,
    });
    await tokenStore.saveClient({
      baseUrl: config.baseUrl,
      client: result.client,
    });
    return { method: result.client.method, clientId: result.client.clientId };
  } catch (error) {
    logger.warn(
      `Checkstack Dynamic Client Registration failed at startup: ${String(error)}`,
    );
    return undefined;
  }
}
