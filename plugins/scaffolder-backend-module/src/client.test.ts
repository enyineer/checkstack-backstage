import type { AuthService, DiscoveryService } from '@backstage/backend-plugin-api';
import { z } from 'zod';

import { CheckstackActionError, CheckstackActionsClient } from './client';
import { RUNNER } from './__testUtils__/testing';

/**
 * The identity model, pinned: a call carries a Backstage on-behalf-of token for
 * the template runner, goes to the Checkstack backend plugin, and every refusal
 * keeps its code and message.
 */

const makeClient = ({ response }: { response: (init: RequestInit) => Response }) => {
  const requests: Array<{ url: string; init: RequestInit }> = [];
  const auth = {
    getPluginRequestToken: jest.fn(async () => ({ token: 'obo-token-for-alex' })),
  } as unknown as AuthService;
  const discovery = {
    getBaseUrl: jest.fn(async () => 'http://backstage.test/api/checkstack'),
  } as unknown as DiscoveryService;
  const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
    requests.push({ url: String(url), init: init ?? {} });
    return response(init ?? {});
  }) as typeof fetch;
  return { client: new CheckstackActionsClient({ auth, discovery, fetchImpl }), auth, requests };
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('CheckstackActionsClient', () => {
  it('calls the backend plugin on behalf of the runner, with no token of its own', async () => {
    const { client, auth, requests } = makeClient({ response: () => json(200, { output: { id: 'x' } }) });
    const result = await client.call({
      credentials: RUNNER,
      procedure: 'catalog.getSystem',
      input: { systemId: 'x' },
      schema: z.object({ id: z.string() }),
    });
    expect(result).toEqual({ id: 'x' });
    expect(auth.getPluginRequestToken).toHaveBeenCalledWith({
      onBehalfOf: RUNNER,
      targetPluginId: 'checkstack',
    });
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe('http://backstage.test/api/checkstack/actions/call');
    expect(new Headers(requests[0].init.headers).get('authorization')).toBe('Bearer obo-token-for-alex');
    expect(JSON.parse(String(requests[0].init.body))).toEqual({
      procedure: 'catalog.getSystem',
      input: { systemId: 'x' },
    });
  });

  it.each([
    ['not-connected', 401, 'Connect Checkstack'],
    ['missing-scope', 403, 'Reconnect Checkstack'],
    ['scaffolder-actions-disabled', 403, 'allowScaffolderActions'],
    ['checkstack-error', 422, 'A system named "X" already exists'],
  ])('keeps the %s refusal and its message', async (code, status, message) => {
    const { client } = makeClient({ response: () => json(status, { code, message }) });
    const failure = await client
      .call({ credentials: RUNNER, procedure: 'catalog.listSystems', schema: z.unknown() })
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(CheckstackActionError);
    expect((failure as CheckstackActionError).code).toBe(code);
    expect((failure as CheckstackActionError).message).toContain(message);
  });

  it('explains an old backend plugin that has no such route', async () => {
    const { client } = makeClient({ response: () => new Response('not found', { status: 404 }) });
    await expect(
      client.call({ credentials: RUNNER, procedure: 'catalog.listSystems', schema: z.unknown() }),
    ).rejects.toThrow('answered 404');
  });

  it('rejects an answer that is not the shape the action expects', async () => {
    const { client } = makeClient({ response: () => json(200, { output: { nope: true } }) });
    await expect(
      client.call({ credentials: RUNNER, procedure: 'catalog.getSystem', schema: z.object({ id: z.string() }) }),
    ).rejects.toThrow('does not understand');
  });
});
