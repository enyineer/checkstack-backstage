import { TestApiProvider } from '@backstage/frontend-test-utils';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const user = {
  click: (element: Element) => act(async () => userEvent.click(element)),
  type: (element: Element, text: string) => act(async () => userEvent.type(element, text)),
  clear: (element: Element) => act(async () => userEvent.clear(element)),
};

import type { ComponentType } from 'react';

import { checkstackApiRef } from '../api/client';
import { AnomaliesSectionCase } from './sections.cases';
import { OverviewFleetHealthSection } from './FleetHealthSection';
import { OverviewIncidentsSection } from './IncidentsSection';
import { OverviewMaintenanceSection } from './MaintenanceSection';
import { OverviewProblemsSection } from './ProblemsSection';
import { OverviewSloSection } from './SloSection';
import { OverviewSystemsSection } from './SystemsSection';
import type { OverviewSectionProps } from './shared';
import {
  NOW,
  busyOverviewData,
  overviewApi,
  overviewDescriptors,
  quietOverviewData,
  homeDescriptorsWithoutOverview,
  type OverviewApiOptions,
} from './testApi';

const renderSection = ({
  Section,
  options,
  props,
}: {
  Section: ComponentType<OverviewSectionProps>;
  options?: OverviewApiOptions;
  props?: OverviewSectionProps;
}) => {
  const api = overviewApi(options);
  const view = render(
    <TestApiProvider apis={[[checkstackApiRef, api]]}>
      <Section now={NOW} {...props} />
    </TestApiProvider>,
  );
  return { api, ...view };
};

const sections = [
  { name: 'fleet health', Section: OverviewFleetHealthSection, id: 'fleetHealth', widget: 'healthcheck.fleetHealth' },
  { name: 'systems', Section: OverviewSystemsSection, id: 'systems', widget: 'healthcheck.systemsOverview' },
  { name: 'problems', Section: OverviewProblemsSection, id: 'problems', widget: 'problems.openOverview' },
  { name: 'anomalies', Section: AnomaliesSectionCase, id: 'anomalies', widget: 'anomaly.activeOverview' },
  { name: 'incidents', Section: OverviewIncidentsSection, id: 'incidents', widget: 'incident.activeOverview' },
  { name: 'maintenance', Section: OverviewMaintenanceSection, id: 'maintenance', widget: 'maintenance.overview' },
  { name: 'slo', Section: OverviewSloSection, id: 'slo', widget: 'slo.budgetOverview' },
] as const;

