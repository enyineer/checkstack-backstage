/**
 * The Checkstack oRPC RPC wire transport, shared by the embed read proxy and
 * the link-review proxy.
 *
 * Checkstack serves every plugin procedure at `/api/<plugin>/v<N>/<procedure>`
 * over oRPC's native RPC wire protocol: the request body is `{ json: input }`
 * and the response body is `{ json: output }` (an error carries an HTTP status
 * and a `{ json: { code, status, message } }` body). The Backstage backend calls
 * these AS the viewer with the viewer's Checkstack access token, held
 * server-side, so a viewer can only ever read what their own Checkstack account
 * can read. The token is never returned to the frontend.
 */

/** Thrown when the viewer's Checkstack account may not read the data. */
export class EmbedDeniedError extends Error {
  constructor() {
    super('Your Checkstack account may not read this data.');
    this.name = 'EmbedDeniedError';
  }
}

/** Thrown when the viewer has no usable Checkstack token. */
export class EmbedUnauthorizedError extends Error {
  constructor() {
    super('This Backstage user has not connected a Checkstack account.');
    this.name = 'EmbedUnauthorizedError';
  }
}

/** Read the `json` payload out of an oRPC wire envelope, or the body itself. */
export function unwrapJsonEnvelope({ body }: { body: unknown }): unknown {
  if (body !== null && typeof body === 'object' && 'json' in body) {
    return (body as { json: unknown }).json;
  }
  return body;
}

/** Read a human-readable message out of an oRPC error envelope, if any. */
export function errorMessageFrom({ body }: { body: unknown }): string | undefined {
  const payload = unwrapJsonEnvelope({ body });
  if (payload !== null && typeof payload === 'object' && 'message' in payload) {
    const message = (payload as { message: unknown }).message;
    if (typeof message === 'string' && message.length > 0) return message;
  }
  return undefined;
}

/** Parse a response body as JSON, returning `undefined` when it is not JSON. */
async function safeJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

export interface CallOrpcOptions<TOutput> {
  fetchImpl: typeof fetch;
  /** The absolute URL of the procedure (already versioned). */
  url: string;
  accessToken: string;
  input: unknown;
  schema: { parse: (value: unknown) => TOutput };
  /** The procedure name, for error messages. */
  procedure: string;
}

/**
 * Call one Checkstack procedure over the oRPC RPC wire protocol as the viewer.
 * Maps 401 to {@link EmbedUnauthorizedError} and 403 to {@link EmbedDeniedError}
 * so the surfaces can render the right state; validates the output with the
 * frozen schema.
 */
export async function callOrpc<TOutput>({
  fetchImpl,
  url,
  accessToken,
  input,
  schema,
  procedure,
}: CallOrpcOptions<TOutput>): Promise<TOutput> {
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ json: input }),
  });
  if (response.status === 401) throw new EmbedUnauthorizedError();
  if (response.status === 403) throw new EmbedDeniedError();
  if (!response.ok) {
    const message = errorMessageFrom({ body: await safeJson(response) });
    throw new Error(
      `Checkstack ${procedure} failed: ${response.status} ${response.statusText}${
        message ? ` (${message})` : ''
      }`,
    );
  }
  return schema.parse(unwrapJsonEnvelope({ body: await response.json() }));
}
