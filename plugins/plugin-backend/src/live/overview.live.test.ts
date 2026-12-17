import {
  OVERVIEW_DATA_SCHEMAS,
  OVERVIEW_WIDGET_IDS,
  fleetHealthDataSchema,
  incidentsOverviewDataSchema,
  maintenanceOverviewDataSchema,
  problemsOverviewDataSchema,
  sloOverviewDataSchema,
  systemsOverviewDataSchema,
  type OverviewSectionName,
  type WidgetDescriptor,
  type WidgetFilter,
} from '@checkstack/backstage-plugin-common';

import { EmbedDeniedError, EmbedProxy } from '../embed-proxy';
import { CheckstackAdmin } from './checkstack-admin';
import { describeLive, liveEnv } from './env';
import {
  connectViewer,
  registerBackstageClient,
  type ConnectedViewer,
} from './oauth-flow';

/**
 * The instance overview against a live Checkstack: the seven instance-scope
 * widgets Checkstack 1.0.0-rc.12 added.
 *
 * The suite is GATED on the server advertising each widget, so it still passes
 * against an rc.11 image (which serves none of them, and which the overview
 * sections report as "needs Checkstack 1.0.0-rc.12 or later"). Set
 * `CHECKSTACK_LIVE_EXPECT_OVERVIEW=1` (the source-built run does) to make a
 * missing widget a failure instead of a skip.
 *
 * It proves the part that matters most: a viewer who holds only a team grant
 * sees only that team's systems in every section, never the rest of the
 * instance.
 */

const EXPECT_OVERVIEW = process.env.CHECKSTACK_LIVE_EXPECT_OVERVIEW === '1';
const VIEWER_REF = 'user:default/contract-overview-viewer';
const SUFFIX = Math.random().toString(36).slice(2, 8);
const GRANTED = `Overview granted ${SUFFIX}`;
const OTHER = `Overview other ${SUFFIX}`;
const TEAM_PASSWORD = 'Contract-Team-2026!x';

/**
 * Register a member and return the session the sign-up itself opens. The suite
 * signs in once (the admin): Checkstack rate-limits sign-ins, and the other live
 * suites sign in too.
 */