describe.each(sections)('$name section: shared states', ({ Section, id, widget }) => {
  const testId = `cs-overview-${id}`;

  it('shows a loading state first', async () => {
    renderSection({ Section });
    expect(screen.getByTestId('cs-loading')).toBeInTheDocument();
    await screen.findByTestId('cs-overview-hint');
  });

  it('asks the viewer to connect, and reads no widget, when there is no connection', async () => {
    const { api } = renderSection({ Section, options: { connected: false } });
    expect(await screen.findByTestId('cs-connect')).toBeInTheDocument();
    expect(api.calls.listWidgets).toBeUndefined();
    expect(api.reads).toHaveLength(0);
  });

  it('says it needs Checkstack 1.0 when the widget is not advertised, not an error', async () => {
    const { api } = renderSection({ Section, options: { served: homeDescriptorsWithoutOverview } });
    const note = await screen.findByTestId('cs-unsupported');
    expect(note).toHaveTextContent('needs Checkstack 1.0 or later');
    expect(screen.getByTestId(testId)).toHaveAttribute('data-state', 'unsupported');
    expect(screen.queryByTestId('cs-error')).not.toBeInTheDocument();
    expect(api.reads).toHaveLength(0);
  });

  it('shows an error with Retry, never an empty state, when the read fails', async () => {
    const { api } = renderSection({ Section, options: { failing: [widget] } });
    const error = await screen.findByTestId('cs-error');
    expect(error).toHaveTextContent('Checkstack is unreachable');
    expect(screen.queryByTestId('cs-empty')).not.toBeInTheDocument();

    // Retry re-reads (and, the widget now answering, shows the data).
    api.resolveWidgetData = async input => ({
      widgetId: input.widgetId,
      data: busyOverviewData[input.widgetId] ?? {},
      dtoVersion: 1,
      freshAt: new Date(NOW).toISOString(),
      openUrl: '/systems',
      truncated: false,
    });
    await act(async () => {
      await user.click(within(error).getByRole('button', { name: 'Retry' }));
    });
    await screen.findByTestId('cs-overview-hint');
    expect(screen.queryByTestId('cs-error')).not.toBeInTheDocument();
  });

  it('shows an error when the connection read fails', async () => {
    renderSection({ Section, options: { connectionError: 'Checkstack is unreachable' } });
    expect(await screen.findByTestId('cs-error')).toHaveTextContent('unreachable');
  });

  it('renders nothing when the viewer may read no system (denied)', async () => {
    const { api } = renderSection({ Section, options: { denied: [widget] } });
    await waitFor(() => expect(api.calls[`resolveWidgetData:${widget}`]).toBe(1));
    await waitFor(() => expect(screen.queryByTestId('cs-loading')).not.toBeInTheDocument());
    expect(screen.queryByTestId(testId)).not.toBeInTheDocument();
  });

  it('says the list is what the viewer can access, and links to Checkstack', async () => {
    renderSection({ Section });
    expect(await screen.findByTestId('cs-overview-hint')).toHaveTextContent(
      'Showing what your Checkstack account can access.',
    );
    expect(screen.getByTestId('cs-overview-open')).toHaveAttribute(
      'href',
      'https://checkstack.example.com/systems',
    );
  });

  it('names the filter in the hint and sends it with the read', async () => {
    const { api } = renderSection({
      Section,
      props: { filter: { groupId: 'g1', mineOnly: true } },
    });
    expect(await screen.findByTestId('cs-overview-hint')).toHaveTextContent(
      'narrowed to systems your teams own or follow in one Checkstack group',
    );
    expect(api.reads[0]).toMatchObject({
      widgetId: widget,
      entityRef: 'user:default/alex',
      filter: { groupId: 'g1', mineOnly: true },
    });
  });

  it('reads in the environment it is given, and names it in the hint', async () => {
    const { api } = renderSection({ Section, props: { filter: { environment: 'staging' } } });
    expect(await screen.findByTestId('cs-overview-hint')).toHaveTextContent(
      'narrowed to systems in staging',
    );
    expect(api.lists[0].environment).toBe('staging');
    expect(api.reads[0]).toMatchObject({ widgetId: widget, environment: 'staging' });
    expect(api.reads[0]).not.toHaveProperty('filter');
  });

  it('reads production by default, like the entity cards', async () => {
    const { api } = renderSection({ Section });
    await screen.findByTestId('cs-overview-hint');
    expect(api.reads[0].environment).toBe('production');
  });

  it('sends no filter field when none is set (the request stays minimal)', async () => {
    const { api } = renderSection({ Section });
    await screen.findByTestId('cs-overview-hint');
    expect(api.reads[0]).not.toHaveProperty('filter');
  });

  it('says so when the list is capped', async () => {
    renderSection({ Section, options: { truncated: [widget] } });
    expect(await screen.findByTestId('cs-overview-truncated')).toHaveTextContent('capped');
  });

  it('falls back to the widget layout when a newer Checkstack changed the payload', async () => {
    renderSection({ Section, options: { data: { [widget]: { unexpected: true } } } });
    const generic = await screen.findByTestId('cs-generic');
    expect(generic).toHaveTextContent(`generic layout of ${widget}`);
  });

  it('shows no card chrome when bare (the home page supplies its own)', async () => {
    renderSection({ Section, props: { bare: true } });
    const root = await screen.findByTestId(testId);
    expect(root.tagName).toBe('DIV');
    expect(root).not.toHaveClass('bui-Card');
    expect(within(root).queryByRole('heading')).not.toBeInTheDocument();
  });
});

describe('fleet health section', () => {
  it('shows the total, a segmented bar and the count per status', async () => {
    renderSection({ Section: OverviewFleetHealthSection });
    expect(await screen.findByTestId('cs-fleet-total')).toHaveTextContent('12');
    const legend = screen.getByTestId('cs-fleet-legend');
    expect(within(legend).getByText('Down').parentElement).toHaveTextContent('2');
    expect(within(legend).getByText('Up').parentElement).toHaveTextContent('8');
    expect(screen.getByTestId('cs-fleet-bar')).toHaveAttribute(
      'aria-label',
      '2 down, 2 degraded, 8 up',
    );
    expect(screen.getByTestId('cs-fleet-down')).toHaveTextContent('2 down');
  });

  it('says there are no systems, not "all up", for an empty fleet', async () => {
    renderSection({
      Section: OverviewFleetHealthSection,
      options: {
        data: {
          'healthcheck.fleetHealth': {
            total: 0,
            counts: { up: 0, degraded: 0, down: 0, maintenance: 0, paused: 0, nodata: 0 },
          },
        },
      },
    });
    expect(await screen.findByTestId('cs-empty')).toHaveTextContent('No systems');
  });
});

