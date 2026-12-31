import '@backstage/ui/css/styles.css';
import '../plugins/plugin/src/renderer/tokens.module.css';
import './visual.css';

import type { WidgetLayout } from '../plugins/common/src/index';
import { ApiProvider } from '@backstage/core-app-api';
import type { ApiHolder, ApiRef } from '@backstage/frontend-plugin-api';
import { catalogApiRef, EntityProvider } from '@backstage/plugin-catalog-react';
import type { Entity } from '@backstage/catalog-model';
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';

import { checkstackApiRef } from '../plugins/plugin/src/api/client';
import { ConnectCheckstack } from '../plugins/plugin/src/surfaces/ConnectCheckstack';
import { EntityCheckstackCard } from '../plugins/plugin/src/surfaces/EntityCheckstackCard';
import { EntityCheckstackTab } from '../plugins/plugin/src/entity/EntityCheckstackTab';
import { HomeWidgetContent } from '../plugins/plugin/src/surfaces/HomeWidgets';
import { LinkReviewView } from '../plugins/plugin/src/surfaces/LinkReviewView';
import { PersonalConnection } from '../plugins/plugin/src/surfaces/PersonalConnection';
import { SetupCheckerPage } from '../plugins/plugin/src/surfaces/SetupCheckerPage';
import { WidgetBody } from '../plugins/plugin/src/surfaces/WidgetCard';
import { EntityHealthCard } from '../plugins/plugin/src/entity/HealthCard';
import { EntityIncidentsCard } from '../plugins/plugin/src/entity/IncidentsCard';
import { EntityProblemsCard } from '../plugins/plugin/src/entity/ProblemsCard';
import { EntitySloCard } from '../plugins/plugin/src/entity/SloCard';
import {
  NOW as CARD_NOW,
  quietData,
  fullBusyData,
  fullEntityDescriptors,
  scriptedApi,
  type ScriptedApiOptions,
} from '../plugins/plugin/src/entity/testApi';
import { OverviewPage, type OverviewPageSection } from '../plugins/plugin/src/overview/OverviewPage';
import { OverviewAnomaliesSection } from '../plugins/plugin/src/overview/AnomaliesSection';
import { OverviewFleetHealthSection } from '../plugins/plugin/src/overview/FleetHealthSection';
import { OverviewIncidentsSection } from '../plugins/plugin/src/overview/IncidentsSection';
import { OverviewMaintenanceSection } from '../plugins/plugin/src/overview/MaintenanceSection';
import { OverviewProblemsSection } from '../plugins/plugin/src/overview/ProblemsSection';
import { OverviewSloSection } from '../plugins/plugin/src/overview/SloSection';
import { OverviewSystemsSection } from '../plugins/plugin/src/overview/SystemsSection';
import {
  NOW as OVERVIEW_NOW,
  overviewApi,
  quietOverviewData,
  homeDescriptorsWithoutOverview,
  type OverviewApiOptions,
} from '../plugins/plugin/src/overview/testApi';
import { WidgetRenderer } from '../plugins/plugin/src/renderer/WidgetRenderer';
import {
  BarChart,
  Divider,
  Gauge,
  HeatStrip,
  KeyValueList,
  Sparkline,
  StatusDot,
  TimeSeries,
  ToneBadge,
  WidgetList,
  WidgetTable,
} from '../plugins/plugin/src/renderer/primitives';
import {
  entityCardWidgets,
  entityEnvelopes,
  entityWidgets,
  homeWidgets,
  links,
  mockApi,
} from './fixtures';

const NOW = Date.parse('2026-12-11T22:00:00.000Z');

const entity: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: 'payments-api',
    namespace: 'default',
    annotations: { 'checkstack.dev/system-id': 'sys_payments' },
  },
  spec: { type: 'service', owner: 'payments-team', lifecycle: 'production' },
};

