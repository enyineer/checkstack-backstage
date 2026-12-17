import type { BackstageCredentials } from '@backstage/backend-plugin-api';
import { createMockActionContext } from '@backstage/plugin-scaffolder-node-test-utils';
import type { ActionProcedure } from '@checkstack/backstage-plugin-common';

import { CheckstackActionError, type CheckstackCaller } from '../client';

/** Test helpers: an in-memory Checkstack behind the caller interface. */

export const RUNNER = {
  principal: { type: 'user', userEntityRef: 'user:default/alex' },
} as unknown as BackstageCredentials;

export interface FakeCheckstack extends CheckstackCaller {
  systems: Array<{ id: string; name: string; description?: string | null; metadata?: unknown }>;
  groups: Array<{ id: string; name: string }>;
  environments: Array<{ id: string; name: string }>;
  teams: Array<{ id: string; name: string }>;
  strategies: string[];
  memberships: Record<string, string[]>;
  systemEnvironments: Record<string, string[]>;
  links: Record<string, Array<{ id?: string; url: string; label?: string }>>;
  checks: Record<string, Array<{ configurationId: string; configurationName: string; enabled?: boolean }>>;
  /** The stored health check configurations, by id. */
  configs: Record<
    string,
    {
      id: string;
      name: string;
      strategyId: string;
      config: Record<string, unknown>;
      intervalSeconds: number;
      collectors?: Array<Record<string, unknown>>;
    }
  >;
  /** What the other plugins report for a system (counts of items), by system id. */
  related: Record<string, { slo?: number; incidents?: number; dependencies?: number; maintenances?: number }>;
  /** Every call, in order, with the credentials it was made with. */
  calls: Array<{ procedure: ActionProcedure; input: Record<string, unknown>; credentials: BackstageCredentials }>;
  /** The writes only. */
  writes: () => ActionProcedure[];
  /** Procedures that fail with this error. */
  failures: Partial<Record<ActionProcedure, CheckstackActionError>>;
}

const WRITES: ActionProcedure[] = [
  'catalog.addSystemLink',
  'catalog.addSystemToGroup',
  'catalog.createSystem',
  'catalog.deleteSystem',
  'catalog.removeSystemFromGroup',
  'catalog.removeSystemLink',
  'catalog.setSystemEnvironments',
  'catalog.updateSystem',
  'healthcheck.associateSystem',
  'healthcheck.createAndAssign',
  'healthcheck.deleteConfiguration',
  'healthcheck.disassociateSystem',
  'healthcheck.updateConfiguration',
];

let counter = 0;
const nextId = (prefix: string) => `${prefix}-${(counter += 1)}`;

