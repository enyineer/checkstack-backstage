import type { BackstageCredentials } from '@backstage/backend-plugin-api';
import { z } from 'zod';

import { CheckstackActionError, type CheckstackCaller } from './client';

/**
 * The Checkstack operations the actions are built from: each is one or two
 * allow-listed procedure calls with a validated result. The actions stay thin
 * and only decide what to do with the answers.
 */

const systemSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().nullish(),
  metadata: z.record(z.string(), z.unknown()).nullish(),
});
export type CheckstackSystem = z.infer<typeof systemSchema>;

const namedSchema = z.object({ id: z.string().min(1), name: z.string().min(1) });
type Named = z.infer<typeof namedSchema>;

const sameName = ({ a, b }: { a: string; b: string }): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

interface Ctx {
  caller: CheckstackCaller;
  credentials: BackstageCredentials;
}

/** Find a system by its exact (case-insensitive) name, or `undefined`. */
export async function findSystemByName({
  caller,
  credentials,
  name,
}: Ctx & { name: string }): Promise<CheckstackSystem | undefined> {
  const { systems } = await caller.call({
    credentials,
    procedure: 'catalog.listSystems',
    input: { query: name, limit: 100 },
    schema: z.object({ systems: z.array(systemSchema) }),
  });
  return systems.find(system => sameName({ a: system.name, b: name }));
}

export const systemNotFoundMessage = ({ systemId }: { systemId: string }): string =>
  `The Checkstack system ${systemId} was not found, or you may not read it.`;

/**
 * Read one system the runner may read, or `undefined`. Checkstack answers
 * `null` for a system that does not exist or that the caller may not read (it
 * never says which).
 */
export async function findSystemById({
  caller,
  credentials,
  systemId,
}: Ctx & { systemId: string }): Promise<CheckstackSystem | undefined> {
  try {
    const system = await caller.call({
      credentials,
      procedure: 'catalog.getSystem',
      input: { systemId },
      schema: systemSchema.nullable(),
    });
    return system ?? undefined;
  } catch (error) {
    // A malformed id is a validation error from Checkstack, not a denial.
    if (error instanceof CheckstackActionError && error.code === 'checkstack-error') {
      throw new CheckstackActionError({
        code: error.code,
        status: error.status,
        message: `${systemNotFoundMessage({ systemId })} (${error.message})`,
      });
    }
    throw error;
  }
}

/** Read one system the runner may read, or fail saying it is missing or unreadable. */
export async function getSystem({
  caller,
  credentials,
  systemId,
}: Ctx & { systemId: string }): Promise<CheckstackSystem> {
  const system = await findSystemById({ caller, credentials, systemId });
  if (!system) {
    throw new CheckstackActionError({
      code: 'checkstack-error',
      message: systemNotFoundMessage({ systemId }),
    });
  }
  return system;
}

export async function createSystem({
  caller,
  credentials,
  name,
  description,
  metadata,
  teamId,
}: Ctx & {
  name: string;
  description?: string;
  metadata?: Record<string, unknown>;
  teamId?: string;
}): Promise<CheckstackSystem> {
  return caller.call({
    credentials,
    procedure: 'catalog.createSystem',
    input: {
      name,
      ...(description === undefined ? {} : { description }),
      ...(metadata === undefined ? {} : { metadata }),
      ...(teamId === undefined ? {} : { teamId }),
    },
    schema: systemSchema,
  });
}

const pick = ({
  items,
  name,
  what,
}: {
  items: Named[];
  name: string;
  what: string;
}): Named => {
  const found = items.find(item => sameName({ a: item.name, b: name }));
  if (!found) {
    const known = items.map(item => `"${item.name}"`).join(', ');
    throw new CheckstackActionError({
      code: 'checkstack-error',
      message: `There is no Checkstack ${what} named "${name}" that you can see.${
        known ? ` Available: ${known}.` : ''
      }`,
    });
  }
  return found;
};

