import type { WidgetLayout } from '@checkstack/backstage-plugin-common';
import { render, screen, within } from '@testing-library/react';

import { WidgetRenderer } from './WidgetRenderer';

/**
 * Every element of the vocabulary renders, with its semantic tone mapped to a
 * `data-tone` attribute (never a colour literal), so the same layout follows the
 * host theme in light and dark.
 */
const layout: WidgetLayout = {
  version: 1,
  root: {
    type: 'stack',
    density: 'comfortable',
    children: [
      {
        type: 'stat',
        label: 'Open problems',
        value: { path: 'openProblems' },
        thresholds: [{ op: 'gt', value: 0, tone: 'warning' }],
      },
      {
        type: 'bigNumber',
        value: { path: 'slo.availability', format: 'percent' },
        label: 'SLO availability, 30 days',
      },
      { type: 'badge', text: 'Open', tone: 'info' },
      { type: 'statusDot', tone: 'success', label: 'Healthy' },
      { type: 'icon', name: 'check-circle' },
      { type: 'text', markdown: 'Nothing **critical** to report.' },
      {
        type: 'keyValue',
        items: [{ key: 'Owner', value: { path: 'owner' }, tone: 'neutral' }],
      },
      { type: 'list', items: { path: 'problems' } },
      {
        type: 'table',
        columns: [
          { key: 'name', label: 'Check' },
          { key: 'value', label: 'Result', alignment: 'end' },
        ],
        rows: { path: 'checks' },
      },
      { type: 'progress', value: { path: 'slo.used' }, max: { path: 'slo.total' }, label: 'Budget' },
      { type: 'sparkline', data: { path: 'latency' } },
      { type: 'timeSeries', data: { path: 'series' } },
      { type: 'bar', data: { path: 'bySeverity' } },
      { type: 'heatStrip', data: { path: 'uptime' }, scale: ['success', 'warning', 'danger'] },
      { type: 'link', text: 'Open in Checkstack', href: 'https://checkstack.example.com/x' },
      { type: 'divider', label: 'More' },
      { type: 'row', wrap: true, children: [{ type: 'badge', text: 'Wrapped' }] },
      {
        type: 'columns',
        columns: [
          { width: 1, children: [{ type: 'text', markdown: 'Left' }] },
          { width: 2, children: [{ type: 'text', markdown: 'Right' }] },
        ],
      },
      {
        type: 'grid',
        columns: 2,
        children: [
          { type: 'badge', text: 'A' },
          { type: 'badge', text: 'B' },
        ],
      },
      {
        type: 'section',
        title: 'Health checks',
        description: 'The last runs',
        children: [{ type: 'statusDot', tone: 'danger', label: 'Checkout flow' }],
      },
    ],
  },
};

const data: Record<string, unknown> = {
  openProblems: 2,
  owner: 'payments-team',
  'slo': { availability: 0.9982, used: 41, total: 100 },
  latency: [10, 20, 30, 25],
  series: [{ at: '2026-12-11T21:00:00Z', value: 10 }, { at: '2026-12-11T22:00:00Z', value: 30 }],
  bySeverity: [{ label: 'critical', value: 1, tone: 'danger' }],
  uptime: [{ label: 'd1', value: 99 }, { label: 'd2', value: 80 }],
  problems: [{ title: 'p95 latency above 800 ms', subtitle: '12 min ago', tone: 'danger' }],
  checks: [{ name: 'HTTP /healthz', value: '200 in 42 ms' }],
};

const renderLayout = (overrides?: Partial<Record<string, unknown>>) =>
  render(
    <WidgetRenderer
      layout={layout}
      data={{ ...data, ...overrides }}
      now={Date.parse('2026-12-11T22:00:00.000Z')}
    />,
  );

