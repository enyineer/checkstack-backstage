import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

/**
 * The at-rest encryption of the per-user Checkstack tokens.
 *
 * A per-user refresh token is a long-lived credential: it is stored in
 * Backstage's SHARED database (so every backend pod sees the same store), and
 * encrypted with AES-256-GCM using a key derived from a config secret. The
 * stored payload is versioned (`v1:`) so a future key rotation is explicit.
 * Tokens are never written to logs and never sent to the frontend.
 */

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const VERSION = 'v1';

/** Derive the 32-byte AES key from the config secret with HKDF-SHA256. */
export function deriveKey({ secret }: { secret: string }): Buffer {
  return Buffer.from(
    hkdfSync(
      'sha256',
      Buffer.from(secret, 'utf8'),
      Buffer.from('checkstack-backstage-v1', 'utf8'),
      Buffer.from('checkstack-backstage-token-encryption', 'utf8'),
      32,
    ),
  );
}

/** Encrypt a secret into a versioned, self-describing payload. */
export function encryptSecret({
  plaintext,
  key,
}: {
  plaintext: string;
  key: Buffer;
}): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString('base64'),
    tag.toString('base64'),
    ciphertext.toString('base64'),
  ].join(':');
}

/** Decrypt a payload produced by {@link encryptSecret}. */
export function decryptSecret({
  payload,
  key,
}: {
  payload: string;
  key: Buffer;
}): string {
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error('Unsupported encrypted payload format.');
  }
  const [, ivPart, tagPart, ciphertextPart] = parts as [
    string,
    string,
    string,
    string,
  ];
  const decipher = createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(ivPart, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(tagPart, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextPart, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}
