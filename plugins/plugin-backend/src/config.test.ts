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
    // Link management is opt-in: the connection stays read-only by default.
    expect(result.allowLinkManagement).toBe(false);
  });

  it('reads the opt-in link management flag', () => {
    const config = new ConfigReader({
      checkstack: {
        baseUrl: 'https://checkstack.example.com',
        tokenEncryptionSecret: 'x',
        allowLinkManagement: true,
      },
      backend: { baseUrl: 'https://backstage.example.com' },
    });
    expect(readCheckstackConfig({ config }).allowLinkManagement).toBe(true);
  });

  it('turns the scaffolder actions on only when asked', () => {
    const base = {
      baseUrl: 'https://checkstack.example.com',
      tokenEncryptionSecret: 'x',
    };
    const backend = { baseUrl: 'https://backstage.example.com' };
    expect(
      readCheckstackConfig({ config: new ConfigReader({ checkstack: base, backend }) })
        .allowScaffolderActions,
    ).toBe(false);
    expect(
      readCheckstackConfig({
        config: new ConfigReader({
          checkstack: { ...base, allowScaffolderActions: true },
          backend,
        }),
      }).allowScaffolderActions,
    ).toBe(true);
  });

  it('requires checkstack.baseUrl', () => {
    const config = new ConfigReader({
      checkstack: { tokenEncryptionSecret: 'x' },
      backend: { baseUrl: 'https://backstage.example.com' },
    });
    expect(() => readCheckstackConfig({ config })).toThrow(/checkstack.baseUrl/);
  });

  it('requires a token encryption secret from either source', () => {
    const config = new ConfigReader({
      checkstack: { baseUrl: 'https://checkstack.example.com' },
      backend: { baseUrl: 'https://backstage.example.com' },
    });
    expect(() => readCheckstackConfig({ config })).toThrow(
      /tokenEncryptionSecret/,
    );
  });

  it('derives a plugin-scoped key from the backend signing secret', () => {
    const config = new ConfigReader({
      checkstack: { baseUrl: 'https://checkstack.example.com' },
      backend: {
        baseUrl: 'https://backstage.example.com',
        auth: { keys: [{ secret: 'backend-signing-secret' }] },
      },
    });
    const result = readCheckstackConfig({ config });
    expect(result.tokenEncryptionSecret).toBe('backend-signing-secret');
    expect(result.tokenEncryptionSecretSource).toBe('backend-signing-key');
  });

  it('prefers the plugin secret and records the source', () => {
    const config = new ConfigReader({
      checkstack: {
        baseUrl: 'https://checkstack.example.com',
        tokenEncryptionSecret: 'plugin-secret',
      },
      backend: {
        baseUrl: 'https://backstage.example.com',
        auth: { keys: [{ secret: 'backend-signing-secret' }] },
      },
    });
    const result = readCheckstackConfig({ config });
    expect(result.tokenEncryptionSecret).toBe('plugin-secret');
    expect(result.tokenEncryptionSecretSource).toBe('config');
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
