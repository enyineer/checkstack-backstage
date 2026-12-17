/**
 * The environment the live contract suite reads.
 *
 * The suite runs against a REAL Checkstack (the release-candidate image in CI,
 * a local instance for development). It is inert unless `CHECKSTACK_LIVE_URL` is
 * set, so the normal `yarn test` stays hermetic; `yarn test:live` and the drift
 * workflow set it. See `scripts/live/README.md`.
 */

export interface LiveEnv {
  /** The Checkstack base URL, e.g. `http://localhost:3140`. */
  baseUrl: string;
  /** The first admin (created by onboarding when the instance is fresh). */
  adminEmail: string;
  adminPassword: string;
  /**
   * The host name the Checkstack under test reaches this machine by. Checkstack
   * refuses loopback egress, so the stub Backstage catalog is addressed through
   * this (the docker host alias in CI and locally).
   */
  fixtureHost: string;
  /** The port the stub Backstage catalog listens on (0 = pick a free one). */
  fixturePort: number;
  /** The Backstage backend URL the OAuth redirect points at (loopback is allowed for DCR). */
  redirectBase: string;
}

/** The live environment, or `undefined` when the suite is not enabled. */
export function readLiveEnv(): LiveEnv | undefined {
  const baseUrl = process.env.CHECKSTACK_LIVE_URL?.replace(/\/$/, '');
  if (!baseUrl) return undefined;
  return {
    baseUrl,
    adminEmail: process.env.CHECKSTACK_LIVE_ADMIN_EMAIL ?? 'admin@contract.test',
    adminPassword:
      process.env.CHECKSTACK_LIVE_ADMIN_PASSWORD ?? 'Contract-Admin-2026!x',
    fixtureHost: process.env.CHECKSTACK_LIVE_FIXTURE_HOST ?? 'host.docker.internal',
    fixturePort: Number(process.env.CHECKSTACK_LIVE_FIXTURE_PORT ?? '0'),
    redirectBase:
      process.env.CHECKSTACK_LIVE_REDIRECT_BASE ?? 'http://localhost:17117',
  };
}

/**
 * The environment, or inert placeholder values when the suite is not enabled.
 * A skipped `describe` still evaluates its body, so the suites read this instead
 * of an optional value; nothing in a skipped suite touches the network.
 */
export const liveEnv: LiveEnv = readLiveEnv() ?? {
  baseUrl: 'http://checkstack-live.invalid',
  adminEmail: 'unused@contract.test',
  adminPassword: 'unused',
  fixtureHost: 'host.docker.internal',
  fixturePort: 0,
  redirectBase: 'http://localhost:17117',
};

/** `describe` when the live suite is enabled, `describe.skip` otherwise. */
export const describeLive: typeof describe = readLiveEnv() ? describe : describe.skip;
