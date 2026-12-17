import {
  BACKSTAGE_OAUTH_CLIENT_NAME,
  BACKSTAGE_OAUTH_CLIENT_TYPE,
  BACKSTAGE_OAUTH_DCR_REGISTRATION_PATH,
  backstageOauthScopes,
  BACKSTAGE_OAUTH_TOKEN_ENDPOINT_AUTH_METHOD,
} from '@checkstack/backstage-plugin-common';
import { z } from 'zod';

import type { StoredClient } from './token-store';

/**
 * The Backstage backend's registration with Checkstack.
 *
 * Checkstack's authorization server supports Dynamic Client Registration (not
 * CIMD), so the backend registers itself ONCE as a CONFIDENTIAL client
 * (`client_secret_basic`) and stores the credentials encrypted in its own
 * shared database. When DCR is turned off, a pre-registered static client
 * (`checkstack.clientId` / `checkstack.clientSecret`) is used instead; the setup
 * checker names which method is active.
 */

const dcrResponseSchema = z.object({
  client_id: z.string().min(1),
  client_secret: z.string().min(1),
});

export interface RegisterClientResult {
  client: StoredClient;
  /** Whether the credentials came from DCR (true) or the static fallback (false). */
  created: boolean;
}

export interface RegisterClientOptions {
  fetchImpl: typeof fetch;
  baseUrl: string;
  redirectUri: string;
  /** The pre-registered static client, when configured. */
  staticClient?: { clientId: string; clientSecret: string };
  /** Also declare the link-management rule (see `checkstack.allowLinkManagement`). */
  manageLinks?: boolean;
  /** Also declare the scaffolder action rules (see `checkstack.allowScaffolderActions`). */
  scaffolderActions?: boolean;
}

/** Register (or fall back to) the Backstage client at Checkstack. */
export async function registerClient({
  fetchImpl,
  baseUrl,
  redirectUri,
  staticClient,
  manageLinks = false,
  scaffolderActions = false,
}: RegisterClientOptions): Promise<RegisterClientResult> {
  if (staticClient) {
    return {
      created: false,
      client: {
        clientId: staticClient.clientId,
        clientSecret: staticClient.clientSecret,
        method: 'static',
      },
    };
  }

  const response = await fetchImpl(`${baseUrl}${BACKSTAGE_OAUTH_DCR_REGISTRATION_PATH}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: BACKSTAGE_OAUTH_CLIENT_NAME,
      client_type: BACKSTAGE_OAUTH_CLIENT_TYPE,
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: BACKSTAGE_OAUTH_TOKEN_ENDPOINT_AUTH_METHOD,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      scope: backstageOauthScopes({ manageLinks, scaffolderActions }).join(' '),
    }),
  });

  if (!response.ok) {
    throw new Error(
      `Checkstack Dynamic Client Registration failed: ${response.status} ${response.statusText}. Set checkstack.clientId and checkstack.clientSecret, or enable DCR in Checkstack.`,
    );
  }

  const parsed = dcrResponseSchema.parse(await response.json());
  return {
    created: true,
    client: {
      clientId: parsed.client_id,
      clientSecret: parsed.client_secret,
      method: 'dynamic_client_registration',
    },
  };
}

/** The redirect URI the Backstage backend exposes for the OAuth callback. */
export function redirectUriFor({
  backendBaseUrl,
  redirectPath,
}: {
  backendBaseUrl: string;
  redirectPath: string;
}): string {
  return `${backendBaseUrl}${redirectPath}`;
}