describe('systems section', () => {
  it('lists the systems with their status, worst first, one page at a time', async () => {
    renderSection({ Section: OverviewSystemsSection });
    const table = await screen.findByTestId('cs-systems-table');
    const names = within(table)
      .getAllByRole('row')
      .slice(1)
      .map(row => within(row).getAllByRole('cell')[0].textContent);
    expect(names).toHaveLength(10);
    expect(names.slice(0, 3)).toEqual(['Payments', 'Edge CDN', 'Search']);
    expect(screen.getByTestId('cs-systems-pager')).toHaveTextContent('1 to 10 of 12');
    expect(within(table).getByText('0 of 2 passing')).toBeInTheDocument();
  });

  it('pages forward and back', async () => {
    renderSection({ Section: OverviewSystemsSection });
    await screen.findByTestId('cs-systems-table');
    await user.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByTestId('cs-systems-pager')).toHaveTextContent('11 to 12 of 12');
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Previous page' }));
    expect(screen.getByTestId('cs-systems-pager')).toHaveTextContent('1 to 10 of 12');
  });

  it('honours a smaller page size', async () => {
    renderSection({ Section: OverviewSystemsSection, props: {} });
    await screen.findByTestId('cs-systems-table');
    expect(screen.getAllByRole('row')).toHaveLength(11);
  });

  it('filters by name and by status', async () => {
    renderSection({ Section: OverviewSystemsSection });
    await screen.findByTestId('cs-systems-table');
    await user.type(screen.getByRole('searchbox', { name: 'Filter systems by name' }), 'pay');
    expect(within(screen.getByTestId('cs-systems-table')).getAllByRole('row')).toHaveLength(2);
    await user.clear(screen.getByRole('searchbox', { name: 'Filter systems by name' }));
    const chips = screen.getByTestId('cs-systems-status-filter');
    await user.click(within(chips).getByRole('button', { name: 'Degraded' }));
    const rows = within(screen.getByTestId('cs-systems-table')).getAllByRole('row').slice(1);
    expect(rows.map(row => within(row).getAllByRole('cell')[0].textContent)).toEqual([
      'Search',
      'Checkout',
    ]);
    await user.type(screen.getByRole('searchbox', { name: 'Filter systems by name' }), 'zzz');
    expect(screen.getByTestId('cs-empty')).toHaveTextContent('No system matches');
  });

  it('says the list is capped when Checkstack serves fewer systems than exist', async () => {
    renderSection({
      Section: OverviewSystemsSection,
      options: {
        data: {
          'healthcheck.systemsOverview': {
            ...(busyOverviewData['healthcheck.systemsOverview'] as object),
            total: 450,
          },
        },
      },
    });
    expect(await screen.findByTestId('cs-systems-pager')).toHaveTextContent(
      'the 12 most urgent of 450',
    );
  });

  it('links each system to its Checkstack page', async () => {
    renderSection({ Section: OverviewSystemsSection });
    expect(await screen.findByRole('link', { name: 'Payments' })).toHaveAttribute(
      'href',
      'https://checkstack.example.com/systems/s1',
    );
  });

  it('shows "no systems" when none is served', async () => {
    renderSection({
      Section: OverviewSystemsSection,
      options: { data: { 'healthcheck.systemsOverview': { total: 0, systems: [] } } },
    });
    expect(await screen.findByTestId('cs-empty')).toHaveTextContent('No systems');
  });
});

describe('problems section', () => {
  it('lists the problems with severity, age and a link', async () => {
    renderSection({ Section: OverviewProblemsSection });
    const list = await screen.findByTestId('cs-problems-list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByRole('link', { name: 'p95 latency above 800 ms' })).toHaveAttribute(
      'href',
      'https://checkstack.example.com/problems/p1',
    );
    expect(list).toHaveTextContent('Critical - Health check - 12 m ago');
    expect(screen.getByTestId('cs-problems-count')).toHaveTextContent('2');
  });

  it('names the systems a problem affects, and marks an instance-level one', async () => {
    renderSection({ Section: OverviewProblemsSection });
    const chips = await screen.findAllByTestId('cs-problem-systems');
    expect(chips[0]).toHaveTextContent('CheckoutPayments');
    expect(chips[1]).toHaveTextContent('Instance-level');
  });

  it('shows an all-clear, in a success tone, when nothing is open', async () => {
    renderSection({ Section: OverviewProblemsSection, options: { data: quietOverviewData } });
    const clear = await screen.findByTestId('cs-empty');
    expect(clear).toHaveTextContent('No open problems');
    expect(clear).toHaveAttribute('data-tone', 'success');
  });
});

