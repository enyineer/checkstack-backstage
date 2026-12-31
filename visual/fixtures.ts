import type {
  ConnectionState,
  EntityLink,
  LinkReview,
  SetupCheckResult,
  WidgetDataEnvelope,
  WidgetDescriptor,
} from '../plugins/common/src/index';
import type { CheckstackApi } from '../plugins/plugin/src/api/client';

/**
 * The mock Checkstack data the visual gallery renders.
 *
 * It is deliberately the same shape the backend proxy returns (validated by the
 * frozen schemas), so the screenshots show the real surfaces with realistic data
 * in every state, without a live Checkstack.
 */

const widget = ({
  id,
  title,
  layout,
  appliesTo = { entityKinds: ['component'] },
}: {
  id: string;
  title: string;
  layout: WidgetDescriptor['layout'];
  appliesTo?: WidgetDescriptor['appliesTo'];
}): WidgetDescriptor => ({
  id,
  surface: 'entity-section',
  title,
  appliesTo,
  environment: 'production',
  layout,
});

export const entityWidgets: WidgetDescriptor[] = [
  widget({
    id: 'health.summary',
    title: 'Health',
    layout: {
      version: 1,
      root: {
        type: 'stack',
        children: [
          {
            type: 'stat',
            label: 'Status',
            value: { path: 'summary' },
            tone: 'warning',
          },
          { type: 'text', markdown: '4 of 5 checks passing' },
        ],
      },
    },
  }),
  widget({
    id: 'problems.open',
    title: 'Open problems',
    layout: {
      version: 1,
      root: {
        type: 'stack',
        children: [
          {
            type: 'bigNumber',
            value: { path: 'count' },
            label: '1 critical, 1 recovering',
          },
          {
            type: 'list',
            items: { path: 'problems' },
            maxItems: 5,
          },
          { type: 'link', text: 'All problems for Payments API', href: 'https://checkstack.example.com/systems/payments-api' },
        ],
      },
    },
  }),
  widget({
    id: 'slo.availability',
    title: 'SLO availability, 30 days',
    layout: {
      version: 1,
      root: {
        type: 'stack',
        children: [
          {
            type: 'bigNumber',
            value: { path: 'availability', format: 'percent' },
            unit: '/ 99.9%',
          },
          { type: 'progress', value: { path: 'budgetLeft' }, max: { path: 'budgetTotal' }, label: '41% budget left, burning 2.1x' },
        ],
      },
    },
  }),
  widget({
    id: 'incidents.active',
    title: 'Incidents',
    layout: {
      version: 1,
      root: {
        type: 'list',
        items: { path: 'incidents' },
      },
      empty: { text: 'No incidents you can see' },
    },
  }),
  widget({
    id: 'health.checks',
    title: 'Health checks',
    layout: {
      version: 1,
      root: {
        type: 'stack',
        children: [
          {
            type: 'table',
            columns: [
              { key: 'name', label: 'Check' },
              { key: 'detail', label: 'Result' },
              { key: 'tone', label: 'State', alignment: 'end' },
            ],
            rows: { path: 'checks' },
          },
          { type: 'text', markdown: '+2 more checks passing' },
        ],
      },
    },
  }),
  widget({
    id: 'maintenance.next',
    title: 'Next maintenance',
    layout: {
      version: 1,
      root: {
        type: 'keyValue',
        items: [
          { key: 'Window', value: { path: 'next.at', format: 'absolute-time' } },
          { key: 'Task', value: { path: 'next.title' } },
        ],
      },
    },
  }),
  widget({
    id: 'charts.latency',
    title: 'Latency',
    layout: {
      version: 1,
      root: {
        type: 'stack',
        children: [
          {
            type: 'timeSeries',
            data: { path: 'series' },
            tone: 'info',
            series: [{ key: 'p95', label: 'p95 latency (ms)' }],
          },
          { type: 'bar', data: { path: 'bySeverity' } },
          { type: 'heatStrip', data: { path: 'uptime' }, scale: ['success', 'warning', 'danger'] },
          { type: 'keyValue', items: [{ key: 'p95', value: { path: 'p95' }, tone: 'warning' }] },
          { type: 'statusDot', tone: 'success', label: 'Within budget' },
          { type: 'badge', text: 'Live', tone: 'info' },
        ],
      },
    },
  }),
  widget({
    id: 'charts.sparkline',
    title: 'Latency sparkline',
    layout: {
      version: 1,
      root: {
        type: 'stack',
        children: [
          { type: 'sparkline', data: { path: 'latency' }, tone: 'info' },
          { type: 'divider' },
        ],
      },
    },
  }),
];

