import type {
  ResolveWidgetDataInput,
  WidgetDescriptor,
} from '@checkstack/backstage-plugin-common';
import { OVERVIEW_WIDGET_IDS } from '@checkstack/backstage-plugin-common';

import type { CheckstackApi } from '../api/client';
import {
  NOW,
  scriptedApi,
  type ScriptedApiOptions,
} from '../entity/testApi';

/** Test helpers: a scripted Checkstack API for the overview section tests. */

export { NOW };
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const ahead = (ms: number) => new Date(NOW + ms).toISOString();

/** The instance-scope widgets Checkstack 1.0.0-rc.12 advertises on `home`. */
export const overviewDescriptors: WidgetDescriptor[] = Object.values(OVERVIEW_WIDGET_IDS).map(
  id => ({
    id,
    surface: 'home',
    title: id,
    scope: 'instance',
    appliesTo: {},
    environment: 'production',
    layout: {
      version: 1,
      root: { type: 'text', markdown: `generic layout of ${id}` },
    },
  }),
);

/** The six "my systems" home widgets an rc.11 Checkstack serves (no overview). */
export const rc11Descriptors: WidgetDescriptor[] = [
  'problems.openHome',
  'catalog.mySystems',
  'maintenance.upcomingHome',
  'slo.budgetHome',
  'healthcheck.recentRuns',
  'dashboards.saved',
].map(id => ({
  id,
  surface: 'home' as const,
  title: id,
  appliesTo: {},
  environment: 'production',
  layout: { version: 1, root: { type: 'text', markdown: id } },
}));

const systemRow = ({
  id,
  name,
  status,
  statusLabel,
  tone,
  passing,
  total,
}: {
  id: string;
  name: string;
  status: string;
  statusLabel: string;
  tone: string;
  passing: number;
  total: number;
}) => ({
  id,
  name,
  status,
  statusLabel,
  tone,
  checksPassing: passing,
  checksTotal: total,
  href: `/systems/${id}`,
});

/** Twelve systems, worst first, as `healthcheck.systemsOverview` serves them. */
export const manySystems = [
  systemRow({ id: 's1', name: 'Payments', status: 'down', statusLabel: 'Down', tone: 'danger', passing: 0, total: 2 }),
  systemRow({ id: 's2', name: 'Edge CDN', status: 'down', statusLabel: 'Down', tone: 'danger', passing: 0, total: 1 }),
  systemRow({ id: 's3', name: 'Search', status: 'degraded', statusLabel: 'Degraded', tone: 'warning', passing: 1, total: 2 }),
  systemRow({ id: 's4', name: 'Checkout', status: 'degraded', statusLabel: 'Degraded', tone: 'warning', passing: 1, total: 2 }),
  ...['Auth service', 'Ledger', 'Inventory', 'Notifications', 'Reporting', 'Data warehouse', 'Email gateway', 'Legacy batch'].map(
    (name, index) =>
      systemRow({
        id: `s${5 + index}`,
        name,
        status: 'up',
        statusLabel: 'Up',
        tone: 'success',
        passing: 1,
        total: 1,
      }),
  ),
];

