import { randomUUID } from 'node:crypto';

import type { CheckstackCollectorEntry, CheckstackStrategy } from '../checkstack';
import { CheckstackActionError } from '../client';

/**
 * Health check configuration helpers shared by `healthcheck:create` and
 * `healthcheck:update`.
 */

/** Fail for a strategy Checkstack does not list, naming the valid ids. */
export function assertStrategy({
  strategyId,
  strategies,
}: {
  strategyId: string;
  strategies: CheckstackStrategy[];
}): CheckstackStrategy {
  const found = strategies.find(strategy => strategy.id === strategyId);
  if (found) return found;
  throw new CheckstackActionError({
    code: 'checkstack-error',
    message: `Unknown health-check strategy "${strategyId}". Available: ${strategies.map(s => s.id).join(', ')}.`,
  });
}

/**
 * Fail for a strategy `config` field the strategy does not have. Checkstack
 * silently DROPS such fields when it saves a check (the check would be created
 * without them), so the step says so instead of reporting success. Strategy
 * config is small (a timeout, auth, a host and port); what a check requests
 * (an HTTP URL, a query) belongs to a collector.
 */
export function assertStrategyFields({
  strategy,
  config,
}: {
  strategy: CheckstackStrategy;
  config: Record<string, unknown>;
}): void {
  if (!strategy.fields) return;
  const unknown = Object.keys(config).filter(key => !strategy.fields?.includes(key));
  if (unknown.length === 0) return;
  throw new CheckstackActionError({
    code: 'checkstack-error',
    message: `The "${strategy.id}" strategy has no config field ${unknown.map(key => `"${key}"`).join(', ')} (Checkstack would drop it). Its fields: ${strategy.fields.join(', ')}. What a check requests, such as an HTTP URL, is set on a collector in \`collectors\`.`,
  });
}

/**
 * Give every collector entry an `id` (Checkstack needs one per entry). An entry
 * that has none takes the id of the stored entry at the same position with the
 * same collector, so running a step again keeps ids stable, and gets a new
 * UUID otherwise.
 */
export function withCollectorIds({
  collectors,
  stored = [],
}: {
  collectors: Array<Record<string, unknown>>;
  stored?: CheckstackCollectorEntry[];
}): Array<Record<string, unknown>> {
  return collectors.map((entry, index) => {
    if (typeof entry.id === 'string' && entry.id.length > 0) return entry;
    const previous = stored[index];
    const reuse = previous && previous.collectorId === entry.collectorId;
    return { ...entry, id: reuse ? previous.id : randomUUID() };
  });
}

/**
 * Whether every value of `desired` is already in `actual` (extra keys in
 * `actual`, such as the defaults Checkstack fills in, are fine). Arrays must
 * match in length and element by element.
 */
export function isSubset({ desired, actual }: { desired: unknown; actual: unknown }): boolean {
  if (Array.isArray(desired)) {
    return (
      Array.isArray(actual) &&
      desired.length === actual.length &&
      desired.every((item, index) => isSubset({ desired: item, actual: actual[index] }))
    );
  }
  if (desired !== null && typeof desired === 'object') {
    if (actual === null || typeof actual !== 'object' || Array.isArray(actual)) return false;
    return Object.entries(desired as Record<string, unknown>).every(([key, value]) =>
      isSubset({ desired: value, actual: (actual as Record<string, unknown>)[key] }),
    );
  }
  return desired === actual;
}

/** Order-independent equality of two flat string lists. */
export const sameSet = ({ a, b }: { a: string[]; b: string[] }): boolean =>
  a.length === b.length && a.every(item => b.includes(item));