export const entityEnvelopes: Record<string, WidgetDataEnvelope> = {
  'health.summary': {
    widgetId: 'health.summary',
    data: { summary: 'Degraded' },
    dtoVersion: 1,
    freshAt: '2026-12-11T21:59:30.000Z',
    openUrl: 'https://checkstack.example.com/systems/payments-api',
    truncated: false,
  },
  'problems.open': {
    widgetId: 'problems.open',
    data: {
      count: 2,
      problems: [
        { title: 'p95 latency above 800 ms', subtitle: 'Critical - Open - 12 min ago', tone: 'danger' },
        { title: 'Error spike in payments logs', subtitle: 'Warning - Recovering - 3 h ago', tone: 'warning' },
      ],
    },
    dtoVersion: 1,
    freshAt: '2026-12-11T21:59:30.000Z',
    openUrl: 'https://checkstack.example.com/systems/payments-api/problems',
    truncated: false,
    hiddenCount: 1,
  },
  'slo.availability': {
    widgetId: 'slo.availability',
    data: { availability: 0.9982, budgetLeft: 41, budgetTotal: 100 },
    dtoVersion: 1,
    freshAt: '2026-12-11T21:59:30.000Z',
    openUrl: 'https://checkstack.example.com/systems/payments-api/slo',
    truncated: false,
  },
  'incidents.active': {
    widgetId: 'incidents.active',
    data: {
      incidents: [{ title: 'Checkout slow for EU users', subtitle: 'Investigating - 25 min ago', tone: 'info' }],
    },
    dtoVersion: 1,
    freshAt: '2026-12-11T21:59:30.000Z',
    openUrl: 'https://checkstack.example.com/incidents',
    truncated: false,
  },
  'health.checks': {
    widgetId: 'health.checks',
    data: {
      checks: [
        { name: 'HTTP /healthz', detail: '200 in 42 ms', tone: 'success' },
        { name: 'Checkout flow', detail: 'Degraded: response time 1.4 s', tone: 'warning' },
        { name: 'TLS certificate', detail: 'expires in 61 days', tone: 'success' },
      ],
    },
    dtoVersion: 1,
    freshAt: '2026-12-11T21:59:30.000Z',
    openUrl: 'https://checkstack.example.com/systems/payments-api/checks',
    truncated: true,
  },
  'maintenance.next': {
    widgetId: 'maintenance.next',
    data: { next: { at: '2026-12-11T22:00:00.000Z', title: 'DB failover test, 1 h' } },
    dtoVersion: 1,
    freshAt: '2026-12-11T21:59:30.000Z',
    openUrl: 'https://checkstack.example.com/maintenance',
    truncated: false,
  },
  'charts.latency': {
    widgetId: 'charts.latency',
    data: {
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
      p95: '820 ms',
    },
    dtoVersion: 1,
    freshAt: '2026-12-11T21:59:30.000Z',
    openUrl: 'https://checkstack.example.com/systems/payments-api/latency',
    truncated: false,
  },
  'charts.sparkline': {
    widgetId: 'charts.sparkline',
    data: { latency: [12, 18, 14, 22, 19, 31, 26, 24, 20, 17] },
    dtoVersion: 1,
    freshAt: '2026-12-11T21:59:30.000Z',
    openUrl: 'https://checkstack.example.com/systems/payments-api/latency',
    truncated: false,
  },
};

export const homeWidgets: WidgetDescriptor[] = [
  {
    id: 'home.problems',
    surface: 'home',
    title: 'Problems in my systems',
    appliesTo: {},
    environment: 'production',
    layout: {
      version: 1,
      root: {
        type: 'stack',
        children: [
          {
            type: 'list',
            items: { path: 'problems' },
          },
          { type: 'text', markdown: 'All 5 problems - 1 system hidden (no access)' },
        ],
      },
    },
  },
  {
    id: 'home.systems',
    surface: 'home',
    title: 'My systems',
    appliesTo: {},
    environment: 'production',
    layout: {
      version: 1,
      root: {
        type: 'stack',
        children: [
          { type: 'text', markdown: 'Linked to components your groups own' },
          { type: 'list', items: { path: 'systems' } },
        ],
      },
    },
  },
  {
    id: 'home.maintenance',
    surface: 'home',
    title: 'Upcoming maintenance',
    appliesTo: {},
    environment: 'production',
    layout: {
      version: 1,
      root: { type: 'list', items: { path: 'maintenance' } },
    },
  },
  {
    id: 'home.slo',
    surface: 'home',
    title: 'SLO budget',
    appliesTo: {},
    environment: 'production',
    layout: {
      version: 1,
      root: {
        type: 'stack',
        children: [
          { type: 'progress', value: { path: 'budgetLeft' }, max: { path: 'budgetTotal' }, label: 'Payments API' },
          { type: 'progress', value: { path: 'searchLeft' }, max: { path: 'budgetTotal' }, label: 'Search' },
        ],
      },
    },
  },
];

