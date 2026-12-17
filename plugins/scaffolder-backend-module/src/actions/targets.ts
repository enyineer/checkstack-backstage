import {
  checkNotFoundMessage,
  findCheckById,
  findSystemById,
  findSystemByName,
  listSystemChecks,
  systemNotFoundMessage,
  type CheckstackCheck,
  type CheckstackSystem,
} from '../checkstack';
import { CheckstackActionError, type CheckstackCaller } from '../client';
import type { BackstageCredentials } from '@backstage/backend-plugin-api';

/**
 * How the update, delete and detach actions find what a step names. They only
 * ever act on the one thing the input names: a system by id (or exact name), a
 * health check by id (or by name on a named system). Nothing is guessed.
 */

export type IfMissing = 'fail' | 'skip';

const fail = (message: string): never => {
  throw new CheckstackActionError({ code: 'checkstack-error', message });
};

/** `confirm` is mandatory for every destructive action, checked before any Checkstack call. */
export function assertConfirmed({ confirm, action, what }: { confirm?: boolean; action: string; what: string }): void {
  if (confirm === true) return;
  fail(
    `${action} deletes ${what} and cannot be undone, so it needs \`confirm: true\`. Nothing was changed.`,
  );
}

interface Ctx {
  caller: CheckstackCaller;
  credentials: BackstageCredentials;
}

/**
 * The system a step names: `systemId`, or `byName: true` with the exact `name`.
 * Returns `undefined` for a system that is not there when `ifMissing` is
 * `skip`; fails otherwise.
 */
export async function resolveSystemTarget({
  caller,
  credentials,
  systemId,
  byName,
  name,
  ifMissing,
}: Ctx & {
  systemId?: string;
  byName?: boolean;
  name?: string;
  ifMissing: IfMissing;
}): Promise<CheckstackSystem | undefined> {
  if (!byName && name) fail('`name` is the lookup name and needs `byName: true`.');
  if (systemId && (byName || name)) {
    fail('Name the system either by `systemId` or by `byName: true` with `name`, not both.');
  }
  if (!systemId) {
    if (!byName) fail('Say which system: set `systemId`, or `byName: true` with the system `name`.');
    if (!name) fail('`byName: true` needs the system `name` to look up.');
  }

  const system = systemId
    ? await findSystemById({ caller, credentials, systemId })
    : await findSystemByName({ caller, credentials, name: name as string });
  if (system) return system;
  if (ifMissing === 'skip') return undefined;
  throw new CheckstackActionError({
    code: 'checkstack-error',
    message: systemId
      ? systemNotFoundMessage({ systemId })
      : `There is no Checkstack system named "${name}" that you can read.`,
  });
}

export interface CheckTarget {
  check: CheckstackCheck;
  /** The system the step named, when it named one. */
  system?: CheckstackSystem;
}

/**
 * The health check a step names: `healthCheckId` (with an optional `systemId`
 * that scopes the step to that system), or `systemId` with the check `name` on
 * it. Returns `undefined` when it is not there and `ifMissing` is `skip`.
 */
export async function resolveCheckTarget({
  caller,
  credentials,
  healthCheckId,
  systemId,
  name,
  ifMissing,
}: Ctx & {
  healthCheckId?: string;
  systemId?: string;
  name?: string;
  ifMissing: IfMissing;
}): Promise<CheckTarget | undefined> {
  if (healthCheckId && name) {
    fail('Name the check either by `healthCheckId`, or by `systemId` with `name`, not both.');
  }
  if (!healthCheckId) {
    if (!systemId || !name) {
      fail('Say which health check: set `healthCheckId`, or `systemId` with the check `name` on it.');
    }
  }

  let system: CheckstackSystem | undefined;
  if (systemId) {
    system = await findSystemById({ caller, credentials, systemId });
    if (!system) {
      if (ifMissing === 'skip') return undefined;
      return fail(systemNotFoundMessage({ systemId }));
    }
  }

  let id = healthCheckId;
  if (!id) {
    const wanted = (name as string).trim().toLowerCase();
    const match = (await listSystemChecks({ caller, credentials, systemId: system!.id })).find(
      check => check.configurationName.trim().toLowerCase() === wanted,
    );
    if (!match) {
      if (ifMissing === 'skip') return undefined;
      return fail(`The Checkstack system "${system!.name}" has no health check named "${name}".`);
    }
    id = match.configurationId;
  }

  const check = await findCheckById({ caller, credentials, healthCheckId: id });
  if (!check) {
    if (ifMissing === 'skip') return undefined;
    return fail(checkNotFoundMessage({ healthCheckId: id }));
  }
  return { check, system };
}
