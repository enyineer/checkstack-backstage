/**
 * A minimal admin client for the Checkstack under test.
 *
 * Checkstack serves every procedure at `/api/<plugin>/<procedure>` over oRPC's
 * RPC wire protocol (`{ json, meta? }`); the admin is signed in with a session
 * cookie. Used only to SET UP the instance (onboarding, DCR on, fixtures) and to
 * read the live API description, never as the plugin under test.
 */
export class CheckstackAdmin {
  private cookie = '';

  constructor(private readonly options: { baseUrl: string }) {}

  get baseUrl(): string {
    return this.options.baseUrl;
  }

  /** Create the first admin on a fresh instance (a no-op when users exist). */
  async ensureAdmin({
    email,
    password,
  }: {
    email: string;
    password: string;
  }): Promise<void> {
    const status = (await this.rawCall({
      plugin: 'auth',
      procedure: 'getOnboardingStatus',
      input: {},
      anonymous: true,
    })) as { needsOnboarding: boolean };
    if (status.needsOnboarding) {
      await this.rawCall({
        plugin: 'auth',
        procedure: 'completeOnboarding',
        input: { name: 'Contract Admin', email, password },
        anonymous: true,
      });
    }
    await this.signIn({ email, password });
  }

  async signIn({
    email,
    password,
  }: {
    email: string;
    password: string;
  }): Promise<void> {
    // Checkstack rate-limits sign-ins, and every live suite signs in once: wait
    // out the window (Retry-After, else a few seconds) instead of failing.
    let response: Response;
    for (let attempt = 0; ; attempt += 1) {
      response = await fetch(`${this.baseUrl}/api/auth/sign-in/email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: this.baseUrl },
        body: JSON.stringify({ email, password }),
      });
      if (response.status !== 429 || attempt >= 8) break;
      const retryAfter = Number(response.headers.get('retry-after'));
      const seconds = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 8;
      await new Promise(resolve => setTimeout(resolve, Math.min(seconds, 30) * 1000));
    }
    if (!response.ok) {
      throw new Error(`Checkstack admin sign-in failed: HTTP ${response.status}`);
    }
    this.cookie = response.headers
      .getSetCookie()
      .map(value => value.split(';')[0])
      .join('; ');
  }

  /**
   * Turn on the OAuth surface the plugin needs: the MCP OAuth server with
   * Dynamic Client Registration. The discovery document is not served until
   * this is on, so every suite that reads OAuth state calls it first.
   */
  async enableOAuth(): Promise<void> {
    await this.call({
      plugin: 'auth',
      procedure: 'setMcpOAuthSettings',
      input: {
        enabled: true,
        writeTools: 'all',
        allowDynamicClientRegistration: true,
        dcrRateLimitMax: 1000,
        dcrRateLimitWindowSeconds: 3600,
        accessTokenTtlSeconds: 3600,
        refreshTokenTtlSeconds: 2_592_000,
      },
    });
  }

  /** Open or close self-registration (off by default on a new Checkstack). */
  async setRegistration({
    allowRegistration,
  }: {
    allowRegistration: boolean;
  }): Promise<void> {
    await this.call({
      plugin: 'auth',
      procedure: 'setRegistrationStatus',
      input: { allowRegistration },
    });
  }

  /** The session cookie, for the headless OAuth consent. */
  get sessionCookie(): string {
    return this.cookie;
  }

  /** Call a procedure as the admin and return its `json` output. */
  async call<T = unknown>({
    plugin,
    procedure,
    input = {},
    meta,
  }: {
    plugin: string;
    procedure: string;
    input?: unknown;
    /** oRPC `meta` for non-JSON values (dates), e.g. `[[1, 'startAt']]`. */
    meta?: unknown;
  }): Promise<T> {
    return (await this.rawCall({ plugin, procedure, input, meta })) as T;
  }

  private async rawCall({
    plugin,
    procedure,
    input,
    meta,
    anonymous = false,
  }: {
    plugin: string;
    procedure: string;
    input: unknown;
    meta?: unknown;
    anonymous?: boolean;
  }): Promise<unknown> {
    const response = await fetch(`${this.baseUrl}/api/${plugin}/${procedure}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: this.baseUrl,
        ...(anonymous ? {} : { cookie: this.cookie }),
      },
      body: JSON.stringify({ json: input, ...(meta ? { meta } : {}) }),
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(
        `${plugin}.${procedure} failed: HTTP ${response.status} ${text.slice(0, 500)}`,
      );
    }
    return (JSON.parse(text) as { json: unknown }).json;
  }
}

/** Poll until `check` returns a value (not undefined) or the deadline passes. */
export async function waitFor<T>({
  what,
  check,
  timeoutMs = 60_000,
  intervalMs = 1_000,
}: {
  what: string;
  check: () => Promise<T | undefined>;
  timeoutMs?: number;
  intervalMs?: number;
}): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value !== undefined) return value;
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolve => setTimeout(resolve, intervalMs));
  }
  throw new Error(
    `Timed out waiting for ${what}${lastError ? `: ${String(lastError)}` : ''}`,
  );
}
