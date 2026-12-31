import {
  CHECKSTACK_WIDGET_IDS,
  OPTIONAL_SECTION_WIDGET_IDS,
  scopesAllowLinkManagement,
  SECTION_WIDGET_IDS,
  anomalySectionDataSchema,
  checkHistoryDataSchema,
  sloBurnDataSchema,
  healthChecksDataSchema,
  healthSummaryDataSchema,
  incidentsDataSchema,
  maintenanceDataSchema,
  problemsDataSchema,
  sloDataSchema,
  type EntityLink,
  type LinkReview,
  type WidgetDescriptor,
  type WidgetSurface,
} from '@checkstack/backstage-plugin-common';

import { EmbedDeniedError, EmbedProxy } from '../embed-proxy';
import { LinkReviewProxy } from '../link-review-proxy';
import { fetchCurrentUserProfile } from '../profile';
import { CheckstackAdmin, waitFor } from './checkstack-admin';
import { describeLive, liveEnv } from './env';
import {
  FIXTURE_TOKEN,
  fixtureEntities,
  startFixtureCatalog,
  type FixtureCatalog,
} from './fixture-catalog';
import {
  connectViewer,
  registerBackstageClient,
  type ConnectedViewer,
} from './oauth-flow';

/**
 * The integration half of the drift guard: the plugin's REAL code (DCR, OAuth,
 * the embed and link-review proxies, the zod validation of every response) run
 * against a live Checkstack. It fails when Checkstack changes something the
 * plugin depends on: a procedure, a response shape, an OAuth scope or a widget
 * the plugin names.
 */

const ENTITY_REF = 'component:default/checkout-api';
const IMPORTED_REF = 'component:default/ledger-service';
const VIEWER_REF = 'user:default/contract-viewer';
const SYSTEM_NAME = 'Contract Checkout';
// Named like the annotated component (`checkout-api`), so Checkstack suggests it.
const SUGGESTED_SYSTEM_NAME = 'Checkout API';