/** Resolve a team name to its id (the teams the runner can see). */
export async function resolveTeam({
  caller,
  credentials,
  team,
}: Ctx & { team: string }): Promise<Named> {
  const teams = await caller.call({
    credentials,
    procedure: 'auth.getTeams',
    schema: z.array(namedSchema),
  });
  return pick({ items: teams, name: team, what: 'team' });
}

/** Resolve a group name to its id. */
export async function resolveGroup({
  caller,
  credentials,
  group,
}: Ctx & { group: string }): Promise<Named> {
  const groups = await caller.call({
    credentials,
    procedure: 'catalog.listGroups',
    input: { query: group, limit: 100 },
    schema: z.array(namedSchema),
  });
  return pick({ items: groups, name: group, what: 'group' });
}

/** Resolve an environment name to its id. */
export async function resolveEnvironment({
  caller,
  credentials,
  environment,
}: Ctx & { environment: string }): Promise<Named> {
  const environments = await caller.call({
    credentials,
    procedure: 'catalog.listEnvironments',
    input: { query: environment, limit: 100 },
    schema: z.array(namedSchema),
  });
  return pick({ items: environments, name: environment, what: 'environment' });
}

/** Put a system in a group unless it already is. Returns whether it changed. */
export async function ensureInGroup({
  caller,
  credentials,
  systemId,
  groupId,
}: Ctx & { systemId: string; groupId: string }): Promise<boolean> {
  const groups = await caller.call({
    credentials,
    procedure: 'catalog.listSystemGroups',
    input: { systemId },
    schema: z.array(z.object({ id: z.string() })),
  });
  if (groups.some(group => group.id === groupId)) return false;
  await caller.call({
    credentials,
    procedure: 'catalog.addSystemToGroup',
    input: { systemId, groupId },
    schema: z.unknown(),
  });
  return true;
}

/** Add environments to a system, keeping the ones it has. Returns whether it changed. */
export async function ensureEnvironments({
  caller,
  credentials,
  systemId,
  environmentIds,
}: Ctx & { systemId: string; environmentIds: string[] }): Promise<boolean> {
  const current = await caller.call({
    credentials,
    procedure: 'catalog.listSystemEnvironments',
    input: { systemId },
    schema: z.array(z.object({ id: z.string() })),
  });
  const have = new Set(current.map(environment => environment.id));
  const missing = environmentIds.filter(id => !have.has(id));
  if (missing.length === 0) return false;
  await caller.call({
    credentials,
    procedure: 'catalog.setSystemEnvironments',
    input: { systemId, environmentIds: [...have, ...missing] },
    schema: z.unknown(),
  });
  return true;
}

/** Add a link to a system unless one with that URL exists. Returns whether it changed. */
export async function ensureLink({
  caller,
  credentials,
  systemId,
  url,
  label,
}: Ctx & { systemId: string; url: string; label?: string }): Promise<boolean> {
  const links = await caller.call({
    credentials,
    procedure: 'catalog.listSystemLinks',
    input: { systemId },
    schema: z.array(z.object({ url: z.string() })),
  });
  if (links.some(link => link.url === url)) return false;
  await caller.call({
    credentials,
    procedure: 'catalog.addSystemLink',
    input: { systemId, url, ...(label === undefined ? {} : { label }) },
    schema: z.unknown(),
  });
  return true;
}

const associationSchema = z.object({
  configurationId: z.string().min(1),
  configurationName: z.string(),
});

/** The health checks already assigned to a system. */
export async function listSystemChecks({
  caller,
  credentials,
  systemId,
}: Ctx & { systemId: string }): Promise<Array<z.infer<typeof associationSchema>>> {
  return caller.call({
    credentials,
    procedure: 'healthcheck.getSystemAssociations',
    input: { systemId },
    schema: z.array(associationSchema),
  });
}

const createdCheckSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  strategyId: z.string(),
});

export async function createAndAssignCheck({
  caller,
  credentials,
  systemId,
  configuration,
  enabled,
}: Ctx & {
  systemId: string;
  configuration: Record<string, unknown>;
  enabled: boolean;
}): Promise<z.infer<typeof createdCheckSchema>> {
  return caller.call({
    credentials,
    procedure: 'healthcheck.createAndAssign',
    input: { configuration, systemId, enabled },
    schema: createdCheckSchema,
  });
}