export const homeEnvelopes: Record<string, WidgetDataEnvelope> = {
  'home.problems': {
    widgetId: 'home.problems',
    data: {
      problems: [
        { title: 'payments-api: p95 latency', subtitle: 'Critical - 12 min', tone: 'danger' },
        { title: 'orders: queue lag', subtitle: 'Warning - 3 h', tone: 'warning' },
        { title: 'search: scrape failing', subtitle: 'Warning - 1 d', tone: 'warning' },
      ],
    },
    dtoVersion: 1,
    freshAt: '2026-12-11T21:59:30.000Z',
    openUrl: 'https://checkstack.example.com/problems',
    truncated: true,
    hiddenCount: 1,
  },
  'home.systems': {
    widgetId: 'home.systems',
    data: {
      systems: [
        { title: 'payments-api', subtitle: 'Degraded', tone: 'warning' },
        { title: 'orders-service', subtitle: 'Healthy', tone: 'success' },
        { title: 'search', subtitle: 'Healthy', tone: 'success' },
      ],
    },
    dtoVersion: 1,
    freshAt: '2026-12-11T21:59:30.000Z',
    openUrl: 'https://checkstack.example.com/systems',
    truncated: false,
  },
  'home.maintenance': {
    widgetId: 'home.maintenance',
    data: {
      maintenance: [
        { title: 'DB failover test', subtitle: 'payments-api - Thu 22:00', tone: 'info' },
        { title: 'CDN cert rotation', subtitle: 'edge - Mon 06:00', tone: 'info' },
      ],
    },
    dtoVersion: 1,
    freshAt: '2026-12-11T21:59:30.000Z',
    openUrl: 'https://checkstack.example.com/maintenance',
    truncated: false,
  },
  'home.slo': {
    widgetId: 'home.slo',
    data: { budgetLeft: 41, searchLeft: 88, budgetTotal: 100 },
    dtoVersion: 1,
    freshAt: '2026-12-11T21:59:30.000Z',
    openUrl: 'https://checkstack.example.com/slo',
    truncated: false,
  },
};

export const entityCardWidgets: WidgetDescriptor[] = [
  {
    id: 'card.status',
    surface: 'entity-card',
    title: 'Checkstack',
    appliesTo: { entityKinds: ['component'] },
    environment: 'production',
    layout: {
      version: 1,
      root: {
        type: 'stack',
        children: [
          { type: 'statusDot', tone: 'warning', label: 'Degraded' },
          { type: 'text', markdown: '4 of 5 checks passing - 2 open problems' },
        ],
      },
    },
  },
];

export const entityCardEnvelopes: Record<string, WidgetDataEnvelope> = {
  'card.status': {
    widgetId: 'card.status',
    data: {},
    dtoVersion: 1,
    freshAt: '2026-12-11T21:59:30.000Z',
    openUrl: 'https://checkstack.example.com/systems/payments-api',
    truncated: false,
  },
};

export const links: EntityLink[] = [
  {
    entityRef: 'component:default/payments-api',
    systemId: 'sys_payments',
    systemName: 'Payments API',
    provenance: 'annotation',
    verified: true,
    environment: 'production',
    source: 'catalog-info.yaml in acme/payments',
    sourceUrl: 'https://github.com/acme/payments/catalog-info.yaml',
  },
  {
    entityRef: 'component:default/search-indexer',
    systemId: 'sys_search',
    systemName: 'Search',
    provenance: 'suggestion',
    verified: false,
    environment: 'production',
  },
  {
    entityRef: 'component:default/ledger',
    systemId: 'sys_ledger',
    systemName: 'Ledger',
    provenance: 'imported',
    verified: true,
    environment: 'production',
  },
];

