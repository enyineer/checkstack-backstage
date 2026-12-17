import type { Config } from '@backstage/config';

/**
 * The Backstage-side configuration of the Checkstack backend plugin.
 *
 * Setup is intentionally tiny: `checkstack.baseUrl` is the only required key.
 * The optional `clientId` / `clientSecret` are the pre-registered static client
 * fallback used when Checkstack's Dynamic Client Registration is off.
 *
 * The token encryption secret protects the per-user refresh tokens at rest. It
 * is `checkstack.tokenEncryptionSecret` when set; otherwise the plugin derives a
 * plugin-scoped key from the backend's existing signing secret
 * (`backend.auth.keys[0].secret`), so setup can stay `checkstack.baseUrl`-only.
 * `tokenEncryptionSecretSource` records which of the two was used, so the setup
 * checker can explain it.
 */
export type TokenEncryptionSecretSource = 'config' | 'backend-signing-key';

export interface CheckstackConfig {
  /** The Checkstack base URL, e.g. `https://checkstack.example.com`. */
  baseUrl: string;
  /** The static client id, when DCR is off. */
  clientId?: string;
  /** The static client secret, when DCR is off. */
  clientSecret?: string;
  /** The secret used to encrypt per-user tokens at rest (AES-256-GCM). */
  tokenEncryptionSecret: string;
  /** Where `tokenEncryptionSecret` came from, for the setup checker. */
  tokenEncryptionSecretSource: TokenEncryptionSecretSource;
  /** The Backstage backend's own external base URL, for the OAuth redirect URI. */
  backendBaseUrl: string;
  /**
   * Let viewers who may manage a system Link / Reject / Restore component links
   * from the link review view. Off by default: the connection is then read-only.
   * When on, the connection also requests the one `catalog.system.manage` rule.
   */
  allowLinkManagement: boolean;
  /**
   * Let the scaffolder module's actions call Checkstack AS the template runner.
   * Off by default: the connection is then read-only. When on, the connection
   * also requests exactly the three rules the actions need
   * (`catalog.system.manage`, `catalog.environment.manage`,
   * `healthcheck.healthcheck.manage`), and the
   * `/actions/call` route is served; Checkstack still applies the runner's own
   * access to every call.
   */
  allowScaffolderActions: boolean;
}

/** Read and validate the Checkstack config from the Backstage config. */
export function readCheckstackConfig({ config }: { config: Config }): CheckstackConfig {
  const baseUrl = config.getOptionalString('checkstack.baseUrl');
  if (!baseUrl) {
    throw new Error(
      'Missing `checkstack.baseUrl`. Set it to your Checkstack instance URL, e.g. https://checkstack.example.com',
    );
  }
  // Prefer the plugin's own secret; otherwise reuse the backend's existing
  // signing secret (the plugin scopes the derived key), so setup stays
  // `checkstack.baseUrl`-only.
  const explicitSecret = config.getOptionalString('checkstack.tokenEncryptionSecret');
  const backendSigningSecret = config
    .getOptionalConfigArray('backend.auth.keys')
    ?.find(key => key.getOptionalString('secret') !== undefined)
    ?.getString('secret');
  const tokenEncryptionSecret = explicitSecret ?? backendSigningSecret;
  if (!tokenEncryptionSecret) {
    throw new Error(
      'Missing a token encryption secret. Set `checkstack.tokenEncryptionSecret` to a long random string, or configure `backend.auth.keys[0].secret` (the plugin derives a scoped key from it).',
    );
  }
  const backendBaseUrl = config.getString('backend.baseUrl');
  const clientId = config.getOptionalString('checkstack.clientId');
  const clientSecret = config.getOptionalString('checkstack.clientSecret');
  if ((clientId === undefined) !== (clientSecret === undefined)) {
    throw new Error(
      'Set both `checkstack.clientId` and `checkstack.clientSecret`, or neither (Dynamic Client Registration is then used).',
    );
  }
  return {
    baseUrl: baseUrl.replace(/\/$/, ''),
    clientId,
    clientSecret,
    tokenEncryptionSecret,
    tokenEncryptionSecretSource: explicitSecret ? 'config' : 'backend-signing-key',
    backendBaseUrl: backendBaseUrl.replace(/\/$/, ''),
    allowLinkManagement:
      config.getOptionalBoolean('checkstack.allowLinkManagement') ?? false,
    allowScaffolderActions:
      config.getOptionalBoolean('checkstack.allowScaffolderActions') ?? false,
  };
}
