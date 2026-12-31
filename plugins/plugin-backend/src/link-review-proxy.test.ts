import { LinkReviewProxy } from './link-review-proxy';
import { EmbedDeniedError, EmbedUnauthorizedError } from './orpc-transport';

const jsonResponse = ({ status, body }: { status: number; body: unknown }) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const proxy = ({ fetchImpl }: { fetchImpl: typeof fetch }) =>
  new LinkReviewProxy({ fetchImpl, baseUrl: 'https://checkstack.example.com' });

const claim = {
  entityRef: 'component:default/payments-api',
  systemId: 'sys_1',
  systemName: 'Payments API',
  provenance: 'annotation' as const,
  location: 'linked by annotation in url:https://github.com/acme/payments/catalog-info.yaml',
  ignored: false,
};

describe('LinkReviewProxy', () => {
  it('lists the review over the oRPC wire protocol as the viewer', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return jsonResponse({
        status: 200,
        body: { json: { claims: [claim], suggestions: [], ignored: [] } },
      });
    }) as typeof fetch;

    const review = await proxy({ fetchImpl }).listLinkReview({ accessToken: 'tok' });

    expect(review.claims).toHaveLength(1);
    expect(review.claims[0].systemName).toBe('Payments API');
    expect(calls[0].url).toBe('https://checkstack.example.com/api/backstage/v1/listLinkReview');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ json: {} });
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('keeps the name of the person who rejected a link', async () => {
    const rejected = { ...claim, ignored: true, ignoredBy: 'user_1', ignoredByName: 'Alex' };
    const fetchImpl = (async () =>
      jsonResponse({
        status: 200,
        body: { json: { claims: [], suggestions: [], ignored: [rejected] } },
      })) as typeof fetch;
    const review = await proxy({ fetchImpl }).listLinkReview({ accessToken: 't' });
    expect(review.ignored[0].ignoredByName).toBe('Alex');
  });

  it('rejects a link with the reason', async () => {
    let body: unknown;
    const fetchImpl = (async (_url: string | URL, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return jsonResponse({ status: 200, body: { json: { ignored: true } } });
    }) as typeof fetch;

    const result = await proxy({ fetchImpl }).rejectEntityLink({
      accessToken: 'tok',
      input: {
        entityRef: 'component:default/payments-api',
        systemId: 'sys_1',
        reason: 'not ours',
      },
    });

    expect(result).toEqual({ ignored: true });
    expect(body).toEqual({
      json: {
        entityRef: 'component:default/payments-api',
        systemId: 'sys_1',
        reason: 'not ours',
      },
    });
  });

  it('maps 401 to unauthorized and 403 to denied', async () => {
    const unauthorized = (async () => new Response('', { status: 401 })) as typeof fetch;
    await expect(
      proxy({ fetchImpl: unauthorized }).listLinkReview({ accessToken: 't' }),
    ).rejects.toBeInstanceOf(EmbedUnauthorizedError);

    const denied = (async () => new Response('', { status: 403 })) as typeof fetch;
    await expect(
      proxy({ fetchImpl: denied }).rejectEntityLink({
        accessToken: 't',
        input: { entityRef: 'component:default/x', systemId: 'sys_1' },
      }),
    ).rejects.toBeInstanceOf(EmbedDeniedError);
  });
});