// ---------------------------------------------------------------------------
// Reads and writes the update, delete and detach actions are built from.
// ---------------------------------------------------------------------------

const groupMembershipSchema = z.array(namedSchema);

/** The groups a system is in (id and name). */
export async function listSystemGroups({
  caller,
  credentials,
  systemId,
}: Ctx & { systemId: string }): Promise<Named[]> {
  return caller.call({
    credentials,
    procedure: 'catalog.listSystemGroups',
    input: { systemId },
    schema: groupMembershipSchema,
  });
}

/** The environments a system is attached to (id and name). */
export async function listSystemEnvironments({
  caller,
  credentials,
  systemId,
}: Ctx & { systemId: string }): Promise<Named[]> {
  return caller.call({
    credentials,
    procedure: 'catalog.listSystemEnvironments',
    input: { systemId },
    schema: z.array(namedSchema),
  });
}

const linkSchema = z.object({
  id: z.string().min(1),
  url: z.string(),
  label: z.string().nullish(),
});
export type CheckstackLink = z.infer<typeof linkSchema>;

/** The links on a system. */
export async function listSystemLinks({
  caller,
  credentials,
  systemId,
}: Ctx & { systemId: string }): Promise<CheckstackLink[]> {
  return caller.call({
    credentials,
    procedure: 'catalog.listSystemLinks',
    input: { systemId },
    schema: z.array(linkSchema),
  });
}

/** Change a system's name, description or metadata (only the keys given). */
export async function updateSystemFields({
  caller,
  credentials,
  systemId,
  data,
}: Ctx & {
  systemId: string;
  data: { name?: string; description?: string; metadata?: Record<string, unknown> };
}): Promise<CheckstackSystem> {
  return caller.call({
    credentials,
    procedure: 'catalog.updateSystem',
    input: { id: systemId, data },
    schema: systemSchema,
  });
}

/** Delete a system. Checkstack answers success even for one that is gone. */
export async function deleteSystemById({
  caller,
  credentials,
  systemId,
}: Ctx & { systemId: string }): Promise<void> {
  await caller.call({
    credentials,
    procedure: 'catalog.deleteSystem',
    input: { id: systemId },
    schema: z.unknown(),
  });
}

export async function removeFromGroup({
  caller,
  credentials,
  systemId,
  groupId,
}: Ctx & { systemId: string; groupId: string }): Promise<void> {
  await caller.call({
    credentials,
    procedure: 'catalog.removeSystemFromGroup',
    input: { systemId, groupId },
    schema: z.unknown(),
  });
}

/** Replace the whole set of environments of a system. */
export async function setEnvironments({
  caller,
  credentials,
  systemId,
  environmentIds,
}: Ctx & { systemId: string; environmentIds: string[] }): Promise<void> {
  await caller.call({
    credentials,
    procedure: 'catalog.setSystemEnvironments',
    input: { systemId, environmentIds },
    schema: z.unknown(),
  });
}

export async function addLink({
  caller,
  credentials,
  systemId,
  url,
  label,
}: Ctx & { systemId: string; url: string; label?: string }): Promise<void> {
  await caller.call({
    credentials,
    procedure: 'catalog.addSystemLink',
    input: { systemId, url, ...(label === undefined ? {} : { label }) },
    schema: z.unknown(),
  });
}

export async function removeLink({
  caller,
  credentials,
  systemId,
  linkId,
}: Ctx & { systemId: string; linkId: string }): Promise<void> {
  await caller.call({
    credentials,
    procedure: 'catalog.removeSystemLink',
    input: { id: linkId, systemId },
    schema: z.unknown(),
  });
}

/**
 * What a system carries that other plugins own, as counts, for a dry run of a
 * delete. Each read is best effort: the plugin may be absent or the runner may
 * not read it, which only means the count is unknown (`undefined`).
 */
