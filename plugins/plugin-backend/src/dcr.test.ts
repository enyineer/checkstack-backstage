import { registerClient, redirectUriFor } from './dcr';

const jsonResponse = ({ status, body }: { status: number; body: unknown }) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

describe('registerClient', () => {
  it('registers via DCR and returns the created client', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return jsonResponse({ status: 201, body: { client_id: 'cid', client_secret: 'csecret' } });
    }) as typeof fetch;

    const result = await registerClient({
      fetchImpl,
      baseUrl: 'https://checkstack.example.com',
      redirectUri: 'https://backstage.example.com/api/checkstack/oauth/callback',
      scopes: ['openid', 'checkstack:read'],
    });

    expect(result.created).toBe(true);
    expect(result.client).toEqual({
      clientId: 'cid',
      clientSecret: 'csecret',
      method: 'dynamic_client_registration',
      registeredScopes: ['openid', 'checkstack:read'],
    });
    expect(calls[0].url).toBe('https://checkstack.example.com/api/auth/oauth2/register');
    const body = JSON.parse(String(calls[0].init?.body)) as Record<string, unknown>;
    expect(body.token_endpoint_auth_method).toBe('client_secret_basic');
    expect(body.redirect_uris).toEqual([
      'https://backstage.example.com/api/checkstack/oauth/callback',
    ]);
    expect(body.scope).toBe('openid checkstack:read');
  });

  it('uses the static client when configured, without a network call', async () => {
    const fetchImpl = jest.fn() as unknown as typeof fetch;
    const result = await registerClient({
      fetchImpl,
      baseUrl: 'https://checkstack.example.com',
      redirectUri: 'https://backstage.example.com/api/checkstack/oauth/callback',
      scopes: ['openid'],
      staticClient: { clientId: 'static-id', clientSecret: 'static-secret' },
    });
    expect(result.created).toBe(false);
    expect(result.client.method).toBe('static');
    expect(result.client.clientId).toBe('static-id');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('fails loudly when DCR is rejected', async () => {
    const fetchImpl = (async () =>
      new Response('nope', { status: 403 })) as typeof fetch;
    await expect(
      registerClient({
        fetchImpl,
        baseUrl: 'https://checkstack.example.com',
        redirectUri: 'https://backstage.example.com/api/checkstack/oauth/callback',
        scopes: ['openid'],
      }),
    ).rejects.toThrow(/Dynamic Client Registration failed/);
  });
});

describe('redirectUriFor', () => {
  it('joins the backend base URL and the redirect path', () => {
    expect(
      redirectUriFor({
        backendBaseUrl: 'https://backstage.example.com',
        redirectPath: '/api/checkstack/oauth/callback',
      }),
    ).toBe('https://backstage.example.com/api/checkstack/oauth/callback');
  });
});
