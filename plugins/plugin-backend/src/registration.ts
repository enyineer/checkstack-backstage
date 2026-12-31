import { randomUUID } from 'node:crypto';

import type { LoggerService } from '@backstage/backend-plugin-api';
import {
  BACKSTAGE_OAUTH_SCOPES,
  backstageOauthScopes,
} from '@checkstack/backstage-plugin-common';

import type { CheckstackConfig } from './config';
import { registerClient } from './dcr';
import type { CheckstackTokenStore, StoredClient } from './token-store';

/**
 * The Backstage OAuth client, resolved at startup and again before a Connect.
 *
 * The plugin registers ONCE and then REUSES the stored client across restarts:
 * Checkstack's Dynamic Client Registration is rate-limited per IP. It registers
 * again only when the options now need a scope the stored client was not
 * registered with, because Checkstack refuses such a request. People who were
 * connected through the old client are then shown as not connected and connect
 * again.
 *
 * A new registration keeps every scope of the old one, so replicas that run
 * with different options settle on one client instead of replacing each
 * other's. A lease in the shared database lets one replica register at a time,
 * and holds back the next attempt after a failed one.
 *
 * A configured static client (`checkstack.clientId` / `clientSecret`) is used
 * as it is and never registered. A DCR failure is logged, not fatal: the setup
 * checker reports it and the next Connect tries again.
 */

/** How long one registration may take, and how long a failed one holds the next. */
const REGISTRATION_LEASE_MS = 60_000;

type ScopeOptions = Pick<CheckstackConfig, 'allowLinkManagement' | 'allowScaffolderActions'>;

/** The scopes the current options make the connection ask for. */
export function requiredScopes({ config }: { config: ScopeOptions }): string[] {
  return backstageOauthScopes({
    manageLinks: config.allowLinkManagement,
    scaffolderActions: config.allowScaffolderActions,
  });
}

/**
 * The scopes to register a client with: what the options need, the read-only
 * set, and every scope the previous registration had.
 */
export function registrationScopes({
  config,
  registered = [],
}: {
  config: ScopeOptions;
  registered?: readonly string[];
}): string[] {
  return [...new Set([...registered, ...BACKSTAGE_OAUTH_SCOPES, ...requiredScopes({ config })])];
}

/**
 * The required scopes a self-registered client was not registered with. A
 * static client is the operator's to manage, so nothing counts as missing.
 */
export function missingScopes({
  client,
  config,
}: {
  client: StoredClient;
  config: CheckstackConfig;
}): string[] {
  if (client.method === 'static') return [];
  const registered: readonly string[] = client.registeredScopes ?? BACKSTAGE_OAUTH_SCOPES;
  return requiredScopes({ config }).filter(scope => !registered.includes(scope));
}

export interface ResolveRegistrationOptions {
  config: CheckstackConfig;
  tokenStore: CheckstackTokenStore;
  fetchImpl: typeof fetch;
  redirectUri: string;
  logger: LoggerService;
  /** How long to wait for another replica that is registering. */
  waitMs?: number;
}

/** The client to start a Connect with, or `undefined` when there is none yet. */
export async function resolveRegistration({
  config,
  tokenStore,
  fetchImpl,
  redirectUri,
  logger,
  waitMs = 250,
}: ResolveRegistrationOptions): Promise<StoredClient | undefined> {
  const { baseUrl } = config;
  const stored = await tokenStore.getClient({ baseUrl });

  if (config.clientId && config.clientSecret) {
    const client: StoredClient = {
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      method: 'static',
    };
    if (stored?.clientId !== client.clientId || stored.clientSecret !== client.clientSecret) {
      await tokenStore.saveClient({ baseUrl, client });
    }
    return client;
  }

  const usable = (client: StoredClient | undefined): boolean =>
    client !== undefined && missingScopes({ client, config }).length === 0;
  if (usable(stored)) return stored;

  const lockKey = `registration|${baseUrl}`;
  const owner = randomUUID();
  if (!(await tokenStore.acquireRefreshLock({ lockKey, owner, ttlMs: REGISTRATION_LEASE_MS }))) {
    // Another replica is registering, or an attempt just failed.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, waitMs));
      const current = await tokenStore.getClient({ baseUrl });
      if (usable(current)) return current;
    }
    return undefined;
  }

  try {
    // Read again under the lease: another replica may have just finished.
    const current = await tokenStore.getClient({ baseUrl });
    if (!usable(current)) {
      const scopes = registrationScopes({ config, registered: current?.registeredScopes });
      const { client } = await registerClient({ fetchImpl, baseUrl, redirectUri, scopes });
      await tokenStore.saveClient({ baseUrl, client });
      if (current) {
        logger.info(
          'Registered with Checkstack again, because the configured options need more scopes. People who were connected have to connect again.',
        );
      }
    }
    await tokenStore.releaseRefreshLock({ lockKey, owner });
    return await tokenStore.getClient({ baseUrl });
  } catch (error) {
    // The lease is kept until it expires, so a failure is not retried at once.
    logger.warn(`Checkstack Dynamic Client Registration failed: ${String(error)}`);
    return undefined;
  }
}