/** Every element of the vocabulary in one layout. */
const elementLayout: WidgetLayout = {
  version: 1,
  root: {
    type: 'stack',
    children: [
      {
        type: 'row',
        wrap: true,
        children: [
          { type: 'stat', label: 'Open problems', value: { path: 'openProblems' }, tone: 'warning' },
          { type: 'bigNumber', value: { path: 'availability', format: 'percent' }, label: 'SLO availability' },
          { type: 'badge', text: 'Open', tone: 'info' },
          { type: 'statusDot', tone: 'success', label: 'Healthy' },
          { type: 'icon', name: 'check-circle' },
        ],
      },
      { type: 'divider', label: 'Details' },
      { type: 'text', markdown: 'A **sanitised** markdown block with a [link](https://checkstack.example.com).' },
      {
        type: 'keyValue',
        items: [
          { key: 'Owner', value: { path: 'owner' } },
          { key: 'Budget left', value: { path: 'budgetLeft', format: 'percent' }, tone: 'warning' },
        ],
      },
      { type: 'list', items: { path: 'problems' } },
      {
        type: 'table',
        columns: [
          { key: 'name', label: 'Check' },
          { key: 'detail', label: 'Result' },
        ],
        rows: { path: 'checks' },
      },
      { type: 'progress', value: { path: 'budgetLeft' }, max: { path: 'budgetTotal' }, label: 'Budget used' },
      { type: 'sparkline', data: { path: 'latency' }, tone: 'info' },
      { type: 'timeSeries', data: { path: 'series' }, tone: 'info' },
      { type: 'bar', data: { path: 'bySeverity' } },
      { type: 'heatStrip', data: { path: 'uptime' }, scale: ['success', 'warning', 'danger'] },
      { type: 'link', text: 'Open in Checkstack', href: 'https://checkstack.example.com/systems/sys_payments' },
      {
        type: 'columns',
        columns: [
          { width: 1, children: [{ type: 'text', markdown: 'Column one' }] },
          { width: 2, children: [{ type: 'text', markdown: 'Column two' }] },
        ],
      },
      {
        type: 'grid',
        columns: 3,
        children: [
          { type: 'badge', text: 'One' },
          { type: 'badge', text: 'Two' },
          { type: 'badge', text: 'Three' },
        ],
      },
      {
        type: 'section',
        title: 'A section',
        description: 'With a description',
        children: [{ type: 'text', markdown: 'Section body' }],
      },
    ],
  },
};

const elementData: Record<string, unknown> = {
  openProblems: 2,
  availability: 0.9982,
  owner: 'payments-team',
  budgetLeft: 41,
  budgetTotal: 100,
  latency: [12, 18, 14, 22, 19, 31, 26, 24, 20, 17],
  series: [
    { at: '2026-12-11T18:00:00Z', value: 12 },
    { at: '2026-12-11T19:00:00Z', value: 20 },
    { at: '2026-12-11T20:00:00Z', value: 17 },
    { at: '2026-12-11T21:00:00Z', value: 28 },
    { at: '2026-12-11T22:00:00Z', value: 22 },
  ],
  bySeverity: [
    { label: 'critical', value: 1, tone: 'danger' },
    { label: 'warning', value: 2, tone: 'warning' },
    { label: 'info', value: 4, tone: 'info' },
  ],
  uptime: Array.from({ length: 30 }, (_, index) => ({
    label: `d${index + 1}`,
    value: 96 + Math.round(Math.sin(index / 3) * 4),
  })),
  problems: [
    { title: 'p95 latency above 800 ms', subtitle: 'Critical - Open - 12 min ago', tone: 'danger' },
    { title: 'Error spike in payments logs', subtitle: 'Warning - Recovering - 3 h ago', tone: 'warning' },
  ],
  checks: [
    { name: 'HTTP /healthz', detail: '200 in 42 ms' },
    { name: 'Checkout flow', detail: 'Degraded: response time 1.4 s' },
  ],
};

