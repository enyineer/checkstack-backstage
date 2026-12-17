import { stringify } from 'yaml';

import type { CheckstackCaller } from '../client';

/** What every action needs: the caller and the Checkstack base URL for links. */
export interface ActionDeps {
  caller: CheckstackCaller;
  /** `checkstack.baseUrl`, without a trailing slash. */
  baseUrl: string;
}

/** The deep link to a system in Checkstack. */
export const systemUrl = ({
  baseUrl,
  systemId,
}: {
  baseUrl: string;
  systemId: string;
}): string => `${baseUrl}/systems/${systemId}`;

/**
 * The id a dry run returns for a system that does not exist yet, so later steps
 * of the template can still be previewed. It is not a real system.
 */
export const DRY_RUN_SYSTEM_ID = '00000000-0000-4000-8000-000000000000';

/** One entry of an action's `examples`, as a YAML template step. */
export const example = ({
  description,
  action,
  input,
  id = 'checkstack',
}: {
  description: string;
  action: string;
  input: Record<string, unknown>;
  id?: string;
}): { description: string; example: string } => ({
  description,
  example: stringify({ steps: [{ id, action, name: description, input }] }),
});