/** The link review view's payload (v5): claims, suggestions and the ignore list. */
export const linkReview: LinkReview = {
  claims: [
    {
      entityRef: 'component:default/payments-api',
      systemId: 'sys_payments',
      systemName: 'Payments API',
      provenance: 'annotation',
      location: 'catalog-info.yaml in acme/payments',
      sourceUrl: 'https://github.com/acme/payments/catalog-info.yaml',
      ignored: false,
    },
    {
      entityRef: 'component:default/ledger',
      systemId: 'sys_ledger',
      systemName: 'Ledger',
      provenance: 'imported',
      location: 'imported from backstage:default/component/ledger',
      ignored: false,
    },
  ],
  suggestions: [
    {
      entityRef: 'component:default/search-indexer',
      systemId: 'sys_search',
      systemName: 'Search',
      reason: 'similar-name',
    },
  ],
  ignored: [
    {
      entityRef: 'component:default/legacy-billing',
      systemId: 'sys_payments',
      systemName: 'Payments API',
      provenance: 'annotation',
      location: 'catalog-info.yaml in acme/legacy',
      sourceUrl: 'https://github.com/acme/legacy/catalog-info.yaml',
      ignored: true,
      ignoredBy: 'user:default/jane.doe',
      ignoredAt: '2026-12-11T09:00:00.000Z',
    },
  ],
};

export const setupCheck: SetupCheckResult = {
  reachable: true,
  baseUrl: 'https://checkstack.example.com',
  version: '1',
  registration: { method: 'dynamic_client_registration', clientId: 'checkstack-backstage' },
  items: [
    { id: 'reachable', label: 'Checkstack reachable', status: 'ok', detail: 'checkstack.example.com, version 1.0.0' },
    { id: 'schema', label: 'Widget layout contract matches', status: 'ok', detail: 'The served schema matches the pinned hash.' },
    { id: 'registration', label: 'Backstage approved as a Checkstack app', status: 'ok', detail: 'Registered automatically (DCR).' },
    { id: 'tokens', label: 'Per-user tokens encrypted', status: 'ok', detail: 'checkstack.tokenEncryptionSecret is set.' },
    { id: 'connection', label: 'Your Checkstack connection', status: 'warning', detail: 'You have not connected your Checkstack account yet.', action: 'connect' },
  ],
  install: {
    app: 'yarn --cwd packages/app add @checkstack/backstage-plugin',
    backend: 'yarn --cwd packages/backend add @checkstack/backstage-plugin-backend',
    config: 'checkstack.baseUrl: https://checkstack.example.com',
  },
};

export const connection: ConnectionState = {
  connected: true,
  userRef: 'user:default/jane.doe',
  checkstackUser: { id: 'u1', name: 'Jane Doe (jane.doe)', email: 'jane.doe@example.com' },
  method: 'directory-key',
  connectedAt: '2026-12-11T09:00:00.000Z',
  notificationsEnabled: true,
};

/** The mock API the surfaces render against. */
export const mockApi: CheckstackApi = {
  baseUrl: 'https://checkstack.example.com',
  async listWidgets(input) {
    if (input.surface === 'home') return homeWidgets;
    if (input.surface === 'entity-card') return entityCardWidgets;
    return entityWidgets;
  },
  async resolveWidgetData(input) {
    const envelope =
      entityEnvelopes[input.widgetId] ??
      homeEnvelopes[input.widgetId] ??
      entityCardEnvelopes[input.widgetId];
    if (!envelope) throw new Error(`No fixture for ${input.widgetId}`);
    return envelope;
  },
  async resolveEntityLinks() {
    return links;
  },
  async listLinkReview() {
    return linkReview;
  },
  async acceptSuggestedLink(input) {
    return {
      entityRef: input.entityRef,
      systemId: input.systemId,
      systemName: 'Payments API',
      provenance: 'annotation',
      location: input.location,
      ignored: false,
    };
  },
  async rejectEntityLink() {
    return { ignored: true };
  },
  async restoreEntityLink() {
    return { restored: true };
  },
  async getSetupCheck() {
    return setupCheck;
  },
  async getConnection() {
    return connection;
  },
  async startConnect() {
    return { authorizationUrl: 'https://checkstack.example.com/api/auth/oauth2/authorize' };
  },
  async disconnect() {
    return { disconnected: true };
  },
};