/** What the overview widgets serve for an instance with something in every section. */
export const busyOverviewData: Record<string, Record<string, unknown>> = {
  'healthcheck.fleetHealth': {
    total: 12,
    counts: { up: 8, degraded: 2, down: 2, maintenance: 0, paused: 0, nodata: 0 },
  },
  'healthcheck.systemsOverview': { total: 12, systems: manySystems },
  'problems.openOverview': {
    open: 2,
    problems: [
      { title: 'p95 latency above 800 ms', subtitle: 'Health check', badge: 'Critical', tone: 'danger', systems: ['Checkout', 'Payments'], at: ago(720_000), href: '/problems/p1' },
      { title: 'A satellite lost its heartbeat', badge: 'Warning', tone: 'warning', systems: [], at: ago(3_600_000) },
    ],
  },
  'anomaly.activeOverview': {
    active: 2,
    anomalies: [
      { title: 'Spike in response time', system: 'Checkout', badge: 'Spike', tone: 'warning', at: ago(300_000), href: '/anomalies?system=s4' },
      { title: 'Drift in error rate', system: 'Search', badge: 'Drift', tone: 'info', at: ago(7_200_000) },
    ],
  },
  'incident.activeOverview': {
    active: 2,
    incidents: [
      { title: 'Payments provider timeouts', severity: 'Critical', status: 'Investigating', systems: ['Payments', 'Checkout'], at: ago(3_600_000), href: '/incidents/i1' },
      { title: 'Search indexing delay', severity: 'Minor', status: 'Monitoring', systems: ['Search'], at: ago(86_400_000), href: '/incidents/i2' },
    ],
  },
  'maintenance.overview': {
    active: 1,
    upcoming: 1,
    windows: [
      { title: 'Edge network window', status: 'In progress', systems: ['Edge CDN'], startAt: ago(600_000), endAt: ahead(3_600_000), href: '/maintenance/m1' },
      { title: 'Ledger DB upgrade', status: 'Scheduled', systems: ['Ledger', 'Payments'], startAt: ahead(10_800_000), endAt: ahead(18_000_000), href: '/maintenance/m2' },
    ],
  },
  'slo.budgetOverview': {
    total: 3,
    breaching: 1,
    objectives: [
      { title: '99.9% over 30 days', system: 'Checkout', remainingPercent: 8, badge: 'Breaching', tone: 'danger', href: '/slos/o1' },
      { title: '99.5% over 7 days', system: 'Ledger', remainingPercent: 41, badge: 'At risk', tone: 'warning', href: '/slos/o2' },
      { title: '99.95% over 30 days', system: 'Auth service', remainingPercent: 99.5, badge: 'Within budget', tone: 'success', href: '/slos/o3' },
    ],
  },
};

/** What they serve for a quiet instance: every system up, nothing to report. */
export const quietOverviewData: Record<string, Record<string, unknown>> = {
  'healthcheck.fleetHealth': {
    total: 3,
    counts: { up: 3, degraded: 0, down: 0, maintenance: 0, paused: 0, nodata: 0 },
  },
  'healthcheck.systemsOverview': {
    total: 3,
    systems: manySystems.slice(4, 7),
  },
  'problems.openOverview': { open: 0, problems: [] },
  'anomaly.activeOverview': { active: 0, anomalies: [] },
  'incident.activeOverview': { active: 0, incidents: [] },
  'maintenance.overview': { active: 0, upcoming: 0, windows: [] },
  'slo.budgetOverview': { total: 0, breaching: 0, objectives: [] },
};

export interface OverviewApiOptions extends Omit<ScriptedApiOptions, 'served' | 'links'> {
  /** The home widgets served (default: the seven overview widgets). */
  served?: WidgetDescriptor[];
  /** Widget ids whose payload is capped (envelope `truncated`). */
  truncated?: string[];
}

/** A scripted API that serves the overview widgets and records every read. */
export function overviewApi(options: OverviewApiOptions = {}): CheckstackApi & {
  calls: Record<string, number>;
  control: { connected: boolean };
  /** Every `resolveWidgetData` input, in order. */
  reads: ResolveWidgetDataInput[];
  /** Every `listWidgets` input, in order. */
  lists: Array<Parameters<CheckstackApi['listWidgets']>[0]>;
} {
  const { served = overviewDescriptors, truncated = [], data = busyOverviewData, ...rest } = options;
  const base = scriptedApi({ ...rest, served, data });
  const reads: ResolveWidgetDataInput[] = [];
  const lists: Array<Parameters<CheckstackApi['listWidgets']>[0]> = [];
  const baseList = base.listWidgets.bind(base);
  const baseResolve = base.resolveWidgetData.bind(base);
  return Object.assign(base, {
    reads,
    lists,
    async listWidgets(input: Parameters<CheckstackApi['listWidgets']>[0]) {
      lists.push(input);
      return baseList(input);
    },
    async resolveWidgetData(input: ResolveWidgetDataInput) {
      reads.push(input);
      const envelope = await baseResolve(input);
      return {
        ...envelope,
        openUrl: '/systems',
        truncated: truncated.includes(input.widgetId),
      };
    },
  });
}