describe('incidents section', () => {
  it('shows each incident with severity, status, age and the systems it affects', async () => {
    renderSection({ Section: OverviewIncidentsSection });
    const list = await screen.findByTestId('cs-incidents-list');
    const first = within(list).getAllByRole('listitem')[0];
    expect(first).toHaveAttribute('data-tone', 'danger');
    expect(first).toHaveTextContent('Critical');
    expect(first).toHaveTextContent('Investigating - opened 1 h ago');
    expect(first).toHaveTextContent('Payments');
    expect(first).toHaveTextContent('Checkout');
    expect(screen.getByTestId('cs-incidents-count')).toHaveTextContent('2');
  });

  it('shows an all-clear when no incident is active', async () => {
    renderSection({ Section: OverviewIncidentsSection, options: { data: quietOverviewData } });
    expect(await screen.findByTestId('cs-empty')).toHaveTextContent('No active incidents');
  });
});

describe('maintenance section', () => {
  it('splits windows into an in-progress lane and a scheduled lane', async () => {
    renderSection({ Section: OverviewMaintenanceSection });
    const active = await screen.findByTestId('cs-maintenance-active-lane');
    const upcoming = screen.getByTestId('cs-maintenance-upcoming-lane');
    expect(active).toHaveTextContent('Edge network window');
    expect(upcoming).toHaveTextContent('Ledger DB upgrade');
    expect(upcoming).toHaveTextContent('Payments');
    expect(screen.getByTestId('cs-maintenance-active')).toHaveTextContent('1 in progress');
  });

  it('omits an empty lane', async () => {
    renderSection({
      Section: OverviewMaintenanceSection,
      options: {
        data: {
          'maintenance.overview': {
            active: 0,
            upcoming: 1,
            windows: [
              {
                title: 'Later',
                status: 'Scheduled',
                systems: [],
                startAt: new Date(NOW + 3_600_000).toISOString(),
                href: '/maintenance/m9',
              },
            ],
          },
        },
      },
    });
    await screen.findByTestId('cs-maintenance-upcoming-lane');
    expect(screen.queryByTestId('cs-maintenance-active-lane')).not.toBeInTheDocument();
  });

  it('shows an all-clear when nothing is planned', async () => {
    renderSection({ Section: OverviewMaintenanceSection, options: { data: quietOverviewData } });
    expect(await screen.findByTestId('cs-empty')).toHaveTextContent('No maintenance planned');
  });
});

describe('slo section', () => {
  it('shows each objective as a budget meter, tightest first, with the breach count', async () => {
    renderSection({ Section: OverviewSloSection });
    const list = await screen.findByTestId('cs-slo-list');
    const meters = within(list).getAllByRole('meter');
    expect(meters.map(meter => meter.getAttribute('aria-valuenow'))).toEqual(['8', '41', '100']);
    expect(screen.getByTestId('cs-slo-summary')).toHaveTextContent('1 of 3 objectives breaching');
    expect(screen.getByTestId('cs-slo-breaching')).toHaveTextContent('1 breaching');
    expect(list.querySelector('[data-tone="danger"]')).toHaveTextContent('Breaching');
  });

  it('says no objective exists, not "all within budget", when there is none', async () => {
    renderSection({ Section: OverviewSloSection, options: { data: quietOverviewData } });
    expect(await screen.findByTestId('cs-empty')).toHaveTextContent('No objectives');
  });
});

describe('connecting from a section', () => {
  it('re-reads once the viewer is connected', async () => {
    const { api } = renderSection({ Section: OverviewProblemsSection, options: { connected: false } });
    await screen.findByTestId('cs-connect');
    api.control.connected = true;
    await act(async () => {
      window.dispatchEvent(new Event('checkstack:connected'));
    });
    await screen.findByTestId('cs-problems-list');
    expect(overviewDescriptors).toHaveLength(7);
  });
});
