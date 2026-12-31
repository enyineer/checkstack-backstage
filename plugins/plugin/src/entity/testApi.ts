import type {
  EntityLink,
  WidgetDataEnvelope,
  WidgetDescriptor,
} from '@checkstack/backstage-plugin-common';

import {
  CheckstackDeniedError,
  type CheckstackApi,
} from '../api/client';

/** Test helpers: a scripted Checkstack API for the entity card tests. */

export const SYSTEM_ID = 'sys_checkout';

export const appliedLink: EntityLink = {
  entityRef: 'component:default/checkout-api',
  systemId: SYSTEM_ID,
  systemName: 'Checkout',
  provenance: 'annotation',
  verified: true,
  environment: 'production',
  source: 'catalog-info.yaml in acme/checkout',
};

export const NOW = Date.parse('2026-12-17T05:00:00.000Z');
const ago = (ms: number) => new Date(NOW - ms).toISOString();

const descriptor = ({
  id,
  title,
  empty,
}: {
  id: string;
  title: string;
  empty?: string;
}): WidgetDescriptor => ({
  id,
  surface: 'entity-section',
  title,
  appliesTo: { entityKinds: ['component', 'system'] },
  environment: 'production',
  layout: {
    version: 1,
    root: { type: 'text', markdown: title },
    ...(empty ? { empty: { title: empty, text: empty } } : {}),
  },
});

export const descriptors: WidgetDescriptor[] = [
  descriptor({ id: 'healthcheck.healthSection', title: 'Health' }),
  descriptor({ id: 'healthcheck.checks', title: 'Health checks', empty: 'No check is configured on the linked systems.' }),
  descriptor({ id: 'problems.openSection', title: 'Open problems', empty: 'Nothing is firing on the linked systems.' }),
  descriptor({ id: 'incident.open', title: 'Incidents' }),
  descriptor({ id: 'maintenance.forEntity', title: 'Maintenance' }),
  descriptor({ id: 'slo.budget', title: 'SLO budget' }),
];

/** The data for a system with something in every section, without the optional widgets. */
export const busyData: Record<string, Record<string, unknown>> = {
  'healthcheck.healthSection': {
    items: [{ badge: 'Degraded', title: '1 of 2 checks passing', tone: 'warning' }],
  },
  'healthcheck.checks': {
    checks: [
      { check: 'Checkout API', result: 'Healthy', at: ago(30_000) },
      { check: 'Payments probe', result: 'Unhealthy', at: ago(120_000) },
    ],
  },
  'problems.openSection': {
    open: 2,
    problems: [
      { title: 'p95 latency above 800 ms', subtitle: 'Critical - Open - 12 min ago', tone: 'danger' },
      { title: 'Error spike in payments logs', subtitle: 'Warning - Recovering', tone: 'warning' },
    ],
  },
  'incident.open': {
    incidents: [
      { title: 'Checkout latency', severity: 'Minor', status: 'Investigating', at: ago(3_600_000) },
    ],
  },
  'maintenance.forEntity': {
    windows: [
      { title: 'DB upgrade', system: 'Checkout', status: 'Scheduled', at: new Date(NOW + 3_600_000).toISOString() },
      { title: 'Network window', system: 'Checkout', status: 'In progress', at: ago(600_000) },
    ],
  },
  'slo.budget': {
    remainingPercent: 41,
    items: [{ title: 'Within budget', tone: 'success' }],
  },
};

/** The data Checkstack serves for a quiet system (nothing to report). */
export const quietData: Record<string, Record<string, unknown>> = {
  'healthcheck.healthSection': {
    items: [{ badge: 'Up', title: '1 of 1 checks passing', tone: 'success' }],
  },
  'healthcheck.checks': { checks: [{ check: 'Ping', result: 'Healthy', at: ago(20_000) }] },
  'problems.openSection': { open: 0, problems: [] },
  'incident.open': { incidents: [] },
  'maintenance.forEntity': { windows: [] },
  'slo.budget': { remainingPercent: 100, items: [{ title: 'Within budget', tone: 'success' }] },
};

