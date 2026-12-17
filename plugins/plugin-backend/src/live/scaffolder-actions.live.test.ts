import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { BackstageCredentials } from '@backstage/backend-plugin-api';
import { createMockActionContext } from '@backstage/plugin-scaffolder-node-test-utils';
import {
  CheckstackActionError,
  createHealthcheckCreateAction,
  createSystemCreateAction,
  createSystemLinkEntityAction,
  createSystemLookupAction,
  type CheckstackCaller,
} from '@checkstack/backstage-plugin-scaffolder-backend-module';
import { scopesAllowScaffolderActions } from '@checkstack/backstage-plugin-common';

import { ActionCallError, ActionsProxy } from '../actions-proxy';
import { CheckstackAdmin } from './checkstack-admin';
import { describeLive, liveEnv } from './env';
import {
  connectViewer,
  registerBackstageClient,
  type ConnectedViewer,
} from './oauth-flow';

/**
 * The scaffolder actions against a live Checkstack, as a connected person.
 *
 * The actions' real code runs; only the on-behalf-of hop through the Backstage
 * backend is replaced by the plugin's own `ActionsProxy` called with the
 * person's real Checkstack token (the hop itself is covered in
 * `actions-route.test.ts`). It fails when Checkstack changes a procedure the
 * actions call, or the access a scaffolder-enabled connection needs.
 */

const RUNNER = { principal: { type: 'user', userEntityRef: 'user:default/alex' } } as unknown as BackstageCredentials;
const suffix = Date.now().toString(36);
const NAMES = {
  system: `Scaffolded ${suffix}`,
  placed: `Scaffolded placed ${suffix}`,
  group: `Scaffold group ${suffix}`,
  environment: `scaffold-env-${suffix}`,
  team: `Scaffold team ${suffix}`,
  check: `Scaffolded check ${suffix}`,
  teamSystem: `Scaffolded team system ${suffix}`,
};

const callerFor = ({ accessToken }: { accessToken: string }): CheckstackCaller => {
  const proxy = new ActionsProxy({ fetchImpl: fetch, baseUrl: liveEnv.baseUrl });
  return {
    async call({ procedure, input, schema }) {
      try {
        return schema.parse(await proxy.call({ accessToken, procedure, input }));
      } catch (error) {
        if (error instanceof ActionCallError) {
          throw new CheckstackActionError({
            code: error.status === 403 ? 'denied' : 'checkstack-error',
            status: error.status,
            message: error.message,
          });
        }
        throw error;
      }
    },
  };
};

const runAction = async <T extends Record<string, unknown>>({
  action,
  input,
  isDryRun,
  workspacePath,
}: {
  action: { handler: (ctx: never) => Promise<void> };
  input: Record<string, unknown>;
  isDryRun?: boolean;
  workspacePath?: string;
}): Promise<T> => {
  const ctx = Object.assign(
    createMockActionContext({ input: input as never, ...(workspacePath ? { workspacePath } : {}) } as never),
    { isDryRun, getInitiatorCredentials: async () => RUNNER },
  );
  await action.handler(ctx as never);
  return Object.fromEntries((ctx.output as unknown as jest.Mock).mock.calls) as T;
};

