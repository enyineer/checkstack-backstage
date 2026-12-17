import {
  buildAuthorizationUrl,
  createPkcePair,
  createState,
  exchangeCode,
  parseIdToken,
  refreshAccessToken,
  revokeToken,
} from './oauth';

const tokenJson = ({
  status = 200,
  body,
}: {
  status?: number;
  body: unknown;
}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

describe('PKCE and state', () => {
  it('creates an S256 verifier/challenge pair', () => {
    const { verifier, challenge } = createPkcePair();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(challenge).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(verifier).not.toBe(challenge);
  });

  it('creates unique states', () => {
    expect(createState()).not.toBe(createState());
  });
});

describe('buildAuthorizationUrl', () => {
  it('carries the frozen flow parameters', () => {
    const url = new URL(
      buildAuthorizationUrl({
        baseUrl: 'https://checkstack.example.com',
        clientId: 'cid',
        redirectUri: 'https://backstage.example.com/api/checkstack/oauth/callback',
        state: 'st',
        codeChallenge: 'ch',
      }),
    );
    expect(url.pathname).toBe('/api/auth/oauth2/authorize');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('client_id')).toBe('cid');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('code_challenge')).toBe('ch');
    expect(url.searchParams.get('state')).toBe('st');
    expect(url.searchParams.get('scope')).toBe(
      'openid offline_access checkstack:read checkstack:write:none',
    );
  });
});

describe('link management scope', () => {
  const buildScope = ({ manageLinks }: { manageLinks: boolean }) =>
    new URL(
      buildAuthorizationUrl({
        baseUrl: 'https://checkstack.example.com',
        clientId: 'cid',
        redirectUri: 'https://backstage.example.com/api/checkstack/oauth/callback',
        state: 'st',
        codeChallenge: 'ch',
        manageLinks,
      }),
    ).searchParams.get('scope');

  it('asks only for the one catalog.system.manage rule on top of the read-only set', () => {
    expect(buildScope({ manageLinks: true })).toBe(
      'openid offline_access checkstack:read checkstack:write:none catalog.system.manage',
    );
  });

  it('stays read-only when link management is off', () => {
    expect(buildScope({ manageLinks: false })).not.toContain('catalog.system.manage');
  });
});

describe('token operations', () => {
  it('exchanges a code with client_secret_basic', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return tokenJson({
        body: { access_token: 'at', refresh_token: 'rt', expires_in: 3600, scope: 'openid' },
      });
    }) as typeof fetch;

    const tokens = await exchangeCode({
      fetchImpl,
      baseUrl: 'https://checkstack.example.com',
      clientId: 'cid',
      clientSecret: 'csecret',
      code: 'code',
      codeVerifier: 'verifier',
      redirectUri: 'https://backstage.example.com/cb',
    });

    expect(tokens.accessToken).toBe('at');
    expect(tokens.refreshToken).toBe('rt');
    expect(tokens.scopes).toEqual(['openid']);
    const headers = calls[0].init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(
      `Basic ${Buffer.from('cid:csecret').toString('base64')}`,
    );
    expect(String(calls[0].init?.body)).toContain('grant_type=authorization_code');
  });

  it('keeps the refresh token when the refresh response omits it', async () => {
    const fetchImpl = (async () =>
      tokenJson({ body: { access_token: 'at2', expires_in: 60 } })) as typeof fetch;
    const tokens = await refreshAccessToken({
      fetchImpl,
      baseUrl: 'https://checkstack.example.com',
      clientId: 'cid',
      clientSecret: 'csecret',
      refreshToken: 'rt',
    });
    expect(tokens.refreshToken).toBe('rt');
  });

  it('throws on a failed refresh', async () => {
    const fetchImpl = (async () => new Response('no', { status: 400 })) as typeof fetch;
    await expect(
      refreshAccessToken({
        fetchImpl,
        baseUrl: 'https://checkstack.example.com',
        clientId: 'cid',
        clientSecret: 'csecret',
        refreshToken: 'rt',
      }),
    ).rejects.toThrow(/token refresh failed/);
  });

  it('posts the token to the revocation endpoint', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return new Response('', { status: 200 });
    }) as typeof fetch;
    await revokeToken({
      fetchImpl,
      baseUrl: 'https://checkstack.example.com',
      clientId: 'cid',
      clientSecret: 'csecret',
      token: 'rt',
    });
    expect(calls[0].url).toBe('https://checkstack.example.com/api/auth/oauth2/revoke');
    expect(String(calls[0].init?.body)).toBe('token=rt');
  });
});

describe('parseIdToken', () => {
  it('reads the display claims', () => {
    const payload = Buffer.from(
      JSON.stringify({ sub: 'u1', name: 'Jane Doe', email: 'jane@example.com' }),
    ).toString('base64');
    const identity = parseIdToken({ idToken: `header.${payload}.sig` });
    expect(identity).toEqual({ sub: 'u1', name: 'Jane Doe', email: 'jane@example.com' });
  });

  it('returns undefined for a malformed token', () => {
    expect(parseIdToken({ idToken: 'not-a-jwt' })).toBeUndefined();
    expect(parseIdToken({ idToken: undefined })).toBeUndefined();
    const noSub = Buffer.from(JSON.stringify({ name: 'x' })).toString('base64');
    expect(parseIdToken({ idToken: `h.${noSub}.s` })).toBeUndefined();
  });
});