describeLive('plugin against a live Checkstack', () => {
  const env = liveEnv;
  const admin = new CheckstackAdmin({ baseUrl: env.baseUrl });
  const embed = new EmbedProxy({ fetchImpl: fetch, baseUrl: env.baseUrl });
  const links = new LinkReviewProxy({ fetchImpl: fetch, baseUrl: env.baseUrl });

  let catalog: FixtureCatalog;
  let systemId: string;
  let suggestedSystemId: string;
  let readOnly: ConnectedViewer;
  let manager: ConnectedViewer;

  beforeAll(async () => {
    await admin.ensureAdmin({ email: env.adminEmail, password: env.adminPassword });

    await admin.enableOAuth();

    // The Checkstack system the annotated component links to, with data every
    // default widget can render.
    const existing = await admin.call<{ systems: Array<{ id: string; name: string }> }>({
      plugin: 'catalog',
      procedure: 'listSystems',
    });
    systemId =
      existing.systems.find(system => system.name === SYSTEM_NAME)?.id ??
      (
        await admin.call<{ id: string }>({
          plugin: 'catalog',
          procedure: 'createSystem',
          input: { name: SYSTEM_NAME, description: 'Contract suite system' },
        })
      ).id;
    await seedSystemData({ admin, systemId });
    suggestedSystemId =
      existing.systems.find(system => system.name === SUGGESTED_SYSTEM_NAME)?.id ??
      (
        await admin.call<{ id: string }>({
          plugin: 'catalog',
          procedure: 'createSystem',
          input: { name: SUGGESTED_SYSTEM_NAME },
        })
      ).id;

    // Import: Checkstack reads this stub catalog like a Backstage catalog.
    catalog = await startFixtureCatalog({
      entities: fixtureEntities({ linkedSystemId: systemId }),
      host: env.fixtureHost,
      port: env.fixturePort,
    });
    const { id: providerId } = await admin.call<{ id: string }>({
      plugin: 'gitops',
      procedure: 'createProvider',
      input: {
        type: 'backstage.import',
        config: {
          target: catalog.url,
          displayName: 'Contract suite catalog',
          authToken: FIXTURE_TOKEN,
          namespaces: ['default'],
          kinds: ['component'],
          createTeamPerOwnerGroup: true,
        },
      },
    });
    await admin.call({ plugin: 'gitops', procedure: 'triggerSync', input: { providerId } });
    await waitFor({
      what: 'the imported system "Ledger service"',
      check: async () => {
        const { systems } = await admin.call<{ systems: Array<{ name: string }> }>({
          plugin: 'catalog',
          procedure: 'listSystems',
        });
        return systems.some(system => system.name === 'Ledger service') ? true : undefined;
      },
    });

    // The viewer connection, twice: read-only (the default) and link-managing.
    const readOnlyClient = await registerBackstageClient({
      baseUrl: env.baseUrl,
      redirectBase: env.redirectBase,
      manageLinks: false,
    });
    readOnly = await connectViewer({
      baseUrl: env.baseUrl,
      sessionCookie: admin.sessionCookie,
      client: readOnlyClient.client,
      redirectUri: readOnlyClient.redirectUri,
      manageLinks: false,
    });
    const managerClient = await registerBackstageClient({
      baseUrl: env.baseUrl,
      redirectBase: env.redirectBase,
      manageLinks: true,
    });
    manager = await connectViewer({
      baseUrl: env.baseUrl,
      sessionCookie: admin.sessionCookie,
      client: managerClient.client,
      redirectUri: managerClient.redirectUri,
      manageLinks: true,
    });
  }, 180_000);

  afterAll(async () => {
    await catalog?.close();
  });

  describe('DCR and OAuth', () => {
    it('registers a confidential client and receives tokens', () => {
      expect(readOnly.clientId).toBeTruthy();
      expect(readOnly.tokens.accessToken).toBeTruthy();
      expect(readOnly.tokens.refreshToken).toBeTruthy();
    });

    it('grants a read-only connection by default', () => {
      expect(readOnly.scopes).toEqual(
        expect.arrayContaining(['checkstack:read', 'checkstack:write:none']),
      );
      expect(readOnly.scopes).not.toContain('catalog.system.manage');
      expect(readOnly.scopes).not.toContain('checkstack:write');
    });

    it('grants the link-management rule only when it was asked for, at the level that changes', () => {
      expect(manager.scopes).toEqual(
        expect.arrayContaining(['catalog.system.manage', 'checkstack:level:safe']),
      );
      expect(manager.scopes).not.toContain('checkstack:level:all');
      expect(manager.scopes).not.toContain('checkstack:write');
      expect(manager.scopes).not.toContain('checkstack:write:safe');
      expect(scopesAllowLinkManagement({ scopes: manager.scopes })).toBe(true);
      expect(scopesAllowLinkManagement({ scopes: readOnly.scopes })).toBe(false);
    });

    it('reads the viewer profile as the viewer', async () => {
      const profile = await fetchCurrentUserProfile({
        fetchImpl: fetch,
        baseUrl: env.baseUrl,
        accessToken: readOnly.tokens.accessToken,
      });
      expect(profile?.email).toBe(env.adminEmail);
    });
  });

  describe('widgets', () => {
    const resolveSurface = async ({
      surface,
      entityRef,
    }: {
      surface: WidgetSurface;
      entityRef: string;
    }): Promise<WidgetDescriptor[]> =>
      embed.listWidgets({
        accessToken: readOnly.tokens.accessToken,
        input: { surface, entityRef, environment: 'production' },
      });

    it.each([
      ['entity-section', ENTITY_REF],
      ['entity-card', ENTITY_REF],
      ['home', VIEWER_REF],
    ] as const)(
      'serves every known %s widget and resolves its data',
      async (surface, entityRef) => {
        const descriptors = await resolveSurface({ surface, entityRef });
        const served = descriptors.map(descriptor => descriptor.id);
        // Every widget the plugin names is still served (a rename shows here).
        expect(served).toEqual(expect.arrayContaining([...CHECKSTACK_WIDGET_IDS[surface]]));

        // Every served widget (named or new) returns a valid, bounded envelope.
        for (const descriptor of descriptors) {
          const envelope = await embed.resolveWidgetData({
            accessToken: readOnly.tokens.accessToken,
            input: { widgetId: descriptor.id, entityRef, environment: 'production' },
          });
          expect(envelope.widgetId).toBe(descriptor.id);
          expect(Object.keys(envelope.data).length).toBeGreaterThanOrEqual(0);
        }
      },
      60_000,
    );

    // The entity cards render these payloads with their own shapes. A Checkstack
    // release that changes one fails here, before it fails in a browser.
    describe('entity cards', () => {
      const cardSchemas = {
        'healthcheck.healthSection': healthSummaryDataSchema,
        'healthcheck.checks': healthChecksDataSchema,
        'problems.openSection': problemsDataSchema,
        'incident.open': incidentsDataSchema,
        'maintenance.forEntity': maintenanceDataSchema,
        'slo.budget': sloDataSchema,
      } as const;

      const readCard = async ({
        entityRef,
        widgetId,
      }: {
        entityRef: string;
        widgetId: keyof typeof cardSchemas;
      }) => {
        const envelope = await embed.resolveWidgetData({
          accessToken: readOnly.tokens.accessToken,
          input: { widgetId, entityRef, environment: 'production' },
        });
        return cardSchemas[widgetId].safeParse(envelope.data);
      };

      it('names every widget the cards read, and the schemas cover them all', () => {
        const ids = Object.values(SECTION_WIDGET_IDS)
          .flat()
          .filter(id => !OPTIONAL_SECTION_WIDGET_IDS.includes(id));
        expect(ids.sort()).toEqual(Object.keys(cardSchemas).sort());
        for (const id of ids) {
          expect(CHECKSTACK_WIDGET_IDS['entity-section']).toContain(id);
        }
      });

      it('parses every card payload of a system with data in every section', async () => {
        for (const widgetId of Object.keys(cardSchemas) as Array<keyof typeof cardSchemas>) {
          const parsed = await readCard({ entityRef: ENTITY_REF, widgetId });
          expect({ widgetId, ok: parsed.success }).toEqual({ widgetId, ok: true });
        }
        const incidents = incidentsDataSchema.parse(
          (
            await embed.resolveWidgetData({
              accessToken: readOnly.tokens.accessToken,
              input: { widgetId: 'incident.open', entityRef: ENTITY_REF, environment: 'production' },
            })
          ).data,
        );
        expect(incidents.incidents.map(incident => incident.title)).toContain(
          'Contract suite incident',
        );
        const maintenance = maintenanceDataSchema.parse(
          (
            await embed.resolveWidgetData({
              accessToken: readOnly.tokens.accessToken,
              input: { widgetId: 'maintenance.forEntity', entityRef: ENTITY_REF, environment: 'production' },
            })
          ).data,
        );
        expect(maintenance.windows.map(window => window.title)).toContain(
          'Contract suite maintenance',
        );
      }, 60_000);

      it('parses the optional entity widgets', async () => {
        const optional = {
          'healthcheck.checkHistory': checkHistoryDataSchema,
          'anomaly.activeSection': anomalySectionDataSchema,
          'slo.burn': sloBurnDataSchema,
        } as const;
        expect(Object.keys(optional).sort()).toEqual([...OPTIONAL_SECTION_WIDGET_IDS].sort());
        const served = (
          await resolveSurface({ surface: 'entity-section', entityRef: ENTITY_REF })
        ).map(descriptor => descriptor.id);
        expect(served).toEqual(expect.arrayContaining([...OPTIONAL_SECTION_WIDGET_IDS]));
        const results = await Promise.all(
          Object.entries(optional).map(async ([widgetId, schema]) => {
            const envelope = await embed.resolveWidgetData({
              accessToken: readOnly.tokens.accessToken,
              input: { widgetId, entityRef: ENTITY_REF, environment: 'production' },
            });
            return { widgetId, ok: schema.safeParse(envelope.data).success };
          }),
        );
        expect(results.filter(result => !result.ok)).toEqual([]);
      }, 60_000);

      it('parses the payload of every card widget Checkstack serves for a quiet system', async () => {
        const served = (
          await resolveSurface({ surface: 'entity-section', entityRef: IMPORTED_REF })
        ).map(descriptor => descriptor.id);
        const known = served.filter(
          (id): id is keyof typeof cardSchemas => id in cardSchemas,
        );
        expect(known.length).toBeGreaterThan(0);
        for (const widgetId of known) {
          const parsed = await readCard({ entityRef: IMPORTED_REF, widgetId });
          expect({ widgetId, ok: parsed.success }).toEqual({ widgetId, ok: true });
        }
        expect(known).toContain('problems.openSection');
        const problems = problemsDataSchema.parse(
          (
            await embed.resolveWidgetData({
              accessToken: readOnly.tokens.accessToken,
              input: { widgetId: 'problems.openSection', entityRef: IMPORTED_REF, environment: 'production' },
            })
          ).data,
        );
        expect(problems.open).toBe(0);
      }, 60_000);
    });

    it('links the annotated and the imported entity', async () => {
      const resolved: EntityLink[] = await waitFor({
        what: 'the annotation and imported links',
        check: async () => {
          const result = await embed.resolveEntityLinks({
            accessToken: readOnly.tokens.accessToken,
            input: { entityRefs: [ENTITY_REF, IMPORTED_REF], environment: 'production' },
          });
          const hasBoth =
            result.some(l => l.entityRef === ENTITY_REF && l.provenance === 'annotation') &&
            result.some(l => l.entityRef === IMPORTED_REF && l.provenance === 'imported');
          return hasBoth ? result : undefined;
        },
        timeoutMs: 120_000,
      });
      expect(resolved.find(l => l.entityRef === ENTITY_REF)?.systemId).toBe(systemId);
    }, 150_000);
  });

  describe('link review', () => {
    const review = (): Promise<LinkReview> =>
      links.listLinkReview({ accessToken: manager.tokens.accessToken });

    it('lists the claims for a read-only viewer, who cannot change them', async () => {
      const read = await links.listLinkReview({
        accessToken: readOnly.tokens.accessToken,
      });
      expect(read.claims.map(claim => claim.entityRef)).toContain(ENTITY_REF);
      await expect(
        links.rejectEntityLink({
          accessToken: readOnly.tokens.accessToken,
          input: { entityRef: ENTITY_REF, systemId },
        }),
      ).rejects.toBeInstanceOf(EmbedDeniedError);
    });

    it('rejects, restores and re-reads a link as a link manager', async () => {
      expect((await review()).claims.map(c => c.entityRef)).toContain(ENTITY_REF);

      const rejected = await links.rejectEntityLink({
        accessToken: manager.tokens.accessToken,
        input: { entityRef: ENTITY_REF, systemId, reason: 'contract suite' },
      });
      expect(rejected.ignored).toBe(true);
      const afterReject = await review();
      expect(afterReject.ignored.map(c => c.entityRef)).toContain(ENTITY_REF);
      expect(afterReject.claims.map(c => c.entityRef)).not.toContain(ENTITY_REF);

      const entry = await links.getLinkReviewEntry({
        accessToken: manager.tokens.accessToken,
        input: { entityRef: ENTITY_REF, systemId },
      });
      expect(entry?.ignored).toBe(true);

      const restored = await links.restoreEntityLink({
        accessToken: manager.tokens.accessToken,
        input: { entityRef: ENTITY_REF, systemId },
      });
      expect(restored.restored).toBe(true);
      expect((await review()).claims.map(c => c.entityRef)).toContain(ENTITY_REF);
    });

    it('accepts a suggested link', async () => {
      // Suggestions are made for entities Checkstack already knows, against the
      // systems they are not linked to yet.
      const suggestion = await waitFor({
        what: 'a name suggestion for checkout-api',
        check: async () =>
          (await review()).suggestions.find(
            s => s.entityRef === ENTITY_REF && s.systemId === suggestedSystemId,
          ),
        timeoutMs: 120_000,
      });
      expect(suggestion.reason).toBe('similar-name');

      const accepted = await links.acceptSuggestedLink({
        accessToken: manager.tokens.accessToken,
        input: {
          entityRef: ENTITY_REF,
          systemId: suggestedSystemId,
          location: 'accepted by the contract suite',
        },
      });
      expect(accepted.systemId).toBe(suggestedSystemId);
      expect(accepted.ignored).toBe(false);
      expect(
        (await review()).suggestions.filter(s => s.systemId === suggestedSystemId),
      ).toEqual([]);
    }, 150_000);
  });
});