describeLive('scaffolder actions against a live Checkstack', () => {
  const env = liveEnv;
  const admin = new CheckstackAdmin({ baseUrl: env.baseUrl });
  let scaffolder: ConnectedViewer;
  let readOnly: ConnectedViewer;
  let actions: ReturnType<typeof buildActions>;
  let readOnlyActions: ReturnType<typeof buildActions>;

  const buildActions = ({ accessToken }: { accessToken: string }) => {
    const deps = { caller: callerFor({ accessToken }), baseUrl: env.baseUrl };
    return {
      lookup: createSystemLookupAction(deps),
      create: createSystemCreateAction(deps),
      check: createHealthcheckCreateAction(deps),
      link: createSystemLinkEntityAction(deps),
    };
  };

  beforeAll(async () => {
    await admin.ensureAdmin({ email: env.adminEmail, password: env.adminPassword });
    await admin.enableOAuth();

    const writer = await registerBackstageClient({
      baseUrl: env.baseUrl,
      redirectBase: env.redirectBase,
      manageLinks: false,
      scaffolderActions: true,
    });
    scaffolder = await connectViewer({
      baseUrl: env.baseUrl,
      sessionCookie: admin.sessionCookie,
      client: writer.client,
      redirectUri: writer.redirectUri,
      manageLinks: false,
      scaffolderActions: true,
    });
    const reader = await registerBackstageClient({
      baseUrl: env.baseUrl,
      redirectBase: env.redirectBase,
      manageLinks: false,
    });
    readOnly = await connectViewer({
      baseUrl: env.baseUrl,
      sessionCookie: admin.sessionCookie,
      client: reader.client,
      redirectUri: reader.redirectUri,
      manageLinks: false,
    });
    actions = buildActions({ accessToken: scaffolder.tokens.accessToken });
    readOnlyActions = buildActions({ accessToken: readOnly.tokens.accessToken });

    // Things the actions place a system in, made by the admin.
    await admin.call({ plugin: 'catalog', procedure: 'createGroup', input: { name: NAMES.group } });
    await admin.call({ plugin: 'catalog', procedure: 'createEnvironment', input: { name: NAMES.environment } });
    await admin.call({ plugin: 'auth', procedure: 'createTeam', input: { name: NAMES.team } });
  }, 120_000);

  it('grants the scaffolder connection exactly the write rules, and a plain one none', () => {
    expect(scopesAllowScaffolderActions({ scopes: scaffolder.scopes })).toBe(true);
    expect(scaffolder.scopes).not.toContain('checkstack:write');
    expect(scopesAllowScaffolderActions({ scopes: readOnly.scopes })).toBe(false);
  });

  it('refuses a write on a read-only connection (Checkstack itself enforces the scope)', async () => {
    await expect(
      runAction({ action: readOnlyActions.create, input: { name: `${NAMES.system} ro`, ifExists: 'reuse' } }),
    ).rejects.toThrow();
    const missing = await runAction<{ found: boolean }>({
      action: readOnlyActions.lookup,
      input: { name: `${NAMES.system} ro`, failIfMissing: false },
    });
    expect(missing.found).toBe(false);
  });

  it('looks up, creates and re-runs a system without a duplicate', async () => {
    const before = await runAction<{ found: boolean }>({
      action: actions.lookup,
      input: { name: NAMES.system, failIfMissing: false },
    });
    expect(before.found).toBe(false);

    const first = await runAction<{ systemId: string; created: boolean; url: string }>({
      action: actions.create,
      input: { name: NAMES.system, description: 'Created by the live suite', ifExists: 'reuse' },
    });
    expect(first.created).toBe(true);
    expect(first.url).toBe(`${env.baseUrl}/systems/${first.systemId}`);

    const second = await runAction<{ systemId: string; created: boolean }>({
      action: actions.create,
      input: { name: NAMES.system, ifExists: 'reuse' },
    });
    expect(second).toMatchObject({ systemId: first.systemId, created: false });

    const { systems } = await admin.call<{ systems: Array<{ name: string }> }>({
      plugin: 'catalog',
      procedure: 'listSystems',
      input: { query: NAMES.system },
    });
    expect(systems.filter(system => system.name === NAMES.system)).toHaveLength(1);

    const found = await runAction<{ found: boolean; systemId: string }>({
      action: actions.lookup,
      input: { name: NAMES.system.toUpperCase(), failIfMissing: true },
    });
    expect(found).toMatchObject({ found: true, systemId: first.systemId });
  }, 60_000);

  it('fails the step when ifExists is "fail"', async () => {
    await expect(
      runAction({ action: actions.create, input: { name: NAMES.system, ifExists: 'fail' } }),
    ).rejects.toThrow('already exists');
  });

  it('places a system in a group, an environment and links, once', async () => {
    const input = {
      name: NAMES.placed,
      group: NAMES.group,
      environments: [NAMES.environment],
      links: [{ url: 'https://backstage.example.com/catalog/default/component/placed', label: 'Backstage' }],
      ifExists: 'reuse',
    };
    const first = await runAction<{ systemId: string }>({ action: actions.create, input });
    await runAction({ action: actions.create, input });

    const groups = await admin.call<Array<{ name: string }>>({
      plugin: 'catalog',
      procedure: 'listSystemGroups',
      input: { systemId: first.systemId },
    });
    expect(groups.map(group => group.name)).toEqual([NAMES.group]);
    const environments = await admin.call<Array<{ name: string }>>({
      plugin: 'catalog',
      procedure: 'listSystemEnvironments',
      input: { systemId: first.systemId },
    });
    expect(environments.map(environment => environment.name)).toEqual([NAMES.environment]);
    const links = await admin.call<Array<{ url: string }>>({
      plugin: 'catalog',
      procedure: 'listSystemLinks',
      input: { systemId: first.systemId },
    });
    expect(links).toHaveLength(1);
  }, 60_000);

  it('names the available groups when one does not exist, and creates nothing', async () => {
    const name = `${NAMES.system} typo`;
    await expect(
      runAction({ action: actions.create, input: { name, group: 'No such group', ifExists: 'reuse' } }),
    ).rejects.toThrow('There is no Checkstack group named "No such group"');
    const { systems } = await admin.call<{ systems: Array<{ name: string }> }>({
      plugin: 'catalog',
      procedure: 'listSystems',
      input: { query: name },
    });
    expect(systems).toEqual([]);
  });

  it('creates a system owned by a team, by the team name', async () => {
    const created = await runAction<{ systemId: string }>({
      action: actions.create,
      input: { name: NAMES.teamSystem, team: NAMES.team, ifExists: 'reuse' },
    });
    expect(created.systemId).toBeTruthy();
  });

  it('writes nothing in a dry run', async () => {
    const name = `${NAMES.system} dry`;
    const output = await runAction<{ created: boolean; systemId: string }>({
      action: actions.create,
      input: { name, ifExists: 'reuse' },
      isDryRun: true,
    });
    expect(output.created).toBe(false);
    const { systems } = await admin.call<{ systems: Array<{ name: string }> }>({
      plugin: 'catalog',
      procedure: 'listSystems',
      input: { query: name },
    });
    expect(systems).toEqual([]);
  });

  it('adds a health check once, and names the valid strategies for a typo', async () => {
    const { systemId } = await runAction<{ systemId: string }>({
      action: actions.create,
      input: { name: NAMES.system, ifExists: 'reuse' },
    });
    const input = {
      systemId,
      name: NAMES.check,
      strategyId: 'healthcheck-http.http',
      config: { url: `${env.baseUrl}/api/auth/ok`, method: 'GET', timeout: 5000 },
      intervalSeconds: 60,
      enabled: true,
      collectors: [],
    };
    const first = await runAction<{ created: boolean; healthCheckId: string }>({
      action: actions.check,
      input,
    });
    expect(first.created).toBe(true);
    const second = await runAction<{ created: boolean; healthCheckId: string }>({
      action: actions.check,
      input,
    });
    expect(second).toMatchObject({ created: false, healthCheckId: first.healthCheckId });
    const associations = await admin.call<Array<{ configurationName: string }>>({
      plugin: 'healthcheck',
      procedure: 'getSystemAssociations',
      input: { systemId },
    });
    expect(associations.filter(check => check.configurationName === NAMES.check)).toHaveLength(1);

    await expect(
      runAction({ action: actions.check, input: { ...input, name: 'typo', strategyId: 'healthcheck-htp.http' } }),
    ).rejects.toThrow(/Unknown health-check strategy "healthcheck-htp.http"\. Available: .*healthcheck-http\.http/);
  }, 60_000);

  it('links a generated catalog entity to the system by annotation', async () => {
    const { systemId } = await runAction<{ systemId: string }>({
      action: actions.create,
      input: { name: NAMES.system, ifExists: 'reuse' },
    });
    const workspace = await mkdtemp(join(tmpdir(), 'checkstack-live-workspace-'));
    try {
      await writeFile(
        join(workspace, 'catalog-info.yaml'),
        'apiVersion: backstage.io/v1alpha1\nkind: Component\nmetadata:\n  name: scaffolded\nspec:\n  type: service\n  owner: team-payments\n',
      );
      const linked = await runAction<{ changed: boolean }>({
        action: actions.link,
        input: { systemId, path: 'catalog-info.yaml', onConflict: 'fail', verify: true },
        workspacePath: workspace,
      });
      expect(linked.changed).toBe(true);
      expect(await readFile(join(workspace, 'catalog-info.yaml'), 'utf8')).toContain(
        `checkstack.dev/system-id: ${systemId}`,
      );
      await expect(
        runAction({
          action: actions.link,
          input: { systemId: '00000000-0000-4000-8000-0000000000aa', path: 'catalog-info.yaml', onConflict: 'fail', verify: true },
          workspacePath: workspace,
        }),
      ).rejects.toThrow('was not found, or you may not read it');
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  }, 60_000);
});
