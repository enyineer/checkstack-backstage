import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createHealthcheckDeleteAction } from './healthcheck-delete';
import { createHealthcheckDetachAction } from './healthcheck-detach';
import { createHealthcheckUpdateAction } from './healthcheck-update';
import { createSystemDeleteAction } from './system-delete';
import { createSystemUnlinkEntityAction } from './system-unlink-entity';
import { createSystemUpdateAction } from './system-update';
import { CheckstackActionError } from '../client';
import { RUNNER, actionContext, fakeCheckstack } from '../__testUtils__/testing';

const BASE_URL = 'https://checkstack.example.com';

const setup = () => {
  const caller = fakeCheckstack();
  const deps = { caller, baseUrl: BASE_URL };
  // A system with a check on it, in a group, with a link.
  caller.systems.push({ id: 's1', name: 'Checkout', description: 'old', metadata: { tier: '1' } });
  caller.groups.push({ id: 'g-2', name: 'Legacy' });
  caller.environments.push({ id: 'e-2', name: 'staging' });
  caller.configs.k1 = {
    id: 'k1',
    name: 'Checkout health',
    strategyId: 'healthcheck-http.http',
    config: { timeout: 5000, authType: 'none' },
    intervalSeconds: 60,
    collectors: [{ id: 'col-1', collectorId: 'healthcheck-http.request', config: { url: 'https://old.test', method: 'GET' } }],
  };
  caller.checks.s1 = [{ configurationId: 'k1', configurationName: 'Checkout health', enabled: true }];
  return {
    caller,
    update: createSystemUpdateAction(deps),
    del: createSystemDeleteAction(deps),
    checkUpdate: createHealthcheckUpdateAction(deps),
    checkDelete: createHealthcheckDeleteAction(deps),
    detach: createHealthcheckDetachAction(deps),
    unlink: createSystemUnlinkEntityAction(deps),
  };
};

const run = async ({
  action,
  input,
  isDryRun,
  workspacePath,
}: {
  action: { handler: (ctx: never) => Promise<void> };
  input: Record<string, unknown>;
  isDryRun?: boolean;
  workspacePath?: string;
}) => {
  const { ctx, outputs } = actionContext({ input, isDryRun, workspacePath });
  await action.handler(ctx);
  return outputs();
};

describe('the edit and delete actions', () => {
  it('have examples, support dry runs and declare their schemas', () => {
    const { update, del, checkUpdate, checkDelete, detach, unlink } = setup();
    for (const action of [update, del, checkUpdate, checkDelete, detach, unlink]) {
      expect(action.id).toMatch(/^checkstack:/);
      expect(action.description).toBeTruthy();
      expect(action.supportsDryRun).toBe(true);
      expect(action.examples?.length).toBeGreaterThan(0);
      for (const example of action.examples ?? []) {
        expect(example.example).toContain(`action: ${action.id}`);
      }
      expect(action.schema?.input).toBeDefined();
      expect(action.schema?.output).toBeDefined();
    }
  });

  it('call Checkstack as the template runner', async () => {
    const { caller, update } = setup();
    await run({ action: update, input: { systemId: 's1', description: 'new' } });
    expect(caller.calls.length).toBeGreaterThan(0);
    expect(caller.calls.every(call => call.credentials === RUNNER)).toBe(true);
  });
});

