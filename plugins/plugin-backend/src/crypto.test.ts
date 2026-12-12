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
});
