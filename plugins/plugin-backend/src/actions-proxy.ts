import type { ActionProcedure } from '@checkstack/backstage-plugin-common';

import { EmbedUnauthorizedError, errorMessageFrom, unwrapJsonEnvelope } from './orpc-transport';

/**
 * The Checkstack side of the scaffolder action call.
 *
 * One allow-listed procedure is called AS the template runner with their own
 * stored access token. Unlike the embed and link-review proxies, this one keeps
 * Checkstack's own error message and status: a template run is read by the
 * template author, who needs "A system named X already exists" or "Unknown
 * health-check strategy" verbatim, not a generic failure.
 */

/** Checkstack refused the call (a validation error, a conflict, a denial). */
export class ActionCallError extends Error {
  readonly status: number;
  constructor({ status, message }: { status: number; message: string }) {
    super(message);
    this.name = 'ActionCallError';
    this.status = status;
  }
}

const orpcPath = ({ procedure }: { procedure: ActionProcedure }): string => {
  const [plugin, name] = procedure.split('.');
  return `/api/${plugin}/v1/${name}`;
};

export class ActionsProxy {
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;

  constructor({ fetchImpl, baseUrl }: { fetchImpl: typeof fetch; baseUrl: string }) {
    this.fetchImpl = fetchImpl;
    this.baseUrl = baseUrl;
  }

  /** Call `procedure` as the viewer owning `accessToken` and return its output. */
  async call({
    accessToken,
    procedure,
    input,
  }: {
    accessToken: string;
    procedure: ActionProcedure;
    input: unknown;
  }): Promise<unknown> {
    const response = await this.fetchImpl(`${this.baseUrl}${orpcPath({ procedure })}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ json: input }),
    });
    if (response.status === 401) throw new EmbedUnauthorizedError();
    const body: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      throw new ActionCallError({
        status: response.status,
        message:
          errorMessageFrom({ body }) ??
          `Checkstack ${procedure} failed: ${response.status} ${response.statusText}`,
      });
    }
    return unwrapJsonEnvelope({ body });
  }
}