describe('checkstack:system:update', () => {
  it('runs with only the system id and changes nothing', async () => {
    const { caller, update } = setup();
    const outputs = await run({ action: update, input: { systemId: 's1' } });
    expect(outputs).toMatchObject({ found: true, systemId: 's1', systemName: 'Checkout', changed: [], updated: false });
    expect(caller.writes()).toEqual([]);
  });

  it('changes the name, description and merged metadata in one call, and reports them', async () => {
    const { caller, update } = setup();
    const outputs = await run({
      action: update,
      input: { systemId: 's1', newName: 'Checkout v2', description: 'new', metadata: { baseUrl: 'https://c.test' } },
    });
    expect(outputs).toMatchObject({
      systemName: 'Checkout v2',
      url: `${BASE_URL}/systems/s1`,
      changed: ['name', 'description', 'metadata'],
      updated: true,
    });
    expect(caller.writes()).toEqual(['catalog.updateSystem']);
    expect(caller.calls.find(call => call.procedure === 'catalog.updateSystem')?.input).toEqual({
      id: 's1',
      data: { name: 'Checkout v2', description: 'new', metadata: { tier: '1', baseUrl: 'https://c.test' } },
    });
  });

  it('is idempotent: a second run writes nothing and reports updated false', async () => {
    const { caller, update } = setup();
    const input = {
      systemId: 's1',
      newName: 'Checkout v2',
      description: 'new',
      metadata: { baseUrl: 'https://c.test' },
      addGroups: ['Legacy'],
      environments: ['staging'],
      addLinks: [{ url: 'https://wiki.test/x', label: 'Wiki' }],
    };
    expect((await run({ action: update, input })).updated).toBe(true);
    caller.calls.length = 0;
    const again = await run({ action: update, input });
    expect(again).toMatchObject({ changed: [], updated: false });
    expect(caller.writes()).toEqual([]);
  });

  it('replaces the metadata, removes keys and clears the description with an empty string', async () => {
    const { caller, update } = setup();
    await run({
      action: update,
      input: { systemId: 's1', description: '', metadata: { only: 'this' }, metadataMode: 'replace' },
    });
    expect(caller.systems[0]).toMatchObject({ description: '', metadata: { only: 'this' } });
    await run({ action: update, input: { systemId: 's1', removeMetadata: ['only'] } });
    expect(caller.systems[0].metadata).toEqual({});
  });

  it('finds the system by name, and renames it with newName', async () => {
    const { caller, update } = setup();
    const outputs = await run({ action: update, input: { byName: true, name: 'checkout', newName: 'Cart' } });
    expect(outputs).toMatchObject({ systemId: 's1', systemName: 'Cart', updated: true });
    expect(caller.systems[0].name).toBe('Cart');
  });

  it('fails for a missing system by default and skips it with ifMissing skip', async () => {
    const { caller, update } = setup();
    await expect(run({ action: update, input: { systemId: 'nope', description: 'x' } })).rejects.toThrow(
      'The Checkstack system nope was not found, or you may not read it',
    );
    await expect(run({ action: update, input: { byName: true, name: 'Nope' } })).rejects.toThrow(
      'There is no Checkstack system named "Nope"',
    );
    const skipped = await run({ action: update, input: { systemId: 'nope', description: 'x', ifMissing: 'skip' } });
    expect(skipped).toEqual({ found: false, changed: [], updated: false });
    expect(caller.writes()).toEqual([]);
  });

  it('sets the exact group set, adds and removes groups', async () => {
    const { caller, update } = setup();
    caller.memberships.s1 = ['g-1'];
    await run({ action: update, input: { systemId: 's1', addGroups: ['Legacy'], removeGroups: ['Backend services'] } });
    expect(caller.memberships.s1).toEqual(['g-2']);
    const outputs = await run({ action: update, input: { systemId: 's1', groups: ['Backend services'] } });
    expect(outputs.changed).toEqual(['groups']);
    expect(caller.memberships.s1).toEqual(['g-1']);
    await expect(
      run({ action: update, input: { systemId: 's1', groups: ['Legacy'], addGroups: ['Backend services'] } }),
    ).rejects.toThrow('either `groups`');
  });

  it('sets the exact environment set, including none', async () => {
    const { caller, update } = setup();
    caller.systemEnvironments.s1 = ['e-1', 'e-2'];
    await run({ action: update, input: { systemId: 's1', environments: ['staging'] } });
    expect(caller.systemEnvironments.s1).toEqual(['e-2']);
    const cleared = await run({ action: update, input: { systemId: 's1', environments: [] } });
    expect(cleared.changed).toEqual(['environments']);
    expect(caller.systemEnvironments.s1).toEqual([]);
  });

  it('adds and removes links by URL', async () => {
    const { caller, update } = setup();
    caller.links.s1 = [{ id: 'l-1', url: 'https://old.test' }];
    await run({
      action: update,
      input: { systemId: 's1', addLinks: [{ url: 'https://new.test', label: 'New' }], removeLinks: ['https://old.test', 'https://never.test'] },
    });
    expect(caller.links.s1.map(link => link.url)).toEqual(['https://new.test']);
  });

  it('fails on an unknown group or environment BEFORE writing anything', async () => {
    const { caller, update } = setup();
    await expect(
      run({ action: update, input: { systemId: 's1', description: 'x', addGroups: ['No such group'] } }),
    ).rejects.toThrow('There is no Checkstack group named "No such group"');
    await expect(
      run({ action: update, input: { systemId: 's1', description: 'x', environments: ['nope'] } }),
    ).rejects.toThrow('There is no Checkstack environment named "nope"');
    expect(caller.writes()).toEqual([]);
  });

  it('rejects an ambiguous target', async () => {
    const { update } = setup();
    await expect(run({ action: update, input: { systemId: 's1', byName: true, name: 'Checkout' } })).rejects.toThrow('not both');
    await expect(run({ action: update, input: { description: 'x' } })).rejects.toThrow('Say which system');
    await expect(run({ action: update, input: { name: 'Checkout' } })).rejects.toThrow('needs `byName: true`');
  });

  it('writes nothing in a dry run and reports what would change', async () => {
    const { caller, update } = setup();
    const outputs = await run({
      action: update,
      input: { systemId: 's1', newName: 'Cart', addGroups: ['Legacy'] },
      isDryRun: true,
    });
    expect(caller.writes()).toEqual([]);
    expect(outputs).toMatchObject({ changed: ['name', 'groups'], updated: false, systemName: 'Cart' });
    expect(caller.systems[0].name).toBe('Checkout');
  });

  it('maps an access denial to a clear error and a name conflict to Checkstack\'s message', async () => {
    const { caller, update } = setup();
    caller.systems.push({ id: 's2', name: 'Cart' });
    await expect(run({ action: update, input: { systemId: 's1', newName: 'Cart' } })).rejects.toThrow(
      'A system named "Cart" already exists',
    );
    caller.failures['catalog.updateSystem'] = new CheckstackActionError({
      code: 'denied',
      status: 403,
      message: 'Missing access: catalog.system.manage',
    });
    await expect(run({ action: update, input: { systemId: 's1', description: 'x' } })).rejects.toMatchObject({
      code: 'denied',
      message: 'Missing access: catalog.system.manage',
    });
  });
});