export function fakeCheckstack(): FakeCheckstack {
  const state: FakeCheckstack = {
    systems: [],
    groups: [{ id: 'g-1', name: 'Backend services' }],
    environments: [{ id: 'e-1', name: 'production' }],
    teams: [{ id: 't-1', name: 'Payments' }],
    strategies: ['healthcheck-http.http', 'healthcheck-tcp.tcp'],
    configs: {},
    related: {},
    memberships: {},
    systemEnvironments: {},
    links: {},
    checks: {},
    calls: [],
    failures: {},
    writes: () => state.calls.map(call => call.procedure).filter(p => WRITES.includes(p)),
    async call({ credentials, procedure, input = {}, schema }) {
      state.calls.push({ procedure, input, credentials });
      const failure = state.failures[procedure];
      if (failure) throw failure;
      const answer = answerFor({ procedure, input });
      return schema.parse(answer);
    },
  };

  function answerFor({
    procedure,
    input,
  }: {
    procedure: ActionProcedure;
    input: Record<string, unknown>;
  }): unknown {
    const systemId = String(input.systemId ?? '');
    switch (procedure) {
      case 'catalog.listSystems':
        return {
          systems: state.systems.filter(system =>
            system.name.toLowerCase().includes(String(input.query ?? '').toLowerCase()),
          ),
        };
      case 'catalog.getSystem':
        // Checkstack answers null (not an error) for a missing or unreadable system.
        return state.systems.find(candidate => candidate.id === systemId) ?? null;
      case 'catalog.createSystem': {
        if (state.systems.some(system => system.name === input.name)) {
          throw new CheckstackActionError({
            code: 'checkstack-error',
            status: 409,
            message: `A system named "${String(input.name)}" already exists`,
          });
        }
        const system = {
          id: nextId('sys'),
          name: String(input.name),
          description: (input.description as string | undefined) ?? null,
          metadata: input.metadata ?? {},
        };
        state.systems.push(system);
        return system;
      }
      case 'auth.getTeams':
        return state.teams;
      case 'catalog.listGroups':
        return state.groups;
      case 'catalog.updateSystem': {
        const system = state.systems.find(candidate => candidate.id === input.id);
        if (!system) throw new Error('missing system');
        const data = input.data as { name?: string; description?: string; metadata?: Record<string, unknown> };
        if (data.name !== undefined && state.systems.some(other => other !== system && other.name === data.name)) {
          throw new CheckstackActionError({
            code: 'checkstack-error',
            status: 409,
            message: `A system named "${data.name}" already exists`,
          });
        }
        Object.assign(system, data);
        return system;
      }
      case 'catalog.deleteSystem':
        // Checkstack answers success for a system that is not there, and keeps the checks.
        state.systems = state.systems.filter(system => system.id !== input.id);
        delete state.checks[String(input.id)];
        delete state.memberships[String(input.id)];
        delete state.links[String(input.id)];
        return { success: true };
      case 'catalog.removeSystemFromGroup':
        state.memberships[systemId] = (state.memberships[systemId] ?? []).filter(id => id !== input.groupId);
        return { success: true };
      case 'catalog.removeSystemLink':
        state.links[systemId] = (state.links[systemId] ?? []).filter(link => link.id !== input.id);
        return { success: true };
      case 'slo.getObjectivesForSystem':
        return Array.from({ length: state.related[systemId]?.slo ?? 0 }, (_, i) => ({ id: `slo-${i}` }));
      case 'incident.getIncidentsForSystem':
        return Array.from({ length: state.related[systemId]?.incidents ?? 0 }, (_, i) => ({ id: `inc-${i}` }));
      case 'dependency.listSystemDependencies':
        return {
          dependencies: Array.from({ length: state.related[systemId]?.dependencies ?? 0 }, (_, i) => ({ id: `dep-${i}` })),
        };
      case 'maintenance.getMaintenancesForSystem':
        return Array.from({ length: state.related[systemId]?.maintenances ?? 0 }, (_, i) => ({ id: `mnt-${i}` }));
      case 'catalog.listEnvironments':
        return state.environments;
      case 'catalog.listSystemGroups':
        return (state.memberships[systemId] ?? []).map(id => ({
          id,
          name: state.groups.find(group => group.id === id)?.name ?? id,
        }));
      case 'catalog.addSystemToGroup':
        state.memberships[systemId] = [...(state.memberships[systemId] ?? []), String(input.groupId)];
        return {};
      case 'catalog.listSystemEnvironments':
        return (state.systemEnvironments[systemId] ?? []).map(id => ({
          id,
          name: state.environments.find(environment => environment.id === id)?.name ?? id,
        }));
      case 'catalog.setSystemEnvironments':
        state.systemEnvironments[systemId] = input.environmentIds as string[];
        return {};
      case 'catalog.listSystemLinks':
        return state.links[systemId] ?? [];
      case 'catalog.addSystemLink':
        state.links[systemId] = [
          ...(state.links[systemId] ?? []),
          { id: nextId('lnk'), url: String(input.url), label: input.label as string | undefined },
        ];
        return {};
      case 'healthcheck.getStrategies':
        return state.strategies.map(id => ({
          id,
          configSchema: {
            type: 'object',
            additionalProperties: false,
            properties:
              id === 'healthcheck-tcp.tcp'
                ? { timeout: { default: 30000 }, host: {}, port: {} }
                : { timeout: { default: 30000 }, authType: { default: 'none' } },
          },
        }));
      case 'healthcheck.getSystemAssociations':
        return (state.checks[systemId] ?? []).map(check => ({ enabled: true, ...check }));
      case 'healthcheck.getConfiguration':
        // Checkstack answers an empty body for a missing (or unreadable) check.
        return state.configs[String(input.id)] ?? {};
      case 'healthcheck.getConfigurationAssignments':
        return Object.entries(state.checks).flatMap(([id, list]) =>
          list
            .filter(check => check.configurationId === input.configurationId)
            .map(check => ({
              systemId: id,
              systemName: state.systems.find(system => system.id === id)?.name ?? id,
              enabled: check.enabled ?? true,
            })),
        );
      case 'healthcheck.updateConfiguration': {
        const stored = state.configs[String(input.id)];
        if (!stored) throw new CheckstackActionError({ code: 'checkstack-error', status: 404, message: 'Configuration not found' });
        Object.assign(stored, input.body);
        for (const list of Object.values(state.checks)) {
          for (const check of list) if (check.configurationId === stored.id) check.configurationName = stored.name;
        }
        return stored;
      }
      case 'healthcheck.associateSystem': {
        const body = input.body as { configurationId: string; enabled: boolean };
        const entry = (state.checks[systemId] ?? []).find(check => check.configurationId === body.configurationId);
        if (entry) entry.enabled = body.enabled;
        return {};
      }
      case 'healthcheck.deleteConfiguration':
        delete state.configs[String(input.id)];
        for (const [id, list] of Object.entries(state.checks)) {
          state.checks[id] = list.filter(check => check.configurationId !== input.id);
        }
        return {};
      case 'healthcheck.disassociateSystem':
        state.checks[systemId] = (state.checks[systemId] ?? []).filter(
          check => check.configurationId !== input.configurationId,
        );
        return {};
      case 'healthcheck.createAndAssign': {
        const configuration = input.configuration as {
          name: string;
          strategyId: string;
          config: Record<string, unknown>;
          intervalSeconds: number;
          collectors?: Array<Record<string, unknown>>;
        };
        const id = nextId('chk');
        state.configs[id] = {
          id,
          name: configuration.name,
          strategyId: configuration.strategyId,
          config: configuration.config,
          intervalSeconds: configuration.intervalSeconds,
          collectors: configuration.collectors,
        };
        state.checks[systemId] = [
          ...(state.checks[systemId] ?? []),
          { configurationId: id, configurationName: configuration.name },
        ];
        return { id, name: configuration.name, strategyId: configuration.strategyId };
      }
      default:
        throw new Error(`The fake Checkstack does not implement ${procedure}`);
    }
  }
  return state;
}

/** A mock action context that carries the runner's credentials and records outputs. */
export function actionContext<TInput extends Record<string, unknown>>({
  input,
  isDryRun,
  workspacePath,
}: {
  input: TInput;
  isDryRun?: boolean;
  workspacePath?: string;
}) {
  // The step's log lines, in order, for tests that assert what the run said.
  const logs: string[] = [];
  const logger: Record<string, unknown> = {
    info: (message: unknown) => logs.push(String(message)),
    warn: (message: unknown) => logs.push(String(message)),
    error: (message: unknown) => logs.push(String(message)),
    debug: () => undefined,
  };
  logger.child = () => logger;
  // The mock honours only some options; set the rest on the context itself.
  const ctx = Object.assign(
    createMockActionContext({
      input: input as never,
      logger,
      ...(workspacePath ? { workspacePath } : {}),
    } as never),
    { isDryRun, getInitiatorCredentials: async () => RUNNER },
  );
  // The mock records `ctx.output(name, value)` calls; `outputs()` reads them back as a map.
  const outputs = (): Record<string, unknown> =>
    Object.fromEntries(
      (ctx.output as unknown as jest.Mock).mock.calls as Array<[string, unknown]>,
    );
  return { ctx: ctx as never, outputs, logs };
}
