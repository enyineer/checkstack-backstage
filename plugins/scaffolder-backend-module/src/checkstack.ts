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

/**
 * Read one system the runner may read. Checkstack answers `null` for a system
 * that does not exist or that the caller may not read (it never says which), so
 * the error says both.
 */
export async function getSystem({
  caller,
  credentials,
  systemId,
}: Ctx & { systemId: string }): Promise<CheckstackSystem> {
  const notFound = new CheckstackActionError({
    code: 'checkstack-error',
    message: `The Checkstack system ${systemId} was not found, or you may not read it.`,
  });
  try {
    const system = await caller.call({
      credentials,
      procedure: 'catalog.getSystem',
      input: { systemId },
      schema: systemSchema.nullable(),
    });
    if (!system) throw notFound;
    return system;
  } catch (error) {
    // A malformed id is a validation error from Checkstack, not a denial.
    if (error instanceof CheckstackActionError && error.code === 'checkstack-error' && error !== notFound) {
      throw new CheckstackActionError({
        code: error.code,
        status: error.status,
        message: `${notFound.message} (${error.message})`,
      });
    }
    throw error;
  }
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

/** The ids of the health-check strategies Checkstack knows. */
export async function listStrategyIds({
  caller,
  credentials,
}: Ctx): Promise<string[]> {
  const strategies = await caller.call({
    credentials,
    procedure: 'healthcheck.getStrategies',
    schema: z.array(z.object({ id: z.string() })),
  });
  return strategies.map(strategy => strategy.id);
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