export interface ScriptedApiOptions {
  connected?: boolean;
  links?: EntityLink[];
  /** The widgets served for the entity (default: all six). */
  served?: WidgetDescriptor[];
  data?: Record<string, Record<string, unknown>>;
  /** Widget ids whose read fails with an unreachable error. */
  failing?: string[];
  /** Widget ids whose read is denied (HTTP 403). */
  denied?: string[];
  /** Fail the connection read itself. */
  connectionError?: string;
  /** Never answer the connection read, so the card stays in its loading state. */
  hang?: boolean;
}

/** A scripted API that counts its calls. */
export function scriptedApi(options: ScriptedApiOptions = {}): CheckstackApi & {
  calls: Record<string, number>;
  /** Mutable: flip `connected` to simulate the viewer connecting. */
  control: { connected: boolean };
} {
  const {
    connected: initiallyConnected = true,
    links = [appliedLink],
    served = descriptors,
    data = busyData,
    failing = [],
    denied = [],
    connectionError,
    hang = false,
  } = options;
  const control = { connected: initiallyConnected };
  const calls: Record<string, number> = {};
  const count = (name: string) => {
    calls[name] = (calls[name] ?? 0) + 1;
  };
  const unsupported = async () => {
    throw new Error('not used by the entity cards');
  };
  return {
    calls,
    control,
    baseUrl: 'https://checkstack.example.com',
    async getConnection() {
      count('getConnection');
      if (hang) return new Promise<never>(() => {});
      if (connectionError) throw new Error(connectionError);
      return { connected: control.connected, userRef: 'user:default/alex' };
    },
    async resolveEntityLinks() {
      count('resolveEntityLinks');
      return links;
    },
    async listWidgets() {
      count('listWidgets');
      return served;
    },
    async resolveWidgetData({ widgetId }): Promise<WidgetDataEnvelope> {
      count(`resolveWidgetData:${widgetId}`);
      if (denied.includes(widgetId)) throw new CheckstackDeniedError();
      if (failing.includes(widgetId)) throw new Error('Checkstack request failed: 502 Bad Gateway');
      return {
        widgetId,
        data: data[widgetId] ?? {},
        dtoVersion: 1,
        freshAt: new Date(NOW).toISOString(),
        openUrl: `/systems/${SYSTEM_ID}`,
        truncated: false,
      };
    },
    startConnect: async () => ({ authorizationUrl: 'https://checkstack.example.com/authorize' }),
    disconnect: async () => ({ disconnected: true }),
    getSetupCheck: unsupported,
    listLinkReview: unsupported,
    acceptSuggestedLink: unsupported,
    rejectEntityLink: unsupported,
    restoreEntityLink: unsupported,
  };
}

/** The six entity widgets the cards need, plus the three optional ones. */
export const fullEntityDescriptors: WidgetDescriptor[] = [
  ...descriptors,
  descriptor({ id: 'healthcheck.checkHistory', title: 'Check history' }),
  descriptor({ id: 'anomaly.activeSection', title: 'Anomalies' }),
  descriptor({ id: 'slo.burn', title: 'SLO burn' }),
];

const run = (result: string, minutesAgo: number) => ({
  result,
  at: new Date(NOW - minutesAgo * 60_000).toISOString(),
});

/** busyData plus the optional entity widgets. */
export const fullBusyData: Record<string, Record<string, unknown>> = {
  ...busyData,
  'healthcheck.checkHistory': {
    checks: [
      { check: 'Checkout API', runs: [run('Healthy', 40), run('Healthy', 30), run('Healthy', 20), run('Healthy', 10)] },
      { check: 'Payments probe', runs: [run('Healthy', 40), run('Unhealthy', 30), run('Unhealthy', 20), run('Degraded', 10)] },
    ],
  },
  'anomaly.activeSection': {
    active: 1,
    anomalies: [
      { title: 'Spike in response time', system: 'Checkout', badge: 'Spike', tone: 'warning', at: ago(300_000) },
    ],
  },
  'slo.burn': {
    objectives: [
      {
        title: '99.9% over 30 days',
        remainingPercent: 41,
        burnRate: 2.1,
        trend: 'Worsening',
        label: 'Burning 2.1x the sustainable rate',
        tone: 'danger',
      },
    ],
  },
};