describe('checkstack:system:delete', () => {
  it('refuses without confirm, before any Checkstack call (in a dry run too)', async () => {
    const { caller, del } = setup();
    await expect(run({ action: del, input: { systemId: 's1' } })).rejects.toThrow('needs `confirm: true`');
    await expect(run({ action: del, input: { systemId: 's1', confirm: false } })).rejects.toThrow('Nothing was changed');
    await expect(run({ action: del, input: { systemId: 's1' }, isDryRun: true })).rejects.toThrow('confirm');
    expect(caller.calls).toEqual([]);
    expect(caller.systems).toHaveLength(1);
  });

  it('deletes only the named system, and keeps its health checks unassigned', async () => {
    const { caller, del } = setup();
    caller.systems.push({ id: 's2', name: 'Other' });
    const outputs = await run({ action: del, input: { systemId: 's1', confirm: true } });
    expect(outputs).toMatchObject({
      deleted: true,
      found: true,
      systemId: 's1',
      systemName: 'Checkout',
      healthChecks: [{ id: 'k1', name: 'Checkout health' }],
    });
    expect(caller.writes()).toEqual(['catalog.deleteSystem']);
    expect(caller.systems.map(system => system.id)).toEqual(['s2']);
    expect(caller.configs.k1).toBeDefined();
  });

  it('skips a system that is already gone (delete twice is a no-op), or fails with ifMissing fail', async () => {
    const { caller, del } = setup();
    await run({ action: del, input: { systemId: 's1', confirm: true } });
    caller.calls.length = 0;
    const again = await run({ action: del, input: { systemId: 's1', confirm: true } });
    expect(again).toEqual({ found: false, deleted: false, healthChecks: [] });
    expect(caller.writes()).toEqual([]);
    await expect(run({ action: del, input: { systemId: 's1', confirm: true, ifMissing: 'fail' } })).rejects.toThrow(
      'was not found',
    );
  });

  it('finds the system by name', async () => {
    const { caller, del } = setup();
    const outputs = await run({ action: del, input: { byName: true, name: 'CHECKOUT', confirm: true } });
    expect(outputs.deleted).toBe(true);
    expect(caller.systems).toEqual([]);
  });

  it('writes nothing in a dry run and reports what the system carries', async () => {
    const { caller, del } = setup();
    caller.related.s1 = { slo: 2, incidents: 1, dependencies: 3 };
    caller.links.s1 = [{ id: 'l-1', url: 'https://x.test' }];
    const { ctx, outputs, logs } = actionContext({ input: { systemId: 's1', confirm: true }, isDryRun: true });
    await del.handler(ctx);
    expect(caller.writes()).toEqual([]);
    expect(outputs()).toMatchObject({ deleted: false, found: true, healthChecks: [{ id: 'k1', name: 'Checkout health' }] });
    const log = logs.join('\n');
    expect(log).toContain('Dry run: would delete the Checkstack system "Checkout"');
    expect(log).toContain('2 SLO objective(s)');
    expect(log).toContain('3 dependency link(s)');
    expect(log).toContain('1 incident(s)');
    expect(log).toContain('1 link(s)');
    expect(log).toContain('"Checkout health"');
    expect(caller.systems).toHaveLength(1);
  });

  it('still lists what it can when another plugin cannot be read', async () => {
    const { caller, del } = setup();
    caller.failures['slo.getObjectivesForSystem'] = new CheckstackActionError({ code: 'denied', message: 'no' });
    const outputs = await run({ action: del, input: { systemId: 's1', confirm: true }, isDryRun: true });
    expect(outputs.found).toBe(true);
  });

  it('maps an access denial to a clear error and does not delete', async () => {
    const { caller, del } = setup();
    caller.failures['catalog.deleteSystem'] = new CheckstackActionError({
      code: 'denied',
      status: 403,
      message: 'Missing access: catalog.system.manage',
    });
    await expect(run({ action: del, input: { systemId: 's1', confirm: true } })).rejects.toMatchObject({
      code: 'denied',
      message: 'Missing access: catalog.system.manage',
    });
    expect(caller.systems).toHaveLength(1);
  });
});