export interface SystemDependents {
  healthChecks: Array<{ id: string; name: string }>;
  links: number;
  groups: number;
  environments: number;
  sloObjectives?: number;
  incidents?: number;
  dependencies?: number;
  maintenances?: number;
}

const countOf = (value: unknown, key?: string): number | undefined => {
  const list = key && value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : value;
  return Array.isArray(list) ? list.length : undefined;
};

export async function listSystemDependents({
  caller,
  credentials,
  systemId,
}: Ctx & { systemId: string }): Promise<SystemDependents> {
  const unknownList = async ({
    procedure,
    key,
  }: {
    procedure: 'slo.getObjectivesForSystem' | 'incident.getIncidentsForSystem' | 'dependency.listSystemDependencies' | 'maintenance.getMaintenancesForSystem';
    key?: string;
  }): Promise<number | undefined> => {
    try {
      return countOf(await caller.call({ credentials, procedure, input: { systemId }, schema: z.unknown() }), key);
    } catch {
      return undefined;
    }
  };
  const [checks, links, groups, environments, sloObjectives, incidents, dependencies, maintenances] =
    await Promise.all([
      listSystemChecks({ caller, credentials, systemId }),
      listSystemLinks({ caller, credentials, systemId }),
      listSystemGroups({ caller, credentials, systemId }),
      listSystemEnvironments({ caller, credentials, systemId }),
      unknownList({ procedure: 'slo.getObjectivesForSystem' }),
      unknownList({ procedure: 'incident.getIncidentsForSystem' }),
      unknownList({ procedure: 'dependency.listSystemDependencies', key: 'dependencies' }),
      unknownList({ procedure: 'maintenance.getMaintenancesForSystem' }),
    ]);
  return {
    healthChecks: checks.map(check => ({ id: check.configurationId, name: check.configurationName })),
    links: links.length,
    groups: groups.length,
    environments: environments.length,
    sloObjectives,
    incidents,
    dependencies,
    maintenances,
  };
}

/** A sentence that says what deleting a system takes with it, for logs and errors. */
export function describeDependents({ dependents }: { dependents: SystemDependents }): string {
  const parts: string[] = [];
  const count = (n: number | undefined, what: string) => {
    if (n) parts.push(`${n} ${what}`);
  };
  count(dependents.links, 'link(s)');
  count(dependents.groups, 'group membership(s)');
  count(dependents.environments, 'environment attachment(s)');
  count(dependents.sloObjectives, 'SLO objective(s) (deleted with the system)');
  count(dependents.dependencies, 'dependency link(s) to other systems (deleted with the system)');
  count(dependents.incidents, 'incident(s) (kept, the system is removed from them)');
  count(dependents.maintenances, 'maintenance window(s)');
  if (dependents.healthChecks.length > 0) {
    parts.push(
      `${dependents.healthChecks.length} health check assignment(s) (${dependents.healthChecks
        .map(check => `"${check.name}"`)
        .join(', ')}; the checks themselves are kept, unassigned)`,
    );
  }
  return parts.length > 0 ? parts.join(', ') : 'nothing else';
}

// --- Health checks ---------------------------------------------------------

/** The strategies Checkstack knows, with the config fields each accepts. */
export interface CheckstackStrategy {
  id: string;
  /** The config field names, when the strategy refuses unknown fields. */
  fields?: string[];
  /** The fields that have a default (Checkstack fills them in on save). */
  defaults: string[];
}

export async function listStrategies({ caller, credentials }: Ctx): Promise<CheckstackStrategy[]> {
  const strategies = await caller.call({
    credentials,
    procedure: 'healthcheck.getStrategies',
    schema: z.array(
      z.object({
        id: z.string(),
        configSchema: z
          .object({
            properties: z.record(z.string(), z.object({ default: z.unknown().optional() }).passthrough()).optional(),
            additionalProperties: z.unknown().optional(),
          })
          .passthrough()
          .optional(),
      }),
    ),
  });
  return strategies.map(strategy => {
    const properties = strategy.configSchema?.properties;
    return {
      id: strategy.id,
      fields:
        properties && strategy.configSchema?.additionalProperties === false
          ? Object.keys(properties)
          : undefined,
      defaults: Object.entries(properties ?? {})
        .filter(([, schema]) => 'default' in schema)
        .map(([key]) => key),
    };
  });
}

