import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { BackstageCredentials } from '@backstage/backend-plugin-api';
import { createMockActionContext } from '@backstage/plugin-scaffolder-node-test-utils';
import {
  CheckstackActionError,
  createHealthcheckCreateAction,
  createHealthcheckDeleteAction,
  createHealthcheckDetachAction,
  createHealthcheckUpdateAction,
  createSystemCreateAction,
  createSystemDeleteAction,
  createSystemLinkEntityAction,
  createSystemLookupAction,
  createSystemUnlinkEntityAction,
  createSystemUpdateAction,
  type CheckstackCaller,
} from '@checkstack/backstage-plugin-scaffolder-backend-module';
import { scopesAllowScaffolderActions,
  scopesAllowScaffolderDeletes } from '@checkstack/backstage-plugin-common';

import { ActionCallError, ActionsProxy } from '../actions-proxy';
import { CheckstackAdmin } from './checkstack-admin';
import { waitFor } from './checkstack-admin';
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
  edit: `Edited ${suffix}`,
  editRenamed: `Edited renamed ${suffix}`,
  editGroupB: `Edit group B ${suffix}`,
  editEnvB: `edit-env-b-${suffix}`,
  editCheck: `Edited check ${suffix}`,
  editCheckRenamed: `Edited check renamed ${suffix}`,
  teardown: `Teardown ${suffix}`,
  teardownCheck: `Teardown check ${suffix}`,
  teardownPeer: `Teardown peer ${suffix}`,
  shared: `Shared ${suffix}`,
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
  /** The same client, approved with the level that also allows deleting. */
  let deleter: ConnectedViewer;
  let readOnly: ConnectedViewer;
  let actions: ReturnType<typeof buildActions>;
  let deleteActions: ReturnType<typeof buildActions>;
  let readOnlyActions: ReturnType<typeof buildActions>;

  const buildActions = ({ accessToken }: { accessToken: string }) => {
    const deps = { caller: callerFor({ accessToken }), baseUrl: env.baseUrl };
    return {
      lookup: createSystemLookupAction(deps),
      create: createSystemCreateAction(deps),
      check: createHealthcheckCreateAction(deps),
      link: createSystemLinkEntityAction(deps),
      update: createSystemUpdateAction(deps),
      del: createSystemDeleteAction(deps),
      checkUpdate: createHealthcheckUpdateAction(deps),
      checkDelete: createHealthcheckDeleteAction(deps),
      detach: createHealthcheckDetachAction(deps),
      unlink: createSystemUnlinkEntityAction(deps),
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
    deleter = await connectViewer({
      baseUrl: env.baseUrl,
      sessionCookie: admin.sessionCookie,
      client: writer.client,
      redirectUri: writer.redirectUri,
      manageLinks: false,
      scaffolderActions: true,
      level: 'all',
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
    deleteActions = buildActions({ accessToken: deleter.tokens.accessToken });
    readOnlyActions = buildActions({ accessToken: readOnly.tokens.accessToken });

    // Things the actions place a system in, made by the admin.
    await admin.call({ plugin: 'catalog', procedure: 'createGroup', input: { name: NAMES.group } });
    await admin.call({ plugin: 'catalog', procedure: 'createEnvironment', input: { name: NAMES.environment } });
    await admin.call({ plugin: 'auth', procedure: 'createTeam', input: { name: NAMES.team } });
  }, 120_000);

  it('grants the scaffolder connection exactly the write rules, and a plain one none', () => {
    expect(scopesAllowScaffolderActions({ scopes: scaffolder.scopes })).toBe(true);
    expect(scaffolder.scopes).not.toContain('checkstack:write');
    expect(scaffolder.scopes).not.toContain('checkstack:write:safe');
    expect(scopesAllowScaffolderDeletes({ scopes: scaffolder.scopes })).toBe(false);
    expect(scopesAllowScaffolderDeletes({ scopes: deleter.scopes })).toBe(true);
    expect(deleter.scopes).not.toContain('checkstack:write');
    expect(scopesAllowScaffolderActions({ scopes: readOnly.scopes })).toBe(false);
  });

  it('refuses a write on a read-only connection (Checkstack itself enforces the scope)', async () => {
    await expect(
      runAction({ action: readOnlyActions.create, input: { name: `${NAMES.system} ro` } }),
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
      input: { name: NAMES.system, description: 'Created by the live suite' },
    });
    expect(first.created).toBe(true);
    expect(first.url).toBe(`${env.baseUrl}/systems/${first.systemId}`);

    const second = await runAction<{ systemId: string; created: boolean }>({
      action: actions.create,
      input: { name: NAMES.system },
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
      runAction({ action: actions.create, input: { name, group: 'No such group' } }),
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
      input: { name: NAMES.teamSystem, team: NAMES.team },
    });
    expect(created.systemId).toBeTruthy();
  });

  it('writes nothing in a dry run', async () => {
    const name = `${NAMES.system} dry`;
    const output = await runAction<{ created: boolean; systemId: string }>({
      action: actions.create,
      input: { name },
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
      input: { name: NAMES.system },
    });
    const input = {
      systemId,
      name: NAMES.check,
      strategyId: 'healthcheck-http.http',
      config: { timeout: 5000 },
      collectors: [
        { collectorId: 'healthcheck-http.request', config: { url: `${env.baseUrl}/api/auth/ok`, method: 'GET' } },
      ],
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
      input: { name: NAMES.system },
    });
    const workspace = await mkdtemp(join(tmpdir(), 'checkstack-live-workspace-'));
    try {
      await writeFile(
        join(workspace, 'catalog-info.yaml'),
        'apiVersion: backstage.io/v1alpha1\nkind: Component\nmetadata:\n  name: scaffolded\nspec:\n  type: service\n  owner: team-payments\n',
      );
      const linked = await runAction<{ changed: boolean }>({
        action: actions.link,
        input: { systemId },
        workspacePath: workspace,
      });
      expect(linked.changed).toBe(true);
      expect(await readFile(join(workspace, 'catalog-info.yaml'), 'utf8')).toContain(
        `checkstack.dev/system-id: ${systemId}`,
      );
      await expect(
        runAction({
          action: actions.link,
          input: { systemId: '00000000-0000-4000-8000-0000000000aa' },
          workspacePath: workspace,
        }),
      ).rejects.toThrow('was not found, or you may not read it');
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  }, 60_000);

  describe('edit and delete', () => {
    interface ListedSystem {
      id: string;
      name: string;
      description: string | null;
      metadata: Record<string, unknown> | null;
    }
    const readSystem = async ({ systemId }: { systemId: string }) =>
      admin.call<ListedSystem | null>({ plugin: 'catalog', procedure: 'getSystem', input: { systemId } });
    const readCheck = async ({ id }: { id: string }) => {
      const check = await admin.call<Record<string, unknown> | undefined>({
        plugin: 'healthcheck',
        procedure: 'getConfiguration',
        input: { id },
      });
      return typeof check?.id === 'string' ? (check as { id: string; name: string; intervalSeconds: number; config: Record<string, unknown>; collectors?: Array<{ id: string; config: Record<string, unknown> }> }) : undefined;
    };
    const assignments = async ({ id }: { id: string }) =>
      admin.call<Array<{ systemId: string; enabled: boolean }>>({
        plugin: 'healthcheck',
        procedure: 'getConfigurationAssignments',
        input: { configurationId: id },
      });

    let systemId: string;
    let checkId: string;
    let peerSystemId: string | undefined;

    it('updates a system step by step, and a second identical run changes nothing', async () => {
      const groupB = await admin.call<{ id: string }>({ plugin: 'catalog', procedure: 'createGroup', input: { name: NAMES.editGroupB } });
      await admin.call({ plugin: 'catalog', procedure: 'createEnvironment', input: { name: NAMES.editEnvB } });
      const created = await runAction<{ systemId: string }>({
        action: actions.create,
        input: {
          name: NAMES.edit,
          description: 'before',
          metadata: { tier: '1' },
          group: NAMES.group,
          environments: [NAMES.environment],
          links: [{ url: 'https://wiki.example.com/old', label: 'Old' }],
        },
      });
      systemId = created.systemId;

      const input = {
        systemId,
        newName: NAMES.editRenamed,
        description: 'after',
        metadata: { baseUrl: 'https://edited.example.com' },
        addGroups: [NAMES.editGroupB],
        removeGroups: [NAMES.group],
        environments: [NAMES.editEnvB],
        addLinks: [{ url: 'https://wiki.example.com/new', label: 'New' }],
        removeLinks: ['https://wiki.example.com/old'],
      };
      // Removing a link deletes it, which the change level does not allow.
      await expect(
        runAction({ action: actions.update, input: { systemId, removeLinks: input.removeLinks } }),
      ).rejects.toThrow('may not delete');
      const first = await runAction<{ changed: string[]; updated: boolean; systemName: string }>({ action: deleteActions.update, input });
      expect(first.updated).toBe(true);
      expect(first.changed).toEqual(['name', 'description', 'metadata', 'groups', 'environments', 'links']);

      expect(await readSystem({ systemId })).toMatchObject({
        name: NAMES.editRenamed,
        description: 'after',
        metadata: { tier: '1', baseUrl: 'https://edited.example.com' },
      });
      const groups = await admin.call<Array<{ id: string }>>({ plugin: 'catalog', procedure: 'listSystemGroups', input: { systemId } });
      expect(groups.map(group => group.id)).toEqual([groupB.id]);
      const environments = await admin.call<Array<{ name: string }>>({ plugin: 'catalog', procedure: 'listSystemEnvironments', input: { systemId } });
      expect(environments.map(environment => environment.name)).toEqual([NAMES.editEnvB]);
      const links = await admin.call<Array<{ url: string }>>({ plugin: 'catalog', procedure: 'listSystemLinks', input: { systemId } });
      expect(links.map(link => link.url)).toEqual(['https://wiki.example.com/new']);

      const again = await runAction<{ changed: string[]; updated: boolean }>({ action: deleteActions.update, input });
      expect(again).toMatchObject({ changed: [], updated: false });
    }, 90_000);

    it('returns updated:false when nothing is set, and finds the system by name', async () => {
      const none = await runAction<{ updated: boolean; changed: string[]; systemId: string }>({
        action: actions.update,
        input: { systemId },
      });
      expect(none).toMatchObject({ updated: false, changed: [], systemId });
      const byName = await runAction<{ systemId: string; updated: boolean }>({
        action: actions.update,
        input: { byName: true, name: NAMES.editRenamed.toUpperCase(), description: 'by name' },
      });
      expect(byName).toMatchObject({ systemId, updated: true });
      // An empty string clears the description (Checkstack ignores null for it).
      await runAction({ action: actions.update, input: { systemId, description: '' } });
      expect((await readSystem({ systemId }))?.description ?? '').toBe('');
    }, 60_000);

    it('skips or fails for a system that does not exist, per ifMissing', async () => {
      const missing = '00000000-0000-4000-8000-0000000000bb';
      expect(
        await runAction({ action: actions.update, input: { systemId: missing, description: 'x', ifMissing: 'skip' } }),
      ).toMatchObject({ found: false, updated: false });
      await expect(runAction({ action: actions.update, input: { systemId: missing, description: 'x' } })).rejects.toThrow(
        'was not found, or you may not read it',
      );
    });

    it('refuses an update and a delete on a read-only connection and changes nothing', async () => {
      await expect(
        runAction({ action: readOnlyActions.update, input: { systemId, description: 'sneaky' } }),
      ).rejects.toThrow();
      await expect(
        runAction({ action: readOnlyActions.del, input: { systemId, confirm: true } }),
      ).rejects.toThrow();
      expect(await readSystem({ systemId })).toMatchObject({ name: NAMES.editRenamed });
    });

    it('creates and updates on a connection that may not delete, and refuses its delete', async () => {
      await runAction({ action: actions.update, input: { systemId, description: 'changed, not deleted' } });
      await expect(
        runAction({ action: actions.del, input: { systemId, confirm: true } }),
      ).rejects.toThrow('may not delete');
      expect(await readSystem({ systemId })).toMatchObject({ description: 'changed, not deleted' });
    });

    it('adds a health check with a collector, then updates its fields, and a second run changes nothing', async () => {
      const created = await runAction<{ healthCheckId: string; created: boolean }>({
        action: actions.check,
        input: {
          systemId,
          name: NAMES.editCheck,
          strategyId: 'healthcheck-http.http',
          config: { timeout: 5000 },
          collectors: [
            { collectorId: 'healthcheck-http.request', config: { url: `${env.baseUrl}/api/auth/ok`, method: 'GET' } },
          ],
          intervalSeconds: 60,
        },
      });
      expect(created.created).toBe(true);
      checkId = created.healthCheckId;

      const input = {
        systemId,
        name: NAMES.editCheck,
        newName: NAMES.editCheckRenamed,
        intervalSeconds: 120,
        config: { timeout: 8000 },
        collectors: [
          { collectorId: 'healthcheck-http.request', config: { url: `${env.baseUrl}/api/auth/ok?edited=1`, method: 'GET' } },
        ],
        enabled: false,
      };
      const first = await runAction<{ changed: string[]; updated: boolean; healthCheckId: string }>({
        action: actions.checkUpdate,
        input,
      });
      expect(first).toMatchObject({ healthCheckId: checkId, updated: true });
      expect(first.changed).toEqual(['name', 'intervalSeconds', 'config', 'collectors', 'enabled']);
      const stored = await readCheck({ id: checkId });
      expect(stored).toMatchObject({ name: NAMES.editCheckRenamed, intervalSeconds: 120, config: { timeout: 8000 } });
      expect(stored?.collectors).toHaveLength(1);
      expect(stored?.collectors?.[0].config).toMatchObject({ url: `${env.baseUrl}/api/auth/ok?edited=1` });
      expect((await assignments({ id: checkId }))[0]).toMatchObject({ systemId, enabled: false });

      const again = await runAction<{ changed: string[]; updated: boolean }>({
        action: actions.checkUpdate,
        input: { ...input, name: NAMES.editCheckRenamed },
      });
      expect(again).toMatchObject({ changed: [], updated: false });
      // Turning it back on keeps the rest of the assignment.
      await runAction({ action: actions.checkUpdate, input: { healthCheckId: checkId, systemId, enabled: true } });
      expect((await assignments({ id: checkId }))[0].enabled).toBe(true);
    }, 90_000);

    it('names the valid strategies and the strategy fields instead of dropping an unknown one', async () => {
      await expect(
        runAction({ action: actions.checkUpdate, input: { healthCheckId: checkId, strategyId: 'healthcheck-htp.http', config: {} } }),
      ).rejects.toThrow(/Unknown health-check strategy "healthcheck-htp.http"\. Available: .*healthcheck-http\.http/);
      await expect(
        runAction({ action: actions.checkUpdate, input: { healthCheckId: checkId, config: { url: 'https://x.example.com' } } }),
      ).rejects.toThrow(/strategy has no config field "url".*Its fields: .*timeout/);
      await expect(
        runAction({
          action: actions.check,
          input: { systemId, name: 'bad key', strategyId: 'healthcheck-http.http', config: { url: 'https://x.example.com' } },
        }),
      ).rejects.toThrow('has no config field "url"');
      expect((await readCheck({ id: checkId }))?.config).toMatchObject({ timeout: 8000 });
    });

    it('skips an update for a check that is not there, per ifMissing', async () => {
      const skipped = await runAction({
        action: actions.checkUpdate,
        input: { healthCheckId: '00000000-0000-4000-8000-0000000000cc', intervalSeconds: 5, ifMissing: 'skip' },
      });
      expect(skipped).toMatchObject({ found: false, updated: false });
    });

    it('refuses a check delete without confirm, writes nothing in a dry run, and guards a shared check', async () => {
      await expect(
        runAction({ action: deleteActions.checkDelete, input: { healthCheckId: checkId } }),
      ).rejects.toThrow('needs `confirm: true`');
      await expect(
        runAction({ action: actions.checkDelete, input: { healthCheckId: checkId, confirm: true } }),
      ).rejects.toThrow('may not delete');
      const dry = await runAction<{ deleted: boolean; found: boolean; systemIds: string[] }>({
        action: deleteActions.checkDelete,
        input: { healthCheckId: checkId, confirm: true },
        isDryRun: true,
      });
      expect(dry).toMatchObject({ deleted: false, found: true, systemIds: [systemId] });
      expect(await readCheck({ id: checkId })).toBeDefined();

      // Share the check with a second system, as the admin.
      const shared = await runAction<{ systemId: string }>({ action: actions.create, input: { name: NAMES.shared } });
      await admin.call({
        plugin: 'healthcheck',
        procedure: 'associateSystem',
        input: { systemId: shared.systemId, body: { configurationId: checkId, enabled: true } },
      });
      await expect(
        runAction({
          action: deleteActions.checkDelete,
          input: { systemId, name: NAMES.editCheckRenamed, confirm: true },
        }),
      ).rejects.toThrow(/also assigned to 1 other system.*detach/);
      expect(await readCheck({ id: checkId })).toBeDefined();

      // Detach it from the shared system: the check and the other system keep it.
      const detached = await runAction<{ detached: boolean }>({
        action: deleteActions.detach,
        input: { systemId: shared.systemId, healthCheckId: checkId, confirm: true },
      });
      expect(detached.detached).toBe(true);
      expect((await assignments({ id: checkId })).map(a => a.systemId)).toEqual([systemId]);
      const detachedAgain = await runAction<{ detached: boolean; found: boolean }>({
        action: deleteActions.detach,
        input: { systemId: shared.systemId, healthCheckId: checkId, confirm: true },
      });
      expect(detachedAgain).toMatchObject({ detached: false, found: false });
      await runAction({ action: deleteActions.del, input: { systemId: shared.systemId, confirm: true } });
    }, 90_000);

    it('deletes a health check, and deleting it twice is a no-op', async () => {
      const first = await runAction<{ deleted: boolean; healthCheckName: string }>({
        action: deleteActions.checkDelete,
        input: { systemId, name: NAMES.editCheckRenamed, confirm: true },
      });
      expect(first).toMatchObject({ deleted: true, healthCheckName: NAMES.editCheckRenamed });
      expect(await readCheck({ id: checkId })).toBeUndefined();
      const again = await runAction<{ deleted: boolean; found: boolean }>({
        action: deleteActions.checkDelete,
        input: { healthCheckId: checkId, confirm: true },
      });
      expect(again).toMatchObject({ deleted: false, found: false });
      await expect(
        runAction({ action: deleteActions.checkDelete, input: { healthCheckId: checkId, confirm: true, ifMissing: 'fail' } }),
      ).rejects.toThrow('was not found');
    }, 60_000);

    describe('deleting a system', () => {
      let teardownId: string;
      let peerId: string;
      let teardownCheckId: string;

      beforeAll(async () => {
        const created = await runAction<{ systemId: string }>({
          action: actions.create,
          input: { name: NAMES.teardown, group: NAMES.group, links: [{ url: 'https://wiki.example.com/t' }] },
        });
        teardownId = created.systemId;
        peerId = (await runAction<{ systemId: string }>({ action: actions.create, input: { name: NAMES.teardownPeer } })).systemId;
        peerSystemId = peerId;
        const check = await runAction<{ healthCheckId: string }>({
          action: actions.check,
          input: {
            systemId: teardownId,
            name: NAMES.teardownCheck,
            strategyId: 'healthcheck-tcp.tcp',
            config: { host: 'localhost', port: 1 },
          },
        });
        teardownCheckId = check.healthCheckId;
        // Things other plugins hang on the system.
        await admin.call({ plugin: 'slo', procedure: 'createObjective', input: { systemId: teardownId, target: 99, windowDays: 30 } });
        await admin.call({
          plugin: 'dependency',
          procedure: 'createDependency',
          input: { sourceSystemId: teardownId, targetSystemId: peerId, impactType: 'degraded' },
        });
        await admin.call({
          plugin: 'incident',
          procedure: 'createIncident',
          input: { title: `Teardown incident ${suffix}`, severity: 'minor', systemIds: [teardownId, peerId] },
        });
      }, 90_000);

      it('refuses without confirm, and writes nothing in a dry run', async () => {
        await expect(runAction({ action: deleteActions.del, input: { systemId: teardownId } })).rejects.toThrow(
          'needs `confirm: true`',
        );
        const dry = await runAction<{ deleted: boolean; found: boolean; healthChecks: Array<{ id: string }> }>({
          action: deleteActions.del,
          input: { systemId: teardownId, confirm: true },
          isDryRun: true,
        });
        expect(dry).toMatchObject({ deleted: false, found: true });
        expect(dry.healthChecks.map(check => check.id)).toEqual([teardownCheckId]);
        expect(await readSystem({ systemId: teardownId })).toMatchObject({ name: NAMES.teardown });
        expect(await assignments({ id: teardownCheckId })).toHaveLength(1);
      });

      it('deletes the system and shows exactly what Checkstack cascades', async () => {
        const deleted = await runAction<{ deleted: boolean; found: boolean }>({
          action: deleteActions.del,
          input: { byName: true, name: NAMES.teardown, confirm: true },
        });
        expect(deleted).toMatchObject({ deleted: true, found: true });
        expect(await readSystem({ systemId: teardownId })).toBeNull();

        // The other plugins clean up asynchronously.
        await waitFor({
          what: 'the SLO objectives and health check assignments of the deleted system to go',
          check: async () => {
            const slos = await admin.call<unknown[]>({ plugin: 'slo', procedure: 'getObjectivesForSystem', input: { systemId: teardownId } });
            const checks = await assignments({ id: teardownCheckId });
            return slos.length === 0 && checks.length === 0 ? true : undefined;
          },
        });
        // Dependencies are deleted with the system.
        const dependencies = await admin.call<{ dependencies: unknown[] }>({
          plugin: 'dependency',
          procedure: 'listSystemDependencies',
          input: { systemId: peerId },
        });
        expect(dependencies.dependencies).toEqual([]);
        // The incident is kept, without the system; the peer keeps it.
        const incidents = await admin.call<Array<{ id: string }>>({ plugin: 'incident', procedure: 'getIncidentsForSystem', input: { systemId: peerId } });
        expect(incidents).toHaveLength(1);
        // The health check is KEPT, unassigned.
        expect(await readCheck({ id: teardownCheckId })).toBeDefined();
        expect(await assignments({ id: teardownCheckId })).toEqual([]);
      }, 90_000);

      it('deleting it twice is a no-op, and ifMissing fail refuses', async () => {
        const again = await runAction<{ deleted: boolean; found: boolean }>({
          action: deleteActions.del,
          input: { systemId: teardownId, confirm: true },
        });
        expect(again).toMatchObject({ deleted: false, found: false });
        await expect(
          runAction({ action: deleteActions.del, input: { systemId: teardownId, confirm: true, ifMissing: 'fail' } }),
        ).rejects.toThrow('was not found');
        // The orphaned check is removed by naming it.
        const checkGone = await runAction<{ deleted: boolean }>({
          action: deleteActions.checkDelete,
          input: { healthCheckId: teardownCheckId, confirm: true },
        });
        expect(checkGone.deleted).toBe(true);
      }, 60_000);
    });

    it('links a catalog entity to the system and unlinks it again', async () => {
      const workspace = await mkdtemp(join(tmpdir(), 'checkstack-live-unlink-'));
      try {
        const file = join(workspace, 'catalog-info.yaml');
        await writeFile(
          file,
          'apiVersion: backstage.io/v1alpha1\nkind: Component\nmetadata:\n  name: edited # keep\nspec:\n  type: service\n',
        );
        await runAction({ action: actions.link, input: { systemId }, workspacePath: workspace });
        const unlinked = await runAction<{ changed: boolean; previousSystemId: string }>({
          action: actions.unlink,
          input: { systemId },
          workspacePath: workspace,
        });
        expect(unlinked).toMatchObject({ changed: true, previousSystemId: systemId });
        expect(await readFile(file, 'utf8')).toBe(
          'apiVersion: backstage.io/v1alpha1\nkind: Component\nmetadata:\n  name: edited # keep\nspec:\n  type: service\n',
        );
        const again = await runAction<{ changed: boolean }>({ action: actions.unlink, input: {}, workspacePath: workspace });
        expect(again.changed).toBe(false);
      } finally {
        await rm(workspace, { recursive: true, force: true });
      }
    });

    afterAll(async () => {
      // Leave the instance as found. Nothing was made if the set-up failed, and
      // its own error is the one to see.
      if (!systemId) return;
      await runAction({ action: deleteActions.del, input: { systemId, confirm: true } }).catch(() => undefined);
      if (peerSystemId) {
        await runAction({ action: deleteActions.del, input: { systemId: peerSystemId, confirm: true } }).catch(() => undefined);
      }
    });
  });
});