describe('checkstack:healthcheck:update', () => {
  it('runs with only the check id and changes nothing', async () => {
    const { caller, checkUpdate } = setup();
    const outputs = await run({ action: checkUpdate, input: { healthCheckId: 'k1' } });
    expect(outputs).toMatchObject({ found: true, healthCheckId: 'k1', changed: [], updated: false });
    expect(caller.writes()).toEqual([]);
  });

  it('finds the check by system and name, and changes the interval and name', async () => {
    const { caller, checkUpdate } = setup();
    const outputs = await run({
      action: checkUpdate,
      input: { systemId: 's1', name: 'checkout health', newName: 'Checkout ping', intervalSeconds: 30 },
    });
    expect(outputs).toMatchObject({ healthCheckId: 'k1', changed: ['name', 'intervalSeconds'], updated: true });
    expect(caller.writes()).toEqual(['healthcheck.updateConfiguration']);
    expect(caller.calls.find(call => call.procedure === 'healthcheck.updateConfiguration')?.input).toEqual({
      id: 'k1',
      body: { name: 'Checkout ping', intervalSeconds: 30 },
    });
  });

  it('merges strategy config into the stored config, keeping the other keys', async () => {
    const { caller, checkUpdate } = setup();
    await run({ action: checkUpdate, input: { healthCheckId: 'k1', config: { timeout: 9000 } } });
    expect(caller.configs.k1.config).toEqual({ timeout: 9000, authType: 'none' });
  });

  it('replaces the config with configMode replace, keeping only defaults it did not name', async () => {
    const { caller, checkUpdate } = setup();
    const outputs = await run({
      action: checkUpdate,
      input: { healthCheckId: 'k1', config: { timeout: 7000 }, configMode: 'replace' },
    });
    expect(outputs.changed).toEqual(['config']);
    expect(caller.configs.k1.config).toEqual({ timeout: 7000 });
    caller.calls.length = 0;
    // A stored default (authType) that the replace leaves out is not a difference.
    caller.configs.k1.config = { timeout: 7000, authType: 'none' };
    const again = await run({
      action: checkUpdate,
      input: { healthCheckId: 'k1', config: { timeout: 7000 }, configMode: 'replace' },
    });
    expect(again.updated).toBe(false);
    expect(caller.writes()).toEqual([]);
  });

  it('replaces the collectors and keeps the id of the existing one at that position', async () => {
    const { caller, checkUpdate } = setup();
    const collectors = [{ collectorId: 'healthcheck-http.request', config: { url: 'https://new.test', method: 'GET' } }];
    const outputs = await run({ action: checkUpdate, input: { healthCheckId: 'k1', collectors } });
    expect(outputs.changed).toEqual(['collectors']);
    expect(caller.configs.k1.collectors).toEqual([
      { id: 'col-1', collectorId: 'healthcheck-http.request', config: { url: 'https://new.test', method: 'GET' } },
    ]);
    caller.calls.length = 0;
    expect((await run({ action: checkUpdate, input: { healthCheckId: 'k1', collectors } })).updated).toBe(false);
    expect(caller.writes()).toEqual([]);
  });

  it('is idempotent across a full set of fields', async () => {
    const { caller, checkUpdate } = setup();
    const input = {
      healthCheckId: 'k1',
      systemId: 's1',
      newName: 'Renamed',
      config: { timeout: 8000 },
      intervalSeconds: 120,
      enabled: false,
    };
    expect((await run({ action: checkUpdate, input })).changed).toEqual(['name', 'intervalSeconds', 'config', 'enabled']);
    caller.calls.length = 0;
    expect(await run({ action: checkUpdate, input })).toMatchObject({ changed: [], updated: false });
    expect(caller.writes()).toEqual([]);
  });

  it('turns the check on or off on one system through its assignment', async () => {
    const { caller, checkUpdate } = setup();
    await run({ action: checkUpdate, input: { healthCheckId: 'k1', systemId: 's1', enabled: false } });
    expect(caller.writes()).toEqual(['healthcheck.associateSystem']);
    expect(caller.checks.s1[0].enabled).toBe(false);
    await expect(run({ action: checkUpdate, input: { healthCheckId: 'k1', enabled: true } })).rejects.toThrow(
      'add the `systemId`',
    );
    caller.systems.push({ id: 's2', name: 'Other' });
    await expect(
      run({ action: checkUpdate, input: { healthCheckId: 'k1', systemId: 's2', enabled: true } }),
    ).rejects.toThrow('is not assigned to the system s2');
  });

  it('names the valid strategies for an unknown one and the fields for an unknown config key, before writing', async () => {
    const { caller, checkUpdate } = setup();
    await expect(
      run({ action: checkUpdate, input: { healthCheckId: 'k1', strategyId: 'nope', config: {} } }),
    ).rejects.toThrow('Unknown health-check strategy "nope". Available: healthcheck-http.http, healthcheck-tcp.tcp.');
    await expect(
      run({ action: checkUpdate, input: { healthCheckId: 'k1', intervalSeconds: 5, config: { url: 'https://x.test' } } }),
    ).rejects.toThrow(/no config field "url".*Its fields: timeout, authType/);
    expect(caller.writes()).toEqual([]);
  });

  it('needs config to change the strategy, and replaces the old config then', async () => {
    const { caller, checkUpdate } = setup();
    await expect(
      run({ action: checkUpdate, input: { healthCheckId: 'k1', strategyId: 'healthcheck-tcp.tcp' } }),
    ).rejects.toThrow('needs `config` too');
    const outputs = await run({
      action: checkUpdate,
      input: { healthCheckId: 'k1', strategyId: 'healthcheck-tcp.tcp', config: { host: 'db', port: 5432 } },
    });
    expect(outputs.changed).toEqual(['strategyId', 'config']);
    expect(caller.configs.k1).toMatchObject({ strategyId: 'healthcheck-tcp.tcp', config: { host: 'db', port: 5432 } });
  });

  it('fails for a missing check by default and skips it with ifMissing skip', async () => {
    const { caller, checkUpdate } = setup();
    await expect(run({ action: checkUpdate, input: { healthCheckId: 'nope', intervalSeconds: 5 } })).rejects.toThrow(
      'The Checkstack health check nope was not found',
    );
    await expect(run({ action: checkUpdate, input: { systemId: 's1', name: 'Nope' } })).rejects.toThrow(
      'has no health check named "Nope"',
    );
    const skipped = await run({
      action: checkUpdate,
      input: { systemId: 's1', name: 'Nope', intervalSeconds: 5, ifMissing: 'skip' },
    });
    expect(skipped).toEqual({ found: false, changed: [], updated: false });
    expect(caller.writes()).toEqual([]);
  });

  it('writes nothing in a dry run and reports what would change', async () => {
    const { caller, checkUpdate } = setup();
    const outputs = await run({
      action: checkUpdate,
      input: { healthCheckId: 'k1', intervalSeconds: 10, systemId: 's1', enabled: false },
      isDryRun: true,
    });
    expect(caller.writes()).toEqual([]);
    expect(outputs).toMatchObject({ changed: ['intervalSeconds', 'enabled'], updated: false });
    expect(caller.configs.k1.intervalSeconds).toBe(60);
  });

  it('maps an access denial to a clear error', async () => {
    const { caller, checkUpdate } = setup();
    caller.failures['healthcheck.updateConfiguration'] = new CheckstackActionError({
      code: 'denied',
      status: 403,
      message: 'Missing access: healthcheck.healthcheck.manage',
    });
    await expect(run({ action: checkUpdate, input: { healthCheckId: 'k1', intervalSeconds: 5 } })).rejects.toMatchObject({
      code: 'denied',
      message: 'Missing access: healthcheck.healthcheck.manage',
    });
  });

  it('rejects an ambiguous target', async () => {
    const { checkUpdate } = setup();
    await expect(run({ action: checkUpdate, input: { healthCheckId: 'k1', name: 'x' } })).rejects.toThrow('not both');
    await expect(run({ action: checkUpdate, input: { intervalSeconds: 5 } })).rejects.toThrow('Say which health check');
  });
});

