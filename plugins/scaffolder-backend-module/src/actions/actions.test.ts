import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createHealthcheckCreateAction } from './healthcheck-create';
import { createSystemCreateAction } from './system-create';
import { createSystemLinkEntityAction } from './system-link-entity';
import { createSystemLookupAction } from './system-lookup';
import { DRY_RUN_SYSTEM_ID } from './shared';
import { CheckstackActionError } from '../client';
import { RUNNER, actionContext, fakeCheckstack } from '../__testUtils__/testing';

const BASE_URL = 'https://checkstack.example.com';

const setup = () => {
  const caller = fakeCheckstack();
  const deps = { caller, baseUrl: BASE_URL };
  return {
    caller,
    lookup: createSystemLookupAction(deps),
    create: createSystemCreateAction(deps),
    check: createHealthcheckCreateAction(deps),
    link: createSystemLinkEntityAction(deps),
  };
};

/** Validate input the way the scaffolder does, then run the handler. */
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

describe('every action', () => {
  it('has examples, supports dry runs and declares its schemas', () => {
    const { lookup, create, check, link } = setup();
    for (const action of [lookup, create, check, link]) {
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
});

describe('defaults', () => {
  // The scaffolder validates a step's input against the JSON schema and does
  // NOT apply its defaults, so a step that sets only the required fields must
  // work: the handlers carry the defaults themselves.
  it('runs every action with only its required fields', async () => {
    const { caller, lookup, create, check, link } = setup();
    const workspace = await mkdtemp(join(tmpdir(), 'checkstack-defaults-'));
    try {
      await writeFile(
        join(workspace, 'catalog-info.yaml'),
        'apiVersion: backstage.io/v1alpha1\nkind: Component\nmetadata:\n  name: svc\n',
      );
      expect(await run({ action: lookup, input: { name: 'Nope' } })).toEqual({ found: false });
      const created = await run({ action: create, input: { name: 'Checkout' } });
      expect(created).toMatchObject({ created: true });
      const systemId = String(created.systemId);
      expect(
        await run({
          action: check,
          input: { systemId, name: 'Ping', strategyId: 'healthcheck-http.http' },
        }),
      ).toMatchObject({ created: true });
      const checkCall = caller.calls.find(call => call.procedure === 'healthcheck.createAndAssign');
      expect(checkCall?.input).toEqual({
        systemId,
        enabled: true,
        configuration: {
          name: 'Ping',
          strategyId: 'healthcheck-http.http',
          config: {},
          intervalSeconds: 60,
          collectors: [],
        },
      });
      expect(
        await run({ action: link, input: { systemId }, workspacePath: workspace }),
      ).toMatchObject({ changed: true, path: 'catalog-info.yaml' });
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
});

describe('checkstack:system:lookup', () => {
  it('finds a system by exact name, ignoring case', async () => {
    const { caller, lookup } = setup();
    caller.systems.push({ id: 's1', name: 'Checkout' });
    caller.systems.push({ id: 's2', name: 'Checkout API' });
    const outputs = await run({ action: lookup, input: { name: 'checkout', failIfMissing: false } });
    expect(outputs).toEqual({
      found: true,
      systemId: 's1',
      systemName: 'Checkout',
      url: `${BASE_URL}/systems/s1`,
    });
  });

  it('reports not found without failing by default', async () => {
    const { lookup } = setup();
    const outputs = await run({ action: lookup, input: { name: 'Nope', failIfMissing: false } });
    expect(outputs).toEqual({ found: false });
  });

  it('fails with a message when asked to', async () => {
    const { lookup } = setup();
    await expect(
      run({ action: lookup, input: { name: 'Nope', failIfMissing: true } }),
    ).rejects.toThrow('There is no Checkstack system named "Nope"');
  });

  it('calls Checkstack as the template runner', async () => {
    const { caller, lookup } = setup();
    await run({ action: lookup, input: { name: 'x', failIfMissing: false } });
    expect(caller.calls.length).toBeGreaterThan(0);
    expect(caller.calls.every(call => call.credentials === RUNNER)).toBe(true);
  });
});

describe('checkstack:system:create', () => {
  const input = { name: 'Checkout', ifExists: 'reuse' as const };

  it('creates a system and returns its id and link', async () => {
    const { caller, create } = setup();
    const outputs = await run({ action: create, input: { ...input, description: 'The checkout' } });
    expect(caller.systems).toHaveLength(1);
    expect(outputs).toMatchObject({ systemName: 'Checkout', created: true });
    expect(outputs.url).toBe(`${BASE_URL}/systems/${String(outputs.systemId)}`);
  });

  it('is idempotent: a second run reuses the system and creates nothing', async () => {
    const { caller, create } = setup();
    const first = await run({ action: create, input });
    caller.calls.length = 0;
    const second = await run({ action: create, input });
    expect(caller.systems).toHaveLength(1);
    expect(second.systemId).toBe(first.systemId);
    expect(second.created).toBe(false);
    expect(caller.writes()).toEqual([]);
  });

  it('fails instead of reusing when ifExists is "fail"', async () => {
    const { caller, create } = setup();
    caller.systems.push({ id: 's1', name: 'Checkout' });
    await expect(
      run({ action: create, input: { name: 'Checkout', ifExists: 'fail' } }),
    ).rejects.toThrow('already exists');
    expect(caller.writes()).toEqual([]);
  });

  it('places the system in a group, environments and links, once', async () => {
    const { caller, create } = setup();
    const full = {
      ...input,
      group: 'backend services',
      environments: ['production'],
      links: [{ url: 'https://backstage.example.com/x', label: 'Backstage' }],
    };
    const first = await run({ action: create, input: full });
    const id = String(first.systemId);
    expect(caller.memberships[id]).toEqual(['g-1']);
    expect(caller.systemEnvironments[id]).toEqual(['e-1']);
    expect(caller.links[id]).toHaveLength(1);

    caller.calls.length = 0;
    await run({ action: create, input: full });
    expect(caller.writes()).toEqual([]);
    expect(caller.memberships[id]).toEqual(['g-1']);
    expect(caller.links[id]).toHaveLength(1);
  });

  it('resolves the team name and passes its id to Checkstack', async () => {
    const { caller, create } = setup();
    await run({ action: create, input: { ...input, team: 'payments' } });
    const created = caller.calls.find(call => call.procedure === 'catalog.createSystem');
    expect(created?.input).toMatchObject({ teamId: 't-1' });
  });

  it('fails on an unknown group BEFORE creating anything', async () => {
    const { caller, create } = setup();
    await expect(
      run({ action: create, input: { ...input, group: 'Nope' } }),
    ).rejects.toThrow('There is no Checkstack group named "Nope" that you can see. Available: "Backend services".');
    expect(caller.systems).toEqual([]);
    expect(caller.writes()).toEqual([]);
  });

  it('rejects team and teamId together', async () => {
    const { create } = setup();
    await expect(
      run({ action: create, input: { ...input, team: 'Payments', teamId: 't-1' } }),
    ).rejects.toThrow('either `team` or `teamId`');
  });

  it("surfaces Checkstack's own message when it refuses", async () => {
    const { caller, create } = setup();
    caller.failures['catalog.createSystem'] = new CheckstackActionError({
      code: 'denied',
      message: 'You may not create systems',
    });
    await expect(run({ action: create, input })).rejects.toThrow('You may not create systems');
  });

  it('writes nothing in a dry run and returns a placeholder for a new system', async () => {
    const { caller, create } = setup();
    const outputs = await run({ action: create, input, isDryRun: true });
    expect(caller.writes()).toEqual([]);
    expect(outputs).toMatchObject({ systemId: DRY_RUN_SYSTEM_ID, created: false, systemName: 'Checkout' });
  });

  it('returns the real id in a dry run for a system that exists', async () => {
    const { caller, create } = setup();
    caller.systems.push({ id: 's1', name: 'Checkout' });
    const outputs = await run({ action: create, input, isDryRun: true });
    expect(outputs).toMatchObject({ systemId: 's1' });
    expect(caller.writes()).toEqual([]);
  });
});

describe('checkstack:healthcheck:create', () => {
  const base = {
    systemId: 's1',
    name: 'Checkout API',
    strategyId: 'healthcheck-http.http',
    config: { timeout: 5000 },
    intervalSeconds: 60,
    enabled: true,
    collectors: [
      { id: 'c-1', collectorId: 'healthcheck-http.request', config: { url: 'https://x.test', method: 'GET' } },
    ],
  };

  it('creates the check on the system', async () => {
    const { caller, check } = setup();
    caller.systems.push({ id: 's1', name: 'Checkout' });
    const outputs = await run({ action: check, input: base });
    expect(outputs).toMatchObject({ created: true, systemId: 's1' });
    const call = caller.calls.find(c => c.procedure === 'healthcheck.createAndAssign');
    expect(call?.input).toEqual({
      systemId: 's1',
      enabled: true,
      configuration: {
        name: 'Checkout API',
        strategyId: 'healthcheck-http.http',
        config: { timeout: 5000 },
        intervalSeconds: 60,
        collectors: base.collectors,
      },
    });
  });

  it('fails, naming the fields, for a strategy config field Checkstack would silently drop', async () => {
    const { caller, check } = setup();
    caller.systems.push({ id: 's1', name: 'Checkout' });
    await expect(
      run({ action: check, input: { ...base, config: { url: 'https://x.test' }, collectors: [] } }),
    ).rejects.toThrow(/strategy has no config field "url".*Its fields: timeout, authType.*collector/);
    expect(caller.writes()).toEqual([]);
  });

  it('gives a collector without an id one, and keeps the ones it has', async () => {
    const { caller, check } = setup();
    caller.systems.push({ id: 's1', name: 'Checkout' });
    await run({
      action: check,
      input: {
        ...base,
        collectors: [{ collectorId: 'healthcheck-http.request', config: { url: 'https://x.test' } }],
      },
    });
    const call = caller.calls.find(c => c.procedure === 'healthcheck.createAndAssign');
    const collectors = (call?.input.configuration as { collectors: Array<{ id: string }> }).collectors;
    expect(collectors[0].id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('is idempotent on the system and the check name', async () => {
    const { caller, check } = setup();
    caller.systems.push({ id: 's1', name: 'Checkout' });
    const first = await run({ action: check, input: base });
    caller.calls.length = 0;
    const second = await run({ action: check, input: { ...base, name: 'checkout api' } });
    expect(second).toMatchObject({ created: false, healthCheckId: first.healthCheckId });
    expect(caller.writes()).toEqual([]);
  });

  it('names the valid strategies when the strategy is unknown, before writing', async () => {
    const { caller, check } = setup();
    caller.systems.push({ id: 's1', name: 'Checkout' });
    await expect(
      run({ action: check, input: { ...base, strategyId: 'nope' } }),
    ).rejects.toThrow('Unknown health-check strategy "nope". Available: healthcheck-http.http, healthcheck-tcp.tcp.');
    expect(caller.writes()).toEqual([]);
  });

  it('says so when the system is not found or not readable', async () => {
    const { check } = setup();
    await expect(run({ action: check, input: base })).rejects.toThrow(
      'The Checkstack system s1 was not found, or you may not read it',
    );
  });

  it('writes nothing in a dry run', async () => {
    const { caller, check } = setup();
    caller.systems.push({ id: 's1', name: 'Checkout' });
    const outputs = await run({ action: check, input: base, isDryRun: true });
    expect(caller.writes()).toEqual([]);
    expect(outputs).toMatchObject({ created: false, systemId: 's1' });
  });

  it('validates the strategy in a dry run for a system the dry run did not create', async () => {
    const { caller, check } = setup();
    await expect(
      run({
        action: check,
        input: { ...base, systemId: DRY_RUN_SYSTEM_ID, strategyId: 'nope' },
        isDryRun: true,
      }),
    ).rejects.toThrow('Unknown health-check strategy');
    expect(caller.writes()).toEqual([]);
  });
});

describe('checkstack:system:link-entity', () => {
  let workspace: string;
  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), 'checkstack-workspace-'));
  });
  afterEach(async () => {
    await rm(workspace, { recursive: true, force: true });
  });

  const input = {
    systemId: 's1',
    path: 'catalog-info.yaml',
    onConflict: 'fail' as const,
    verify: true,
  };
  const catalog = `# the catalog file
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: checkout-api # the service
spec:
  type: service
  owner: team-payments
`;

  it('adds the annotation and keeps the rest of the file', async () => {
    const { caller, link } = setup();
    caller.systems.push({ id: 's1', name: 'Checkout' });
    await writeFile(join(workspace, 'catalog-info.yaml'), catalog);
    const outputs = await run({ action: link, input, workspacePath: workspace });
    const written = await readFile(join(workspace, 'catalog-info.yaml'), 'utf8');
    expect(written).toContain('checkstack.dev/system-id: s1');
    expect(written).toContain('# the catalog file');
    expect(written).toContain('# the service');
    expect(written).toContain('owner: team-payments');
    expect(outputs).toMatchObject({
      annotation: 'checkstack.dev/system-id',
      systemId: 's1',
      entityName: 'checkout-api',
      changed: true,
    });
  });

  it('is idempotent', async () => {
    const { caller, link } = setup();
    caller.systems.push({ id: 's1', name: 'Checkout' });
    await writeFile(join(workspace, 'catalog-info.yaml'), catalog);
    await run({ action: link, input, workspacePath: workspace });
    const once = await readFile(join(workspace, 'catalog-info.yaml'), 'utf8');
    const outputs = await run({ action: link, input, workspacePath: workspace });
    expect(outputs.changed).toBe(false);
    expect(await readFile(join(workspace, 'catalog-info.yaml'), 'utf8')).toBe(once);
  });

  it('refuses to relink to a different system unless told to', async () => {
    const { caller, link } = setup();
    caller.systems.push({ id: 's1', name: 'Checkout' }, { id: 's2', name: 'Other' });
    await writeFile(join(workspace, 'catalog-info.yaml'), catalog);
    await run({ action: link, input, workspacePath: workspace });
    await expect(
      run({ action: link, input: { ...input, systemId: 's2' }, workspacePath: workspace }),
    ).rejects.toThrow('already linked to the Checkstack system s1');
    const outputs = await run({
      action: link,
      input: { ...input, systemId: 's2', onConflict: 'replace' },
      workspacePath: workspace,
    });
    expect(outputs.changed).toBe(true);
    expect(await readFile(join(workspace, 'catalog-info.yaml'), 'utf8')).toContain('system-id: s2');
  });

  it('links the named entity of a multi-entity file and keeps the others', async () => {
    const { caller, link } = setup();
    caller.systems.push({ id: 's1', name: 'Checkout' });
    await writeFile(
      join(workspace, 'catalog-info.yaml'),
      `${catalog}---\napiVersion: backstage.io/v1alpha1\nkind: API\nmetadata:\n  name: checkout-openapi\nspec:\n  type: openapi\n`,
    );
    await expect(run({ action: link, input, workspacePath: workspace })).rejects.toThrow(
      'set entityName to choose one',
    );
    await run({
      action: link,
      input: { ...input, entityName: 'checkout-openapi' },
      workspacePath: workspace,
    });
    const written = await readFile(join(workspace, 'catalog-info.yaml'), 'utf8');
    const [component, api] = written.split(/^---$/m);
    expect(component).not.toContain('system-id');
    expect(api).toContain('system-id: s1');
    expect(written).toContain('name: checkout-api');
  });

  it('writes nothing in a dry run', async () => {
    const { caller, link } = setup();
    caller.systems.push({ id: 's1', name: 'Checkout' });
    await writeFile(join(workspace, 'catalog-info.yaml'), catalog);
    const outputs = await run({ action: link, input, workspacePath: workspace, isDryRun: true });
    expect(outputs.changed).toBe(true);
    expect(await readFile(join(workspace, 'catalog-info.yaml'), 'utf8')).toBe(catalog);
  });

  it('does not need Checkstack for a dry-run placeholder id', async () => {
    const { caller, link } = setup();
    await writeFile(join(workspace, 'catalog-info.yaml'), catalog);
    await run({
      action: link,
      input: { ...input, systemId: DRY_RUN_SYSTEM_ID },
      workspacePath: workspace,
      isDryRun: true,
    });
    expect(caller.calls).toEqual([]);
  });

  it('can skip verification and then never calls Checkstack', async () => {
    const { caller, link } = setup();
    await writeFile(join(workspace, 'catalog-info.yaml'), catalog);
    await run({ action: link, input: { ...input, verify: false }, workspacePath: workspace });
    expect(caller.calls).toEqual([]);
  });

  it('says what is missing when the file is not in the workspace', async () => {
    const { caller, link } = setup();
    caller.systems.push({ id: 's1', name: 'Checkout' });
    await expect(run({ action: link, input, workspacePath: workspace })).rejects.toThrow(
      'There is no catalog-info.yaml in the workspace',
    );
  });

  it('refuses a path that leaves the workspace', async () => {
    const { caller, link } = setup();
    caller.systems.push({ id: 's1', name: 'Checkout' });
    await expect(
      run({ action: link, input: { ...input, path: '../outside.yaml' }, workspacePath: workspace }),
    ).rejects.toThrow();
  });

  it('refuses a system the runner cannot read', async () => {
    const { link } = setup();
    await writeFile(join(workspace, 'catalog-info.yaml'), catalog);
    await expect(run({ action: link, input, workspacePath: workspace })).rejects.toThrow(
      'was not found, or you may not read it',
    );
  });
});
