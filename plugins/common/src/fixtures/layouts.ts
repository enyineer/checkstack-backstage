/**
 * Layout fixtures used by the schema parity test: valid layouts that must pass
 * BOTH the vendored JSON Schema and the zod mirror, and invalid layouts that
 * must fail BOTH. They cover every primitive and element of the vocabulary.
 */

export interface LayoutFixture {
  name: string;
  value: unknown;
  valid: boolean;
  /**
   * True when the vendored JSON Schema ACCEPTS the value but the zod mirror
   * rejects it, because the check is a refinement that JSON Schema cannot
   * express (a URL scheme allow-list, a nesting-depth bound). These are
   * enforced by zod on the host and by Checkstack on the server, and the parity
   * test asserts the asymmetry explicitly instead of pretending it is absent.
   */
  zodOnly?: boolean;
}

const fullGallery = {
  version: 1,
  root: {
    type: 'stack',
    density: 'comfortable',
    children: [
      {
        type: 'section',
        title: 'Overview',
        description: 'A short description.',
        collapsible: true,
        children: [
          {
            type: 'row',
            wrap: true,
            children: [
              {
                type: 'stat',
                label: 'Health',
                value: { path: 'health.status', fallback: 'Unknown' },
                unit: 'checks',
                thresholds: [{ op: 'lt', value: 3, tone: 'danger' }],
                size: 'lg',
                emphasis: 'strong',
                tone: 'warning',
              },
              {
                type: 'bigNumber',
                value: { path: 'slo.availability', format: 'percent' },
                label: 'SLO availability, 30 days',
                accent: 'brand',
                alignment: 'end',
              },
              { type: 'badge', text: 'Open', tone: 'info' },
              { type: 'statusDot', tone: 'success', label: 'Healthy' },
              { type: 'icon', name: 'check-circle' },
              { type: 'text', markdown: 'Nothing to report.' },
              {
                type: 'keyValue',
                items: [
                  { key: 'Owner', value: { path: 'owner' } },
                  { key: 'Budget', value: { path: 'slo.budget', format: 'percent' }, tone: 'warning' },
                ],
              },
              {
                type: 'list',
                items: { path: 'problems' },
                maxItems: 5,
              },
              {
                type: 'table',
                columns: [
                  { key: 'name', label: 'Name' },
                  { key: 'value', label: 'Value', format: 'number', alignment: 'end' },
                ],
                rows: { path: 'checks' },
                maxRows: 10,
              },
              {
                type: 'progress',
                value: { path: 'slo.used' },
                max: { path: 'slo.total' },
                label: 'Budget used',
                thresholds: [{ op: 'gt', value: 80, tone: 'danger' }],
              },
              { type: 'sparkline', data: { path: 'latency.spark' } },
              {
                type: 'timeSeries',
                data: { path: 'latency.points' },
                series: [{ key: 'p95', label: 'p95', tone: 'info' }],
              },
              { type: 'bar', data: { path: 'problems.bySeverity' } },
              {
                type: 'heatStrip',
                data: { path: 'uptime.cells' },
                scale: ['success', 'warning', 'danger'],
              },
              {
                type: 'link',
                text: 'All problems for Payments API',
                href: 'https://checkstack.example.com/systems/payments-api',
              },
            ],
          },
          { type: 'divider', label: 'More' },
          {
            type: 'columns',
            columns: [
              { width: 1, children: [{ type: 'text', markdown: 'Left' }] },
              { width: 2, children: [{ type: 'text', markdown: 'Right' }] },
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
        ],
      },
    ],
    empty: { title: 'No data', text: 'Nothing you can see', tone: 'neutral' },
    loading: { text: 'Loading' },
    error: { title: 'Checkstack unreachable', tone: 'warning' },
  },
};

const minimal = {
  version: 1,
  root: { type: 'text', markdown: 'Hello' },
};

export const layoutFixtures: LayoutFixture[] = [
  { name: 'full gallery', value: fullGallery, valid: true },
  { name: 'minimal text', value: minimal, valid: true },
  {
    name: 'status dot only',
    value: { version: 1, root: { type: 'statusDot', tone: 'danger' } },
    valid: true,
  },
  {
    name: 'empty children stack',
    value: { version: 1, root: { type: 'stack', children: [] } },
    valid: true,
  },
  {
    name: 'unknown node type',
    value: { version: 1, root: { type: 'iframe', src: 'https://evil.example' } },
    valid: false,
  },
  {
    name: 'stat without a label',
    value: { version: 1, root: { type: 'stat', value: { path: 'x' } } },
    valid: false,
  },
  {
    name: 'invalid tone',
    value: { version: 1, root: { type: 'badge', text: 'x', tone: 'purple' } },
    valid: false,
  },
  {
    name: 'javascript link',
    value: {
      version: 1,
      root: { type: 'link', text: 'x', href: `java${'script'}:alert(1)` },
    },
    valid: false,
    zodOnly: true,
  },
  {
    name: 'wrong version',
    value: { version: 2, root: { type: 'text', markdown: 'x' } },
    valid: false,
  },
  {
    name: 'invalid threshold op',
    value: {
      version: 1,
      root: {
        type: 'stat',
        label: 'x',
        value: { path: 'x' },
        thresholds: [{ op: 'above', value: 1, tone: 'danger' }],
      },
    },
    valid: false,
  },
  {
    name: 'heat strip scale too short',
    value: {
      version: 1,
      root: { type: 'heatStrip', data: { path: 'x' }, scale: ['success'] },
    },
    valid: false,
  },
  {
    name: 'grid with zero columns',
    value: { version: 1, root: { type: 'grid', columns: 0, children: [] } },
    valid: false,
  },
  {
    name: 'key value with no items',
    value: { version: 1, root: { type: 'keyValue', items: [] } },
    valid: false,
  },
  {
    name: 'too many children',
    value: {
      version: 1,
      root: {
        type: 'stack',
        children: Array.from({ length: 51 }, (_, i) => ({
          type: 'badge',
          text: `b${i}`,
        })),
      },
    },
    valid: false,
  },
  {
    name: 'too deep',
    value: (() => {
      let node: Record<string, unknown> = { type: 'badge', text: 'leaf' };
      for (let i = 0; i < 9; i += 1) {
        node = { type: 'stack', children: [node] };
      }
      return { version: 1, root: node };
    })(),
    valid: false,
    zodOnly: true,
  },
];