describe('checkstack:healthcheck:delete', () => {
  it('refuses without confirm, before any Checkstack call', async () => {
    const { caller, checkDelete } = setup();
    await expect(run({ action: checkDelete, input: { healthCheckId: 'k1' } })).rejects.toThrow('needs `confirm: true`');
    await expect(run({ action: checkDelete, input: { healthCheckId: 'k1' }, isDryRun: true })).rejects.toThrow('confirm');
    expect(caller.calls).toEqual([]);
    expect(caller.configs.k1).toBeDefined();
  });

  it('deletes the check by id or by system and name, and reports the systems it was on', async () => {
    const { caller, checkDelete } = setup();
    const outputs = await run({ action: checkDelete, input: { systemId: 's1', name: 'Checkout health', confirm: true } });
    expect(outputs).toMatchObject({
      deleted: true,
      found: true,
      healthCheckId: 'k1',
      healthCheckName: 'Checkout health',
      systemIds: ['s1'],
    });
    expect(caller.writes()).toEqual(['healthcheck.deleteConfiguration']);
    expect(caller.configs.k1).toBeUndefined();
  });

  it('skips a check that is already gone (delete twice is a no-op), or fails with ifMissing fail', async () => {
    const { caller, checkDelete } = setup();
    await run({ action: checkDelete, input: { healthCheckId: 'k1', confirm: true } });
    caller.calls.length = 0;
    const again = await run({ action: checkDelete, input: { healthCheckId: 'k1', confirm: true } });
    expect(again).toEqual({ found: false, deleted: false, systemIds: [] });
    expect(caller.writes()).toEqual([]);
    await expect(
      run({ action: checkDelete, input: { healthCheckId: 'k1', confirm: true, ifMissing: 'fail' } }),
    ).rejects.toThrow('was not found');
  });

  it('refuses to delete a shared check named through one system unless allowShared', async () => {
    const { caller, checkDelete } = setup();
    caller.systems.push({ id: 's2', name: 'Other' });
    caller.checks.s2 = [{ configurationId: 'k1', configurationName: 'Checkout health' }];
    await expect(
      run({ action: checkDelete, input: { systemId: 's1', name: 'Checkout health', confirm: true } }),
    ).rejects.toThrow(/also assigned to 1 other system.*"Other".*detach.*allowShared/);
    expect(caller.writes()).toEqual([]);
    const outputs = await run({
      action: checkDelete,
      input: { systemId: 's1', name: 'Checkout health', confirm: true, allowShared: true },
    });
    expect(outputs).toMatchObject({ deleted: true, systemIds: ['s1', 's2'] });
  });

  it('deletes by id without the shared guard (the id names the check itself)', async () => {
    const { caller, checkDelete } = setup();
    caller.systems.push({ id: 's2', name: 'Other' });
    caller.checks.s2 = [{ configurationId: 'k1', configurationName: 'Checkout health' }];
    expect((await run({ action: checkDelete, input: { healthCheckId: 'k1', confirm: true } })).deleted).toBe(true);
  });

  it('writes nothing in a dry run', async () => {
    const { caller, checkDelete } = setup();
    const outputs = await run({ action: checkDelete, input: { healthCheckId: 'k1', confirm: true }, isDryRun: true });
    expect(caller.writes()).toEqual([]);
    expect(outputs).toMatchObject({ deleted: false, found: true, systemIds: ['s1'] });
    expect(caller.configs.k1).toBeDefined();
  });

  it('maps an access denial to a clear error and does not delete', async () => {
    const { caller, checkDelete } = setup();
    caller.failures['healthcheck.deleteConfiguration'] = new CheckstackActionError({
      code: 'denied',
      status: 403,
      message: 'Missing access: healthcheck.healthcheck.manage',
    });
    await expect(run({ action: checkDelete, input: { healthCheckId: 'k1', confirm: true } })).rejects.toMatchObject({
      code: 'denied',
    });
    expect(caller.configs.k1).toBeDefined();
  });
});

