import { ConfigReader } from '@backstage/config';

import { readCheckstackConfig } from './config';

describe('readCheckstackConfig', () => {
  it('reads the minimal config', () => {
    const config = new ConfigReader({
      checkstack: { baseUrl: 'https://checkstack.example.com/', tokenEncryptionSecret: 'x' },
      backend: { baseUrl: 'https://backstage.example.com' },
    });
    const result = readCheckstackConfig({ config });
    expect(result.baseUrl).toBe('https://checkstack.example.com');
    expect(result.backendBaseUrl).toBe('https://backstage.example.com');
    expect(result.clientId).toBeUndefined();
  });

  it('requires checkstack.baseUrl', () => {
    const config = new ConfigReader({
      checkstack: { tokenEncryptionSecret: 'x' },
      backend: { baseUrl: 'https://backstage.example.com' },
    });
    expect(() => readCheckstackConfig({ config })).toThrow(/checkstack.baseUrl/);
  });

  it('requires the token encryption secret', () => {
    const config = new ConfigReader({
      checkstack: { baseUrl: 'https://checkstack.example.com' },
      backend: { baseUrl: 'https://backstage.example.com' },
    });
    expect(() => readCheckstackConfig({ config })).toThrow(
      /tokenEncryptionSecret/,
    );
  });

  it('requires both static client keys or neither', () => {
    const config = new ConfigReader({
      checkstack: {
        baseUrl: 'https://checkstack.example.com',
        tokenEncryptionSecret: 'x',
        clientId: 'abc',
      },
      backend: { baseUrl: 'https://backstage.example.com' },
    });
    expect(() => readCheckstackConfig({ config })).toThrow(/clientSecret/);
  });

  it('accepts a complete static client', () => {
    const config = new ConfigReader({
      checkstack: {
        baseUrl: 'https://checkstack.example.com',
        tokenEncryptionSecret: 'x',
        clientId: 'abc',
        clientSecret: 'def',
      },
      backend: { baseUrl: 'https://backstage.example.com' },
    });
    expect(readCheckstackConfig({ config }).clientId).toBe('abc');
  });
});
