import { deriveKey, decryptSecret, encryptSecret } from './crypto';

const key = deriveKey({ secret: 'a-very-long-random-test-secret' });

describe('token encryption', () => {
  it('round-trips a secret', () => {
    const payload = encryptSecret({ plaintext: 'refresh-token-123', key });
    expect(payload).not.toContain('refresh-token-123');
    expect(decryptSecret({ payload, key })).toBe('refresh-token-123');
  });

  it('uses a fresh IV per encryption', () => {
    const a = encryptSecret({ plaintext: 'same', key });
    const b = encryptSecret({ plaintext: 'same', key });
    expect(a).not.toBe(b);
    expect(decryptSecret({ payload: a, key })).toBe('same');
    expect(decryptSecret({ payload: b, key })).toBe('same');
  });

  it('rejects a payload encrypted with another key', () => {
    const other = deriveKey({ secret: 'another-secret' });
    const payload = encryptSecret({ plaintext: 'secret', key: other });
    expect(() => decryptSecret({ payload, key })).toThrow();
  });

  it('rejects a tampered payload', () => {
    const payload = encryptSecret({ plaintext: 'secret', key });
    const parts = payload.split(':');
    parts[3] = Buffer.from('tampered').toString('base64');
    expect(() => decryptSecret({ payload: parts.join(':'), key })).toThrow();
  });

  it('rejects an unknown payload version', () => {
    const payload = encryptSecret({ plaintext: 'secret', key });
    expect(() => decryptSecret({ payload: payload.replace('v1:', 'v2:'), key })).toThrow(
      'Unsupported encrypted payload format.',
    );
  });

  it('derives a deterministic 32-byte key that differs per secret', () => {
    const a = deriveKey({ secret: 'same-secret' });
    const b = deriveKey({ secret: 'same-secret' });
    const c = deriveKey({ secret: 'different-secret' });
    expect(a).toHaveLength(32);
    expect(a.equals(b)).toBe(true);
    expect(a.equals(c)).toBe(false);
  });

  it('derives the key with HKDF-SHA256, not a bare hash', () => {
    // A known-answer test pins the KDF: a bare sha256 would produce different
    // bytes, so this fails if deriveKey stops being an HKDF.
    expect(deriveKey({ secret: 'checkstack-kat-secret' }).toString('hex')).toBe(
      '17ea3be8e11e1823d1517cc6aaac9bd756a5ed0475c56cb9db869a91f756bf39',
    );
  });
});
