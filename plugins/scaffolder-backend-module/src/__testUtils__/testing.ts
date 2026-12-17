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
  links: Record<string, Array<{ url: string; label?: string }>>;
  checks: Record<string, Array<{ configurationId: string; configurationName: string }>>;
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
  'catalog.setSystemEnvironments',
  'healthcheck.createAndAssign',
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
      case 'catalog.getSystem': {
        const system = state.systems.find(candidate => candidate.id === systemId);
        if (!system) {
          throw new CheckstackActionError({
            code: 'checkstack-error',
            status: 404,
            message: 'System not found',
          });
        }
        return system;
      }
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
      case 'catalog.listEnvironments':
        return state.environments;
      case 'catalog.listSystemGroups':
        return (state.memberships[systemId] ?? []).map(id => ({ id }));
      case 'catalog.addSystemToGroup':
        state.memberships[systemId] = [...(state.memberships[systemId] ?? []), String(input.groupId)];
        return {};
      case 'catalog.listSystemEnvironments':
        return (state.systemEnvironments[systemId] ?? []).map(id => ({ id }));
      case 'catalog.setSystemEnvironments':
        state.systemEnvironments[systemId] = input.environmentIds as string[];
        return {};
      case 'catalog.listSystemLinks':
        return state.links[systemId] ?? [];
      case 'catalog.addSystemLink':
        state.links[systemId] = [
          ...(state.links[systemId] ?? []),
          { url: String(input.url), label: input.label as string | undefined },
        ];
        return {};
      case 'healthcheck.getStrategies':
        return state.strategies.map(id => ({ id }));
      case 'healthcheck.getSystemAssociations':
        return state.checks[systemId] ?? [];
      case 'healthcheck.createAndAssign': {
        const configuration = input.configuration as { name: string; strategyId: string };
        const id = nextId('chk');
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
  // The mock honours only some options; set the rest on the context itself.
  const ctx = Object.assign(
    createMockActionContext({
      input: input as never,
      ...(workspacePath ? { workspacePath } : {}),
    } as never),
    { isDryRun, getInitiatorCredentials: async () => RUNNER },
  );
  // The mock records `ctx.output(name, value)` calls; `outputs()` reads them back as a map.
  const outputs = (): Record<string, unknown> =>
    Object.fromEntries(
      (ctx.output as unknown as jest.Mock).mock.calls as Array<[string, unknown]>,
    );
  return { ctx: ctx as never, outputs };
}