describe('checkstack:healthcheck:detach', () => {
  it('refuses without confirm, before any Checkstack call', async () => {
    const { caller, detach } = setup();
    await expect(run({ action: detach, input: { systemId: 's1', healthCheckId: 'k1' } })).rejects.toThrow('confirm');
    expect(caller.calls).toEqual([]);
  });

  it('removes the check from one system and keeps the check and its other systems', async () => {
    const { caller, detach } = setup();
    caller.systems.push({ id: 's2', name: 'Other' });
    caller.checks.s2 = [{ configurationId: 'k1', configurationName: 'Checkout health' }];
    const outputs = await run({ action: detach, input: { systemId: 's1', name: 'Checkout health', confirm: true } });
    expect(outputs).toMatchObject({ detached: true, found: true, healthCheckId: 'k1', systemId: 's1' });
    expect(caller.writes()).toEqual(['healthcheck.disassociateSystem']);
    expect(caller.configs.k1).toBeDefined();
    expect(caller.checks.s1).toEqual([]);
    expect(caller.checks.s2).toHaveLength(1);
  });

  it('skips a check that is not on the system, or fails with ifMissing fail', async () => {
    const { caller, detach } = setup();
    caller.systems.push({ id: 's2', name: 'Other' });
    const skipped = await run({ action: detach, input: { systemId: 's2', healthCheckId: 'k1', confirm: true } });
    expect(skipped).toMatchObject({ detached: false, found: false, systemId: 's2' });
    expect(caller.writes()).toEqual([]);
    await expect(
      run({ action: detach, input: { systemId: 's2', healthCheckId: 'k1', confirm: true, ifMissing: 'fail' } }),
    ).rejects.toThrow('is not assigned to the system s2');
  });

  it('writes nothing in a dry run', async () => {
    const { caller, detach } = setup();
    const outputs = await run({
      action: detach,
      input: { systemId: 's1', healthCheckId: 'k1', confirm: true },
      isDryRun: true,
    });
    expect(caller.writes()).toEqual([]);
    expect(outputs).toMatchObject({ detached: false, found: true });
    expect(caller.checks.s1).toHaveLength(1);
  });

  it('maps an access denial to a clear error', async () => {
    const { caller, detach } = setup();
    caller.failures['healthcheck.disassociateSystem'] = new CheckstackActionError({
      code: 'denied',
      status: 403,
      message: 'Missing access: catalog.system.manage',
    });
    await expect(
      run({ action: detach, input: { systemId: 's1', healthCheckId: 'k1', confirm: true } }),
    ).rejects.toMatchObject({ code: 'denied' });
  });
});