/** Give the system data every default widget can render. */
async function seedSystemData({
  admin,
  systemId,
}: {
  admin: CheckstackAdmin;
  systemId: string;
}): Promise<void> {
  const now = Date.now();
  await admin.call({
    plugin: 'incident',
    procedure: 'createIncident',
    input: {
      title: 'Contract suite incident',
      severity: 'minor',
      systemIds: [systemId],
      initialMessage: 'Investigating.',
    },
  });
  await admin.call({
    plugin: 'maintenance',
    procedure: 'createMaintenance',
    input: {
      title: 'Contract suite maintenance',
      systemIds: [systemId],
      startAt: new Date(now + 3_600_000).toISOString(),
      endAt: new Date(now + 7_200_000).toISOString(),
    },
    meta: [
      [1, 'startAt'],
      [1, 'endAt'],
    ],
  });
  await admin.call({
    plugin: 'slo',
    procedure: 'createObjective',
    input: { systemId, target: 99.9, windowDays: 30 },
  });
  await admin.call({
    plugin: 'healthcheck',
    procedure: 'createAndAssign',
    input: {
      configuration: {
        name: 'Contract suite check',
        strategyId: 'healthcheck-http.http',
        config: { url: 'http://localhost:3000/api/auth/ok', method: 'GET', timeout: 5000 },
        intervalSeconds: 60,
        collectors: [],
      },
      systemId,
      enabled: true,
    },
  });
  // "My systems" on the home surface lists the systems the viewer follows.
  await admin.call({
    plugin: 'notification',
    procedure: 'setFollow',
    input: {
      targetTypeId: 'catalog.system',
      resourceKey: systemId,
      setting: { mode: 'follow', alertTypeIds: null, minImportance: 'info' },
    },
  });
}