/** The primitives BUI lacks, one by one. */
function PrimitiveGallery() {
  return (
    <div className="grid">
      <ToneBadge text="Suggested" tone="info" />
      <ToneBadge text="Exact" tone="success" />
      <ToneBadge text="Ambiguous" tone="warning" />
      <ToneBadge text="Critical" tone="danger" />
      <StatusDot tone="success" label="Healthy" />
      <StatusDot tone="warning" label="Degraded" />
      <StatusDot tone="danger" label="Critical" />
      <Divider label="Divider" />
      <KeyValueList
        items={[
          { key: 'Owner', value: 'payments-team' },
          { key: 'Budget', value: '41%', tone: 'warning' },
        ]}
      />
      <Gauge value={41} max={100} label="Budget used" valueText="41%" />
      <Sparkline values={[12, 18, 14, 22, 19, 31, 26, 24]} />
      <TimeSeries
        points={[
          { at: 'a', value: 12 },
          { at: 'b', value: 20 },
          { at: 'c', value: 17 },
          { at: 'd', value: 28 },
        ]}
      />
      <BarChart
        bars={[
          { label: 'critical', value: 1, tone: 'danger' },
          { label: 'warning', value: 2, tone: 'warning' },
          { label: 'info', value: 4, tone: 'info' },
        ]}
      />
      <HeatStrip
        cells={Array.from({ length: 30 }, (_, index) => ({
          label: `d${index + 1}`,
          value: 96 + Math.round(Math.sin(index / 3) * 4),
        }))}
        scale={['success', 'warning', 'danger']}
      />
      <WidgetList
        items={[
          { title: 'p95 latency above 800 ms', subtitle: 'Critical - 12 min ago', tone: 'danger' },
          { title: 'Error spike in payments logs', subtitle: 'Warning - 3 h ago', tone: 'warning' },
        ]}
      />
      <WidgetTable
        columns={[
          { key: 'name', label: 'Check' },
          { key: 'detail', label: 'Result' },
        ]}
        rows={[
          { name: 'HTTP /healthz', detail: '200 in 42 ms' },
          { name: 'Checkout flow', detail: 'Degraded: response time 1.4 s' },
        ]}
      />
    </div>
  );
}

/** A named surface rendered in light and dark. */
function Shot({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section className="shotGroup">
      <h2 className="shotTitle">{name}</h2>
      <div className="shotRow">
        <div className="shot" data-shot={`${name}-light`}>
          <div className="frame">{children}</div>
        </div>
        <div className="shot" data-shot={`${name}-dark`} data-theme-mode="dark">
          <div className="frame">{children}</div>
        </div>
      </div>
    </section>
  );
}

const catalogApi = {
  getEntities: async () => ({
    items: links.map(link => ({
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: {
        name: link.entityRef.split('/')[1],
        namespace: 'default',
      },
      spec: {},
    })),
  }),
};

/**
 * A minimal ApiHolder for the visual page, so the real surfaces render against
 * mock data without a full Backstage app. `visual/` is a dev-only harness and is
 * never published.
 */
const apiMap = new Map<string, unknown>([
  [checkstackApiRef.id, mockApi],
  [catalogApiRef.id, catalogApi],
]);
const apiHolder: ApiHolder = {
  get: <T,>(ref: ApiRef<T>): T | undefined => {
    const entry = apiMap.get(ref.id);
    return entry === undefined ? undefined : (entry as T);
  },
};

type CardName = 'health' | 'problems' | 'incidents' | 'slo';

/** The Checkstack cards against a scripted Checkstack (the entity-card tests' API). */
function CardsApi({
  options,
  children,
}: {
  options: ScriptedApiOptions;
  children: ReactNode;
}) {
  const scripted = scriptedApi(options);
  const holder: ApiHolder = {
    get: <T,>(ref: ApiRef<T>): T | undefined =>
      ref.id === checkstackApiRef.id ? (scripted as unknown as T) : apiHolder.get(ref),
  };
  return <ApiProvider apis={holder}>{children}</ApiProvider>;
}

function OverviewApiProvider({
  options,
  children,
}: {
  options: OverviewApiOptions;
  children: ReactNode;
}) {
  const scripted = overviewApi(options);
  const holder: ApiHolder = {
    get: <T,>(ref: ApiRef<T>): T | undefined =>
      ref.id === checkstackApiRef.id ? (scripted as unknown as T) : apiHolder.get(ref),
  };
  return <ApiProvider apis={holder}>{children}</ApiProvider>;
}

const overviewSections = (props: { bare?: boolean } = {}): OverviewPageSection[] => {
  const common = { now: OVERVIEW_NOW, ...props };
  return [
    { key: 'overview-section:checkstack/fleet-health', width: 'full', element: <OverviewFleetHealthSection {...common} /> },
    { key: 'overview-section:checkstack/systems', width: 'full', element: <OverviewSystemsSection {...common} /> },
    { key: 'overview-section:checkstack/problems', element: <OverviewProblemsSection {...common} /> },
    { key: 'overview-section:checkstack/anomalies', element: <OverviewAnomaliesSection {...common} /> },
    { key: 'overview-section:checkstack/incidents', element: <OverviewIncidentsSection {...common} /> },
    { key: 'overview-section:checkstack/maintenance', element: <OverviewMaintenanceSection {...common} /> },
    { key: 'overview-section:checkstack/slo', element: <OverviewSloSection {...common} /> },
  ];
};

