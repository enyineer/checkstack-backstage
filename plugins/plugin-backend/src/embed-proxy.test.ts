import { EmbedDeniedError, EmbedProxy, EmbedUnauthorizedError } from './embed-proxy';

const jsonResponse = ({ status, body }: { status: number; body: unknown }) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const proxy = ({ fetchImpl }: { fetchImpl: typeof fetch }) =>
  new EmbedProxy({ fetchImpl, baseUrl: 'https://checkstack.example.com' });

describe('EmbedProxy', () => {
  it('calls the procedure AS the viewer with the bearer token', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return jsonResponse({
        status: 200,
        body: {
          json: [
            {
              id: 'health.overview',
              surface: 'entity-section',
              title: 'Health',
              appliesTo: {},
              environment: 'production',
              layout: { version: 1, root: { type: 'text', markdown: 'ok' } },
            },
          ],
        },
      });
    }) as typeof fetch;

    const widgets = await proxy({ fetchImpl }).listWidgets({
      accessToken: 'viewer-token',
      input: { surface: 'entity-section', entityRef: 'component:default/x', environment: 'production' },
    });

    expect(widgets).toHaveLength(1);
    expect(widgets[0].id).toBe('health.overview');
    expect(calls[0].url).toBe('https://checkstack.example.com/api/embed/v1/listWidgets');
    const headers = calls[0].init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer viewer-token');
    // Checkstack's oRPC RPC wire protocol wraps the input in a `json` key.
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({
      json: { surface: 'entity-section', entityRef: 'component:default/x', environment: 'production' },
    });
  });

  it('maps 401 to an unauthorized error', async () => {
    const fetchImpl = (async () => new Response('', { status: 401 })) as typeof fetch;
    await expect(
      proxy({ fetchImpl }).resolveEntityLinks({
        accessToken: 't',
        input: { entityRefs: ['component:default/x'], environment: 'production' },
      }),
    ).rejects.toBeInstanceOf(EmbedUnauthorizedError);
  });

  it('maps 403 to a denied error, so the surface renders nothing', async () => {
    const fetchImpl = (async () => new Response('', { status: 403 })) as typeof fetch;
    await expect(
      proxy({ fetchImpl }).resolveWidgetData({
        accessToken: 't',
        input: { widgetId: 'w', entityRef: 'component:default/x', environment: 'production' },
      }),
    ).rejects.toBeInstanceOf(EmbedDeniedError);
  });

  it('validates the response against the frozen schema', async () => {
    const fetchImpl = (async () =>
      jsonResponse({ status: 200, body: { not: 'an envelope' } })) as typeof fetch;
    await expect(
      proxy({ fetchImpl }).resolveWidgetData({
        accessToken: 't',
        input: { widgetId: 'w', entityRef: 'component:default/x', environment: 'production' },
      }),
    ).rejects.toThrow();
  });

  it('reports an unreachable Checkstack', async () => {
    const fetchImpl = (async () => new Response('', { status: 500 })) as typeof fetch;
    await expect(
      proxy({ fetchImpl }).listWidgets({
        accessToken: 't',
        input: { surface: 'home', environment: 'production' },
      }),
    ).rejects.toThrow(/listWidgets failed: 500/);
  });
});