describe('WidgetRenderer', () => {
  it('renders every element of the vocabulary', () => {
    renderLayout();
    expect(screen.getByTestId('cs-widget')).toBeInTheDocument();
    expect(screen.getByTestId('cs-stat-value')).toHaveTextContent('2');
    expect(screen.getByTestId('cs-big-number')).toHaveTextContent('99.82%');
    expect(screen.getAllByTestId('cs-badge').length).toBeGreaterThan(0);
    expect(screen.getAllByTestId('cs-status-dot').length).toBeGreaterThan(0);
    expect(screen.getByTestId('cs-icon')).toBeInTheDocument();
    expect(screen.getAllByTestId('cs-text')[0]).toHaveTextContent(
      'Nothing critical to report.',
    );
    expect(screen.getByTestId('cs-key-value')).toHaveTextContent('payments-team');
    expect(screen.getByTestId('cs-list')).toHaveTextContent('p95 latency above 800 ms');
    expect(screen.getByTestId('cs-table')).toHaveTextContent('HTTP /healthz');
    expect(screen.getByTestId('cs-gauge')).toBeInTheDocument();
    expect(screen.getByTestId('cs-sparkline')).toBeInTheDocument();
    expect(screen.getByTestId('cs-time-series')).toBeInTheDocument();
    // A chart carries min/max and an accessible text summary (finding 4).
    expect(
      screen.getByRole('img', { name: /min .*max .*last/ }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('cs-bar-chart')).toBeInTheDocument();
    expect(screen.getByTestId('cs-heat-strip')).toBeInTheDocument();
    expect(screen.getByTestId('cs-divider')).toHaveTextContent('More');
    expect(screen.getByTestId('cs-row')).toBeInTheDocument();
    expect(screen.getByTestId('cs-columns')).toBeInTheDocument();
    expect(screen.getByTestId('cs-grid')).toBeInTheDocument();
    expect(screen.getByTestId('cs-section')).toHaveTextContent('Health checks');
  });

  it('formats a table column through the vocabulary, never a raw ISO', () => {
    render(
      <WidgetRenderer
        now={Date.parse('2026-12-11T22:00:00.000Z')}
        layout={{
          version: 1,
          root: {
            type: 'table',
            columns: [
              { key: 'title', label: 'Incident' },
              { key: 'at', label: 'Opened', format: 'relative-time' },
            ],
            rows: { path: 'rows' },
          },
        }}
        data={{ rows: [{ title: 'Checkout 5xx', at: '2026-12-11T21:30:00.000Z' }] }}
      />,
    );
    const table = screen.getByTestId('cs-table');
    // 30 minutes before the reference instant, host-formatted: never the ISO.
    expect(table).toHaveTextContent('30 m ago');
    expect(table).not.toHaveTextContent('2026-12-11T21:30:00.000Z');
  });

  it('maps a threshold tone to a data-tone attribute, never a colour', () => {
    const { container } = renderLayout();
    const stat = screen.getByTestId('cs-stat-value').closest('[data-tone]');
    expect(stat).not.toBeNull();
    expect(stat?.getAttribute('data-tone')).toBe('warning');
    // No inline colour anywhere in the rendered tree.
    expect(container.innerHTML).not.toMatch(/color:\s*(#|rgb|hsl)/i);
  });

  it('renders the status dot with an accessible label (never colour only)', () => {
    renderLayout();
    const dots = screen.getAllByTestId('cs-status-dot');
    for (const dot of dots) {
      expect(dot).toHaveAttribute('aria-label');
    }
  });

  it('renders a link only for an allowed scheme', () => {
    renderLayout();
    const link = screen.getByText('Open in Checkstack');
    expect(link).toHaveAttribute('href', 'https://checkstack.example.com/x');
  });

  it('shows an empty placeholder for a chart with no data', () => {
    renderLayout({ latency: [] });
    expect(screen.getByText('No data you can see')).toBeInTheDocument();
  });

  it('falls back to a neutral dot for an unknown icon name', () => {
    render(
      <WidgetRenderer
        layout={{ version: 1, root: { type: 'icon', name: 'not-a-real-icon' } }}
        data={{}}
      />,
    );
    expect(screen.getByTestId('cs-icon')).toBeInTheDocument();
  });

  it('renders a list item badge as a toned badge in place of the dot', () => {
    const { container } = render(
      <WidgetRenderer
        layout={{ version: 1, root: { type: 'list', items: { path: 'items' } } }}
        data={{
          items: [
            {
              title: 'Checkout flow',
              badge: 'Down',
              subtitle: 'HTTP 500',
              tone: 'danger',
            },
            { title: 'Search', subtitle: 'ok' },
          ],
        }}
      />,
    );
    const list = screen.getByTestId('cs-list');
    const badge = within(list).getByTestId('cs-badge');
    expect(badge).toHaveTextContent('Down');
    expect(badge).toHaveAttribute('data-tone', 'danger');
    // The badged row drops the dot; the row without a badge keeps it.
    const rows = list.querySelectorAll('li');
    expect(rows[0].querySelector('[class*="listDot"]')).toBeNull();
    expect(rows[1].querySelector('[class*="listDot"]')).not.toBeNull();
    expect(container.innerHTML).not.toMatch(/color:\s*(#|rgb|hsl)/i);
  });
});