const collectorEntrySchema = z
  .object({ id: z.string(), collectorId: z.string(), config: z.record(z.string(), z.unknown()) })
  .passthrough();
export type CheckstackCollectorEntry = z.infer<typeof collectorEntrySchema>;

const checkConfigurationSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  strategyId: z.string(),
  config: z.record(z.string(), z.unknown()),
  intervalSeconds: z.number(),
  collectors: z.array(collectorEntrySchema).optional(),
});
export type CheckstackCheck = z.infer<typeof checkConfigurationSchema>;

/**
 * Read one health check, or `undefined`. Checkstack answers an empty body for a
 * check that does not exist or that the runner may not read.
 */
export async function findCheckById({
  caller,
  credentials,
  healthCheckId,
}: Ctx & { healthCheckId: string }): Promise<CheckstackCheck | undefined> {
  const answer = await caller.call({
    credentials,
    procedure: 'healthcheck.getConfiguration',
    input: { id: healthCheckId },
    schema: z.unknown(),
  });
  const parsed = checkConfigurationSchema.safeParse(answer);
  if (parsed.success) return parsed.data;
  const empty =
    answer === undefined ||
    answer === null ||
    (typeof answer === 'object' && Object.keys(answer as object).length === 0);
  if (empty) return undefined;
  throw new CheckstackActionError({
    code: 'unexpected-response',
    message: `Checkstack healthcheck.getConfiguration answered something this plugin does not understand: ${parsed.error.message}`,
  });
}

export const checkNotFoundMessage = ({ healthCheckId }: { healthCheckId: string }): string =>
  `The Checkstack health check ${healthCheckId} was not found, or you may not read it.`;

const assignmentSchema = z.object({
  systemId: z.string().min(1),
  systemName: z.string(),
  enabled: z.boolean(),
});
export type CheckstackAssignment = z.infer<typeof assignmentSchema>;

/** The systems a check is assigned to. */
export async function listCheckAssignments({
  caller,
  credentials,
  healthCheckId,
}: Ctx & { healthCheckId: string }): Promise<CheckstackAssignment[]> {
  return caller.call({
    credentials,
    procedure: 'healthcheck.getConfigurationAssignments',
    input: { configurationId: healthCheckId },
    schema: z.array(assignmentSchema),
  });
}

export async function updateCheck({
  caller,
  credentials,
  healthCheckId,
  body,
}: Ctx & { healthCheckId: string; body: Record<string, unknown> }): Promise<void> {
  await caller.call({
    credentials,
    procedure: 'healthcheck.updateConfiguration',
    input: { id: healthCheckId, body },
    schema: z.unknown(),
  });
}

/** Turn the check on or off on one system. Checkstack keeps the other settings of the assignment. */
export async function setCheckEnabled({
  caller,
  credentials,
  systemId,
  healthCheckId,
  enabled,
}: Ctx & { systemId: string; healthCheckId: string; enabled: boolean }): Promise<void> {
  await caller.call({
    credentials,
    procedure: 'healthcheck.associateSystem',
    input: { systemId, body: { configurationId: healthCheckId, enabled } },
    schema: z.unknown(),
  });
}

export async function deleteCheck({
  caller,
  credentials,
  healthCheckId,
}: Ctx & { healthCheckId: string }): Promise<void> {
  await caller.call({
    credentials,
    procedure: 'healthcheck.deleteConfiguration',
    input: { id: healthCheckId },
    schema: z.unknown(),
  });
}

export async function detachCheck({
  caller,
  credentials,
  systemId,
  healthCheckId,
}: Ctx & { systemId: string; healthCheckId: string }): Promise<void> {
  await caller.call({
    credentials,
    procedure: 'healthcheck.disassociateSystem',
    input: { systemId, configurationId: healthCheckId },
    schema: z.unknown(),
  });
}
