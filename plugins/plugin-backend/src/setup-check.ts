import { createHash } from 'node:crypto';

import type {
  SetupCheckItem,
  SetupCheckResult,
} from '@checkstack/backstage-plugin-common';
import {
  MIN_CHECKSTACK_VERSION,
  WIDGET_LAYOUT_SCHEMA_PATH,
  WIDGET_LAYOUT_SCHEMA_SHA256,
} from '@checkstack/backstage-plugin-common';

import type { CheckstackConfig } from './config';

/**
 * The setup checker: what the Backstage backend can verify about its Checkstack
 * wiring. It reports only things it actually checked (reachability, the widget
 * layout schema hash, the OAuth registration method, the token secret, the
 * admin's own connection) and prints the install snippet. The checks that live
 * in Checkstack (the import allow-list, the owner-group mapping) are shown as
 * guidance on the page, not invented here.
 */

export interface BuildSetupCheckOptions {
  config: CheckstackConfig;
  fetchImpl: typeof fetch;
  registration?: { method: 'dynamic_client_registration' | 'static'; clientId: string };
  /** Whether the calling admin has connected a Checkstack account. */
  connected?: boolean;
}

const sha256 = ({ text }: { text: string }): string =>
  createHash('sha256').update(text, 'utf8').digest('hex');

/** The status of the schema-match row: ok, warning when reachable, error otherwise. */
function schemaStatus({
  schemaMatches,
  reachable,
}: {
  schemaMatches: boolean;
  reachable: boolean;
}): 'ok' | 'warning' | 'error' {
  if (schemaMatches) return 'ok';
  return reachable ? 'warning' : 'error';
}

/** The registration row's detail, naming the active method. */
function registrationDetail({
  registration,
}: {
  registration?: { method: 'dynamic_client_registration' | 'static'; clientId: string };
}): string {
  if (!registration) {
    return 'Not registered yet. Enable DCR in Checkstack or set checkstack.clientId and checkstack.clientSecret.';
  }
  if (registration.method === 'dynamic_client_registration') {
    return `Registered automatically (DCR), client ${registration.clientId}.`;
  }
  return `Using the pre-registered static client ${registration.clientId}.`;
}

export async function buildSetupCheck({
  config,
  fetchImpl,
  registration,
  connected,
}: BuildSetupCheckOptions): Promise<SetupCheckResult> {
  const items: SetupCheckItem[] = [];
  let reachable = false;
  let version: string | undefined;
  let schemaMatches = false;

  try {
    const response = await fetchImpl(`${config.baseUrl}${WIDGET_LAYOUT_SCHEMA_PATH}`);
    reachable = response.ok;
    if (response.ok) {
      const text = await response.text();
      schemaMatches = sha256({ text }) === WIDGET_LAYOUT_SCHEMA_SHA256;
      version = (JSON.parse(text) as { properties?: { version?: { const?: number } } })
        .properties?.version?.const?.toString();
    }
  } catch {
    reachable = false;
  }

  items.push({
    id: 'reachable',
    label: 'Checkstack reachable',
    status: reachable ? 'ok' : 'error',
    detail: reachable
      ? `${config.baseUrl}${version ? `, widget layout v${version}` : ''}`
      : `Cannot reach ${config.baseUrl}. Check checkstack.baseUrl and the network.`,
  });

  items.push({
    id: 'schema',
    label: 'Widget layout contract matches',
    status: schemaStatus({ schemaMatches, reachable }),
    detail: schemaMatches
      ? `The served schema matches the pinned hash (${WIDGET_LAYOUT_SCHEMA_SHA256.slice(0, 12)}...).`
      : `The served widget layout schema differs from the pinned one. This plugin needs Checkstack ${MIN_CHECKSTACK_VERSION} or later: upgrade Checkstack or the plugin.`,
  });

  items.push({
    id: 'registration',
    label: 'Backstage approved as a Checkstack app',
    status: registration ? 'ok' : 'error',
    detail: registrationDetail({ registration }),
  });

  items.push({
    id: 'tokens',
    label: 'Per-user tokens encrypted',
    status: config.tokenEncryptionSecret ? 'ok' : 'error',
    detail:
      config.tokenEncryptionSecretSource === 'config'
        ? 'checkstack.tokenEncryptionSecret is set; tokens are AES-256-GCM encrypted at rest.'
        : 'Derived a plugin-scoped key from backend.auth.keys[0].secret; tokens are AES-256-GCM encrypted at rest. Set checkstack.tokenEncryptionSecret to use a dedicated secret instead.',
  });

  items.push({
    id: 'connection',
    label: 'Your Checkstack connection',
    status: connected ? 'ok' : 'warning',
    detail: connected
      ? 'You are connected; your reads use your own Checkstack account.'
      : 'You have not connected your Checkstack account yet.',
    action: connected ? undefined : 'connect',
  });

  return {
    reachable,
    baseUrl: config.baseUrl,
    version,
    registration,
    items,
    install: {
      app: 'yarn workspace app add @checkstack/backstage-plugin',
      backend: 'yarn workspace backend add @checkstack/backstage-plugin-backend @checkstack/backstage-plugin-catalog-backend-module',
      config: `checkstack.baseUrl: ${config.baseUrl}`,
    },
  };
}