describe('checkstack:system:unlink-entity', () => {
  const CATALOG = `# the component
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: svc # keep me
  annotations:
    backstage.io/techdocs-ref: dir:.
    checkstack.dev/system-id: s1
spec:
  type: service
`;

  const withWorkspace = async (body: (workspace: string) => Promise<void>, source = CATALOG) => {
    const workspace = await mkdtemp(join(tmpdir(), 'checkstack-unlink-'));
    try {
      await writeFile(join(workspace, 'catalog-info.yaml'), source);
      await body(workspace);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  };

  it('removes the annotation, keeps the rest and the comments, and makes no Checkstack call', async () => {
    const { caller, unlink } = setup();
    await withWorkspace(async workspace => {
      const outputs = await run({ action: unlink, input: {}, workspacePath: workspace });
      expect(outputs).toMatchObject({ changed: true, entityName: 'svc', previousSystemId: 's1', path: 'catalog-info.yaml' });
      const after = await readFile(join(workspace, 'catalog-info.yaml'), 'utf8');
      expect(after).not.toContain('checkstack.dev/system-id');
      expect(after).toContain('# the component');
      expect(after).toContain('name: svc # keep me');
      expect(after).toContain('backstage.io/techdocs-ref: dir:.');
    });
    expect(caller.calls).toEqual([]);
  });

  it('drops the annotations map when the link was its only entry', async () => {
    const { unlink } = setup();
    const source = 'apiVersion: backstage.io/v1alpha1\nkind: Component\nmetadata:\n  name: svc\n  annotations:\n    checkstack.dev/system-id: s1\n';
    await withWorkspace(async workspace => {
      await run({ action: unlink, input: {}, workspacePath: workspace });
      expect(await readFile(join(workspace, 'catalog-info.yaml'), 'utf8')).toBe(
        'apiVersion: backstage.io/v1alpha1\nkind: Component\nmetadata:\n  name: svc\n',
      );
    }, source);
  });

  it('is a no-op when the annotation is absent, and when it links another system than systemId', async () => {
    const { unlink } = setup();
    await withWorkspace(async workspace => {
      await run({ action: unlink, input: {}, workspacePath: workspace });
      const second = await run({ action: unlink, input: {}, workspacePath: workspace });
      expect(second).toMatchObject({ changed: false });
      expect(second.previousSystemId).toBeUndefined();
    });
    await withWorkspace(async workspace => {
      const other = await run({ action: unlink, input: { systemId: 'someone-else' }, workspacePath: workspace });
      expect(other).toMatchObject({ changed: false, previousSystemId: 's1' });
      expect(await readFile(join(workspace, 'catalog-info.yaml'), 'utf8')).toBe(CATALOG);
      const mine = await run({ action: unlink, input: { systemId: 's1' }, workspacePath: workspace });
      expect(mine.changed).toBe(true);
    });
  });

  it('unlinks the named entity of a multi-entity file and keeps the other', async () => {
    const { unlink } = setup();
    const source = `${CATALOG}---\napiVersion: backstage.io/v1alpha1\nkind: API\nmetadata:\n  name: other\n  annotations:\n    checkstack.dev/system-id: s9\n`;
    await withWorkspace(async workspace => {
      await expect(run({ action: unlink, input: {}, workspacePath: workspace })).rejects.toThrow('set entityName');
      await run({ action: unlink, input: { entityName: 'svc' }, workspacePath: workspace });
      const after = await readFile(join(workspace, 'catalog-info.yaml'), 'utf8');
      expect(after).not.toContain('system-id: s1');
      expect(after).toContain('checkstack.dev/system-id: s9');
    }, source);
  });

  it('writes nothing in a dry run, and says what is missing or unsafe', async () => {
    const { unlink } = setup();
    await withWorkspace(async workspace => {
      const outputs = await run({ action: unlink, input: {}, workspacePath: workspace, isDryRun: true });
      expect(outputs.changed).toBe(true);
      expect(await readFile(join(workspace, 'catalog-info.yaml'), 'utf8')).toBe(CATALOG);
      await expect(run({ action: unlink, input: { path: 'nope.yaml' }, workspacePath: workspace })).rejects.toThrow(
        'There is no nope.yaml in the workspace',
      );
      await expect(run({ action: unlink, input: { path: '../x.yaml' }, workspacePath: workspace })).rejects.toThrow();
    });
  });
});
