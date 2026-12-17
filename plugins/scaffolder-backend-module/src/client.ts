import type {
  AuthService,
  BackstageCredentials,
  DiscoveryService,
} from '@backstage/backend-plugin-api';
import {
  ACTIONS_CALL_PATH,
  actionErrorSchema,
  type ActionProcedure,
} from '@checkstack/backstage-plugin-common';
import type { z } from 'zod';

/**
 * The client of the Checkstack scaffolder actions.
 *
 * It never holds a Checkstack token. Each call asks the Checkstack backend
 * plugin to make one allow-listed Checkstack call on behalf of the template
 * runner: the request carries a Backstage on-behalf-of token for the runner, and
 * the backend plugin uses the runner's own stored Checkstack token. A runner
 * without a connection, or a template run with no signed-in user, fails with a
 * message that says what to do. There is no service identity and no fallback.
 */

/** A Checkstack call that failed, with the message a template author needs. */
export class CheckstackActionError extends Error {
  readonly code: string;
  readonly status?: number;
  constructor({
    code,
    message,
    status,
  }: {
    code: string;
    message: string;
    status?: number;
  }) {
    super(message);
    this.name = 'CheckstackActionError';
    this.code = code;
    this.status = status;
  }
}

export interface CheckstackCaller {
  /**
   * Call one allow-listed Checkstack procedure as the template runner and
   * validate its output with `schema`.
   */
  call<TOutput>(options: {
    credentials: BackstageCredentials;
    procedure: ActionProcedure;
    input?: Record<string, unknown>;
    schema: z.ZodType<TOutput>;
  }): Promise<TOutput>;
}

export class CheckstackActionsClient implements CheckstackCaller {
  private readonly auth: AuthService;
  private readonly discovery: DiscoveryService;
  private readonly fetchImpl: typeof fetch;

  constructor({
    auth,
    discovery,
    fetchImpl = fetch,
  }: {
    auth: AuthService;
    discovery: DiscoveryService;
    fetchImpl?: typeof fetch;
  }) {
    this.auth = auth;
    this.discovery = discovery;
    this.fetchImpl = fetchImpl;
  }

  async call<TOutput>({
    credentials,
    procedure,
    input = {},
    schema,
  }: {
    credentials: BackstageCredentials;
    procedure: ActionProcedure;
    input?: Record<string, unknown>;
    schema: z.ZodType<TOutput>;
  }): Promise<TOutput> {
    const { token } = await this.auth.getPluginRequestToken({
      onBehalfOf: credentials,
      targetPluginId: 'checkstack',
    });
    const baseUrl = await this.discovery.getBaseUrl('checkstack');
    let response: Response;
    try {
      response = await this.fetchImpl(`${baseUrl}${ACTIONS_CALL_PATH}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ procedure, input }),
      });
    } catch (error) {
      throw new CheckstackActionError({
        code: 'unreachable',
        message: `The Checkstack backend plugin is not reachable (${String(error)}). Is @checkstack/backstage-plugin-backend installed?`,
      });
    }
    const body: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const parsed = actionErrorSchema.safeParse(body);
      if (parsed.success) {
        throw new CheckstackActionError({
          code: parsed.data.code,
          status: parsed.data.status,
          message: parsed.data.message,
        });
      }
      throw new CheckstackActionError({
        code: 'unreachable',
        message: `The Checkstack backend plugin answered ${response.status} ${response.statusText}. Is @checkstack/backstage-plugin-backend (a version with the scaffolder route) installed?`,
        status: response.status,
      });
    }
    const output = (body as { output?: unknown } | undefined)?.output;
    const result = schema.safeParse(output);
    if (!result.success) {
      throw new CheckstackActionError({
        code: 'unexpected-response',
        message: `Checkstack ${procedure} answered something this plugin does not understand: ${result.error.message}`,
      });
    }
    return result.data;
  }
}