function OverviewStates({ options }: { options: OverviewApiOptions }) {
  return (
    <OverviewApiProvider options={options}>
      <div className="cardRow">
        <OverviewProblemsSection now={OVERVIEW_NOW} />
        <OverviewSloSection now={OVERVIEW_NOW} />
      </div>
    </OverviewApiProvider>
  );
}

function CardRow({ only }: { only?: CardName[] }) {
  const show = (name: CardName) => !only || only.includes(name);
  const props = { entityRef: 'component:default/checkout-api', now: CARD_NOW };
  return (
    <div className="cardRow">
      {show('health') ? <EntityHealthCard {...props} /> : null}
      {show('problems') ? <EntityProblemsCard {...props} /> : null}
      {show('incidents') ? <EntityIncidentsCard {...props} /> : null}
      {show('slo') ? <EntitySloCard {...props} /> : null}
    </div>
  );
}

function Gallery() {
  const descriptor = entityWidgets[0];
  return (
    <ApiProvider apis={apiHolder}>
      <div className="page">
        <h1 className="pageTitle">Checkstack Backstage plugin: every element and every surface</h1>

        <Shot name="primitives">
          <PrimitiveGallery />
        </Shot>

        <Shot name="elements">
          <WidgetRenderer layout={elementLayout} data={elementData} now={NOW} />
        </Shot>

        <Shot name="states">
          <div className="grid">
            <WidgetBody descriptor={descriptor} state={{ kind: 'loading' }} />
            <WidgetBody
              descriptor={descriptor}
              state={{ kind: 'empty', text: 'No problems you can see' }}
            />
            <WidgetBody
              descriptor={descriptor}
              state={{ kind: 'error', message: 'Checkstack is unreachable.', staleFreshAt: '2026-12-11T14:02:00.000Z' }}
            />
            <div className="deniedNote">
              denied renders nothing
              <WidgetBody descriptor={descriptor} state={{ kind: 'denied' }} />
            </div>
          </div>
        </Shot>

        <Shot name="connect">
          <ConnectCheckstack onConnect={() => {}} />
        </Shot>

        <Shot name="entity-tab">
          <CardsApi options={{}}>
            <EntityProvider entity={entity}>
              <EntityCheckstackTab />
            </EntityProvider>
          </CardsApi>
        </Shot>

        <Shot name="entity-cards">
          <CardsApi options={{}}>
            <CardRow />
          </CardsApi>
        </Shot>

        <Shot name="entity-cards-rc12">
          <CardsApi options={{ served: fullEntityDescriptors, data: fullBusyData }}>
            <CardRow />
          </CardsApi>
        </Shot>

        <Shot name="entity-cards-quiet">
          <CardsApi options={{ data: quietData }}>
            <CardRow />
          </CardsApi>
        </Shot>

        <Shot name="entity-cards-not-linked">
          <CardsApi options={{ links: [] }}>
            <CardRow only={['health', 'problems']} />
          </CardsApi>
        </Shot>

        <Shot name="entity-cards-needs-connect">
          <CardsApi options={{ connected: false }}>
            <CardRow only={['health']} />
          </CardsApi>
        </Shot>

        <Shot name="entity-cards-error">
          <CardsApi
            options={{
              failing: ['problems.openSection', 'healthcheck.checks', 'slo.budget'],
            }}
          >
            <CardRow />
          </CardsApi>
        </Shot>

        <Shot name="entity-cards-loading">
          <CardsApi options={{ hang: true }}>
            <CardRow only={['health', 'slo']} />
          </CardsApi>
        </Shot>

        <Shot name="entity-cards-denied">
          <div className="deniedNote">
            a viewer who may read nothing sees no card (nothing renders between the notes)
            <CardsApi options={{ served: [] }}>
              <CardRow />
            </CardsApi>
            end of the denied row
          </div>
        </Shot>

        <Shot name="overview-page">
          <OverviewApiProvider options={{}}>
            <OverviewPage sections={overviewSections()} />
          </OverviewApiProvider>
        </Shot>

        <Shot name="overview-page-quiet">
          <OverviewApiProvider options={{ data: quietOverviewData }}>
            <OverviewPage sections={overviewSections()} />
          </OverviewApiProvider>
        </Shot>

        <Shot name="overview-page-capped">
          <OverviewApiProvider
            options={{
              truncated: ['healthcheck.systemsOverview', 'problems.openOverview'],
            }}
          >
            <OverviewPage
              filter={{ mineOnly: true }}
              sections={overviewSections().filter(section => /systems|problems/.test(section.key))}
            />
          </OverviewApiProvider>
        </Shot>

        <Shot name="overview-page-rc11">
          <OverviewApiProvider options={{ served: homeDescriptorsWithoutOverview }}>
            <OverviewPage sections={overviewSections()} />
          </OverviewApiProvider>
        </Shot>

        <Shot name="overview-page-needs-connect">
          <OverviewApiProvider options={{ connected: false }}>
            <OverviewPage sections={overviewSections()} />
          </OverviewApiProvider>
        </Shot>

        <Shot name="overview-page-no-access">
          <OverviewApiProvider
            options={{
              denied: [
                'healthcheck.fleetHealth',
                'healthcheck.systemsOverview',
                'problems.openOverview',
                'anomaly.activeOverview',
                'incident.activeOverview',
                'maintenance.overview',
                'slo.budgetOverview',
              ],
            }}
          >
            <OverviewPage sections={overviewSections()} />
          </OverviewApiProvider>
        </Shot>

        <Shot name="overview-page-unreachable">
          <OverviewApiProvider options={{ connectionError: 'Checkstack is unreachable' }}>
            <OverviewPage sections={overviewSections()} />
          </OverviewApiProvider>
        </Shot>

        <Shot name="overview-section-error">
          <OverviewStates options={{ failing: ['problems.openOverview', 'slo.budgetOverview'] }} />
        </Shot>

        <Shot name="overview-section-unsupported">
          <OverviewStates options={{ served: homeDescriptorsWithoutOverview }} />
        </Shot>

        <Shot name="overview-section-needs-connect">
          <OverviewStates options={{ connected: false }} />
        </Shot>

        <Shot name="overview-section-loading">
          <OverviewStates options={{ hang: true }} />
        </Shot>

        <Shot name="overview-section-generic">
          <OverviewStates
            options={{
              data: {
                'problems.openOverview': { unexpected: true },
                'slo.budgetOverview': { unexpected: true },
              },
            }}
          />
        </Shot>

        <Shot name="overview-sections-home">
          <OverviewApiProvider options={{}}>
            <div className="homeGrid">
              {overviewSections({ bare: true })
                .filter(section => /fleet|incidents|problems|slo/.test(section.key))
                .map(section => (
                  <div className="homeCell" key={section.key}>
                    <h3 className="shotTitle">{section.key.split('/')[1]}</h3>
                    {section.element}
                  </div>
                ))}
            </div>
          </OverviewApiProvider>
        </Shot>

        <Shot name="entity-card">
          <EntityProvider entity={entity}>
            <EntityCheckstackCard />
          </EntityProvider>
        </Shot>

        <Shot name="home-widgets">
          <div className="homeGrid">
            {homeWidgets.map(item => (
              <div className="homeCell" key={item.id}>
                <h3 className="shotTitle">{item.title}</h3>
                <HomeWidgetContent widgetId={item.id} />
              </div>
            ))}
          </div>
        </Shot>

        <Shot name="setup-checker">
          <SetupCheckerPage />
        </Shot>

        <Shot name="link-review">
          <LinkReviewView />
        </Shot>

        <Shot name="personal-connection">
          <PersonalConnection />
        </Shot>

        <p className="footnote">
          Entity card fixtures: {entityCardWidgets.length}, entity envelopes:{' '}
          {Object.keys(entityEnvelopes).length}, home widgets: {homeWidgets.length}.
        </p>
      </div>
    </ApiProvider>
  );
}

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root');
createRoot(container).render(<Gallery />);
