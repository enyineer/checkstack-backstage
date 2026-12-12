import { fetchCurrentUserProfile } from './profile';

/**
 * The connection page names the viewer via Checkstack's own profile read; a
 * failure must never throw (the caller falls back to the id_token claims).
 */

describe('fetchCurrentUserProfile', () => {
  it('reads the viewer profile over the oRPC wire protocol', async () => {
    const calls: string[] = [];
    const profile = await fetchCurrentUserProfile({
      baseUrl: 'https://checkstack.example.com',
      accessToken: 'token',
      fetchImpl: (async (url: string | URL | Request) => {
        calls.push(String(url));
        return new Response(
          JSON.stringify({
            json: { id: 'u1', name: 'Alex Rivera', email: 'alex@acme.dev' },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }) as unknown as typeof fetch,
    });

    expect(calls[0]).toBe(
      'https://checkstack.example.com/api/auth/getCurrentUserProfile',
    );
    expect(profile).toEqual({
      id: 'u1',
      name: 'Alex Rivera',
      email: 'alex@acme.dev',
    });
  });

  it('returns undefined instead of throwing on a failure', async () => {
    const profile = await fetchCurrentUserProfile({
      baseUrl: 'https://checkstack.example.com',
      accessToken: 'token',
      fetchImpl: (async () => new Response('nope', { status: 500 })) as unknown as typeof fetch,
    });
    expect(profile).toBeUndefined();
  });
});