async function signUp({
  baseUrl,
  name,
  email,
}: {
  baseUrl: string;
  name: string;
  email: string;
}): Promise<string> {
  const response = await fetch(`${baseUrl}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: baseUrl },
    body: JSON.stringify({ name, email, password: TEAM_PASSWORD }),
  });
  if (!response.ok) throw new Error(`sign-up of ${email} failed: HTTP ${response.status}`);
  return response.headers
    .getSetCookie()
    .map(value => value.split(';')[0])
    .join('; ');
}

describeLive('instance overview against a live Checkstack', () => {
  const env = liveEnv;
  const admin = new CheckstackAdmin({ baseUrl: env.baseUrl });
  const embed = new EmbedProxy({ fetchImpl: fetch, baseUrl: env.baseUrl });

  let adminViewer: ConnectedViewer;
  let teamViewer: ConnectedViewer;
  let served: WidgetDescriptor[] = [];
  let groupId: string;
  let environmentName: string;
  let sharedClient: Awaited<ReturnType<typeof registerBackstageClient>>;

  const read = async <S extends OverviewSectionName>({
    viewer,
    section,
    filter,
  }: {
    viewer: ConnectedViewer;
    section: S;
    filter?: WidgetFilter;
  }) => {
    const envelope = await embed.resolveWidgetData({
      accessToken: viewer.tokens.accessToken,
      input: {
        widgetId: OVERVIEW_WIDGET_IDS[section],
        entityRef: VIEWER_REF,
        environment: 'production',
        ...(filter ? { filter } : {}),
      },
    });
    return { envelope, parsed: OVERVIEW_DATA_SCHEMAS[section].safeParse(envelope.data) };
  };

  const advertised = (section: OverviewSectionName): boolean =>
    served.some(descriptor => descriptor.id === OVERVIEW_WIDGET_IDS[section]);

  /** Run `body` when the server serves the section, skip (pass) otherwise. */
  const whenServed = async (
    section: OverviewSectionName,
    body: () => Promise<void>,
  ): Promise<void> => {
    if (advertised(section)) {
      await body();
      return;
    }
    if (EXPECT_OVERVIEW) {
      throw new Error(`${OVERVIEW_WIDGET_IDS[section]} is not served, and the run expects it.`);
    }
  };

  beforeAll(async () => {
    await admin.ensureAdmin({ email: env.adminEmail, password: env.adminPassword });
    await admin.enableOAuth();

    const system = async (name: string): Promise<string> =>
      (
        await admin.call<{ id: string }>({
          plugin: 'catalog',
          procedure: 'createSystem',
          input: { name, description: 'Overview contract system' },
        })
      ).id;
    const grantedId = await system(GRANTED);
    const otherId = await system(OTHER);
    const group = await admin.call<{ id: string }>({
      plugin: 'catalog',
      procedure: 'createGroup',
      input: { name: `Overview group ${SUFFIX}` },
    });
    groupId = group.id;
    await admin.call({
      plugin: 'catalog',
      procedure: 'addSystemToGroup',
      input: { groupId, systemId: grantedId },
    });
    // An environment only the granted system is attached to.
    environmentName = `ov-env-${SUFFIX}`;
    const environment = await admin.call<{ id: string }>({
      plugin: 'catalog',
      procedure: 'createEnvironment',
      input: { name: environmentName },
    });
    await admin.call({
      plugin: 'catalog',
      procedure: 'setSystemEnvironments',
      input: { systemId: grantedId, environmentIds: [environment.id] },
    });
    for (const [name, id] of [
      [GRANTED, grantedId],
      [OTHER, otherId],
    ] as const) {
      await admin.call({
        plugin: 'incident',
        procedure: 'createIncident',
        input: {
          title: `Incident on ${name}`,
          severity: 'minor',
          systemIds: [id],
          initialMessage: 'Investigating.',
        },
      });
      await admin.call({
        plugin: 'slo',
        procedure: 'createObjective',
        input: { systemId: id, target: 99.9, windowDays: 30 },
      });
    }

    // A member with ONLY a team grant: a role without any global read rule.
    const email = `team-${SUFFIX}@contract.test`;
    const teamCookie = await signUp({ baseUrl: env.baseUrl, name: 'Overview Team', email });
    const users = await admin.call<Array<{ id: string; email: string }>>({
      plugin: 'auth',
      procedure: 'getUsers',
    });
    const userId = users.find(user => user.email === email)?.id;
    if (!userId) throw new Error('the team user was not created');
    const role = await admin.call<{ id: string }>({
      plugin: 'auth',
      procedure: 'createCustomRole',
      input: {
        name: `Overview team member ${SUFFIX}`,
        basePreset: 'none',
        extraRules: ['embed.widget.read'],
      },
    });
    await admin.call({
      plugin: 'auth',
      procedure: 'updateUserRoles',
      input: { userId, roles: [role.id] },
    });
    const team = await admin.call<{ id: string }>({
      plugin: 'auth',
      procedure: 'createTeam',
      input: { name: `Overview team ${SUFFIX}` },
    });
    await admin.call({
      plugin: 'auth',
      procedure: 'addUserToTeam',
      input: { teamId: team.id, userId },
    });
    await admin.call({
      plugin: 'auth',
      procedure: 'writeRelation',
      input: {
        objectType: 'catalog.system',
        objectId: grantedId,
        teamId: team.id,
        relation: 'viewer',
      },
    });

    // One registered client serves every viewer: Checkstack rate-limits DCR.
    const registered = await registerBackstageClient({
      baseUrl: env.baseUrl,
      redirectBase: env.redirectBase,
      manageLinks: false,
    });
    const connect = (cookie: string): Promise<ConnectedViewer> =>
      connectViewer({
        baseUrl: env.baseUrl,
        sessionCookie: cookie,
        client: registered.client,
        redirectUri: registered.redirectUri,
        manageLinks: false,
      });
    sharedClient = registered;
    adminViewer = await connect(admin.sessionCookie);
    teamViewer = await connect(teamCookie);

    served = await embed.listWidgets({
      accessToken: adminViewer.tokens.accessToken,
      input: { surface: 'home', entityRef: VIEWER_REF, environment: 'production' },
    });
  }, 180_000);

  it('serves the overview widgets as instance scope on the home surface, all or none', () => {
    const present = Object.values(OVERVIEW_WIDGET_IDS).filter(id =>
      served.some(descriptor => descriptor.id === id),
    );
    const all = Object.keys(OVERVIEW_WIDGET_IDS).length;
    const allowed = EXPECT_OVERVIEW ? [all] : [0, all];
    expect(allowed).toContain(present.length);
    for (const descriptor of served.filter(candidate => present.includes(candidate.id as never))) {
      expect(descriptor.surface).toBe('home');
      expect(descriptor.scope).toBe('instance');
    }
  });

  it('serves a payload every section can parse, for an admin who sees the whole instance', async () => {
    const sectionNames = Object.keys(OVERVIEW_WIDGET_IDS) as OverviewSectionName[];
    const results = await Promise.all(
      sectionNames.map(async section => {
        let ok: boolean | undefined;
        await whenServed(section, async () => {
          ok = (await read({ viewer: adminViewer, section })).parsed.success;
        });
        return { section, ok };
      }),
    );
    // A section that is not served (rc.11) has no result; every served one parses.
    expect(results.filter(result => result.ok === false)).toEqual([]);
    await whenServed('incidents', async () => {
      const { parsed } = await read({ viewer: adminViewer, section: 'incidents' });
      const titles = incidentsOverviewDataSchema.parse(parsed.data).incidents.map(i => i.title);
      expect(titles).toEqual(
        expect.arrayContaining([`Incident on ${GRANTED}`, `Incident on ${OTHER}`]),
      );
    });
  }, 60_000);

  it('shows a team-scoped viewer only the systems their team can read', async () => {
    await whenServed('fleetHealth', async () => {
      const { parsed } = await read({ viewer: teamViewer, section: 'fleetHealth' });
      expect(fleetHealthDataSchema.parse(parsed.data).total).toBe(1);
    });
    await whenServed('systems', async () => {
      const { parsed } = await read({ viewer: teamViewer, section: 'systems' });
      const names = systemsOverviewDataSchema.parse(parsed.data).systems.map(s => s.name);
      expect(names).toEqual([GRANTED]);
    });
    await whenServed('incidents', async () => {
      const { parsed } = await read({ viewer: teamViewer, section: 'incidents' });
      const incidents = incidentsOverviewDataSchema.parse(parsed.data).incidents;
      expect(incidents.map(i => i.title)).toEqual([`Incident on ${GRANTED}`]);
      expect(incidents.flatMap(i => i.systems)).not.toContain(OTHER);
    });
    await whenServed('slo', async () => {
      const { parsed } = await read({ viewer: teamViewer, section: 'slo' });
      const objectives = sloOverviewDataSchema.parse(parsed.data).objectives;
      expect(objectives.map(o => o.system)).toEqual([GRANTED]);
    });
    await whenServed('problems', async () => {
      const { parsed } = await read({ viewer: teamViewer, section: 'problems' });
      expect(problemsOverviewDataSchema.safeParse(parsed.data).success).toBe(true);
    });
    await whenServed('anomalies', async () => {
      // Checkstack's own anomaly feed needs the global anomaly rule (a team
      // grant on a system does not open it), so the section is denied and renders
      // nothing for this viewer, exactly as in Checkstack.
      await expect(read({ viewer: teamViewer, section: 'anomalies' })).rejects.toBeInstanceOf(
        EmbedDeniedError,
      );
    });
    await whenServed('maintenance', async () => {
      const { parsed } = await read({ viewer: teamViewer, section: 'maintenance' });
      expect(maintenanceOverviewDataSchema.safeParse(parsed.data).success).toBe(true);
    });
  }, 60_000);

  it('narrows to a Checkstack group, and an unknown group matches nothing (empty, not denied)', async () => {
    await whenServed('systems', async () => {
      const inGroup = await read({ viewer: adminViewer, section: 'systems', filter: { groupId } });
      expect(
        systemsOverviewDataSchema.parse(inGroup.parsed.data).systems.map(s => s.name),
      ).toEqual([GRANTED]);
      const unknown = await read({
        viewer: adminViewer,
        section: 'systems',
        filter: { groupId: 'no-such-group' },
      });
      const data = systemsOverviewDataSchema.parse(unknown.parsed.data);
      expect(data.systems).toEqual([]);
      expect(data.total).toBe(0);
    });
  });

  it('reads one environment: only the systems attached to it', async () => {
    await whenServed('systems', async () => {
      const envelope = await embed.resolveWidgetData({
        accessToken: adminViewer.tokens.accessToken,
        input: {
          widgetId: OVERVIEW_WIDGET_IDS.systems,
          entityRef: VIEWER_REF,
          environment: environmentName,
        },
      });
      const names = systemsOverviewDataSchema.parse(envelope.data).systems.map(system => system.name);
      expect(names).toEqual([GRANTED]);
    });
  });

  it('names the readable systems of a problem and never another team\'s', async () => {
    await whenServed('problems', async () => {
      const { parsed } = await read({ viewer: teamViewer, section: 'problems' });
      const data = problemsOverviewDataSchema.parse(parsed.data);
      expect(data.problems.flatMap(problem => problem.systems)).not.toContain(OTHER);
    });
  });

  it('accepts mineOnly and only ever narrows', async () => {
    await whenServed('fleetHealth', async () => {
      const all = fleetHealthDataSchema.parse(
        (await read({ viewer: adminViewer, section: 'fleetHealth' })).parsed.data,
      );
      const mine = fleetHealthDataSchema.parse(
        (await read({ viewer: adminViewer, section: 'fleetHealth', filter: { mineOnly: true } }))
          .parsed.data,
      );
      expect(mine.total).toBeLessThanOrEqual(all.total);
    });
  });

  it('refuses a viewer who may read no system, instead of serving an empty overview', async () => {
    await whenServed('fleetHealth', async () => {
      const email = `nobody-${SUFFIX}@contract.test`;
      const nobodyCookie = await signUp({ baseUrl: env.baseUrl, name: 'Nobody', email });
      const users = await admin.call<Array<{ id: string; email: string }>>({
        plugin: 'auth',
        procedure: 'getUsers',
      });
      const userId = users.find(user => user.email === email)?.id ?? '';
      const role = await admin.call<{ id: string }>({
        plugin: 'auth',
        procedure: 'createCustomRole',
        input: {
          name: `Overview no access ${SUFFIX}`,
          basePreset: 'none',
          extraRules: ['embed.widget.read'],
        },
      });
      await admin.call({
        plugin: 'auth',
        procedure: 'updateUserRoles',
        input: { userId, roles: [role.id] },
      });
      const viewer = await connectViewer({
        baseUrl: env.baseUrl,
        sessionCookie: nobodyCookie,
        client: sharedClient.client,
        redirectUri: sharedClient.redirectUri,
        manageLinks: false,
      });
      await expect(read({ viewer, section: 'fleetHealth' })).rejects.toBeInstanceOf(
        EmbedDeniedError,
      );
    });
  }, 60_000);
});
