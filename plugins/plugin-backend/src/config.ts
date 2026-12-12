import type { Config } from '@backstage/config';

/**
 * The Backstage-side configuration of the Checkstack backend plugin.
 *
 * Setup is intentionally tiny: `checkstack.baseUrl` is the only required key.
 * The optional `clientId` / `clientSecret` are the pre-registered static client
 * fallback used when Checkstack's Dynamic Client Registration is off. The token
 * encryption secret protects the per-user refresh tokens at rest.
 */
export interface CheckstackConfig {
  /** The Checkstack base URL, e.g. `https://checkstack.example.com`. */
  baseUrl: string;
  /** The static client id, when DCR is off. */
  clientId?: string;
  /** The static client secret, when DCR is off. */
  clientSecret?: string;
  /** The secret used to encrypt per-user tokens at rest (AES-256-GCM). */
  tokenEncryptionSecret: string;
  /** The Backstage backend's own external base URL, for the OAuth redirect URI. */
  backendBaseUrl: string;
}

/** Read and validate the Checkstack config from the Backstage config. */
export function readCheckstackConfig({ config }: { config: Config }): CheckstackConfig {
  const baseUrl = config.getOptionalString('checkstack.baseUrl');
  if (!baseUrl) {
    throw new Error(
      'Missing `checkstack.baseUrl`. Set it to your Checkstack instance URL, e.g. https://checkstack.example.com',
    );
  }
  const tokenEncryptionSecret = config.getOptionalString(
    'checkstack.tokenEncryptionSecret',
  );
  if (!tokenEncryptionSecret) {
    throw new Error(
      'Missing `checkstack.tokenEncryptionSecret`. Set it to a long random string; it encrypts the per-user Checkstack tokens at rest.',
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
    backendBaseUrl: backendBaseUrl.replace(/\/$/, ''),
  };
}
