import { TestApiProvider } from '@backstage/frontend-test-utils';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';

import { checkstackApiRef } from '../api/client';
import type { EntityCardProps } from './context';
import { EntityHealthCard } from './HealthCard';
import { EntityIncidentsCard } from './IncidentsCard';
import { EntityProblemsCard } from './ProblemsCard';
import { EntitySloCard } from './SloCard';
import {
  NOW,
  appliedLink,
  quietData,
  fullBusyData,
  fullEntityDescriptors,
  scriptedApi,
  type ScriptedApiOptions,
} from './testApi';

const ENTITY_REF = 'component:default/checkout-api';

const renderCard = ({
  Card,
  options,
}: {
  Card: ComponentType<EntityCardProps>;
  options?: ScriptedApiOptions;
}) => {
  const api = scriptedApi(options);
  const view = render(
    <TestApiProvider apis={[[checkstackApiRef, api]]}>
      <Card entityRef={ENTITY_REF} now={NOW} />
    </TestApiProvider>,
  );
  return { api, ...view };
};

const sections = [
  { name: 'health', Card: EntityHealthCard, testId: 'cs-card-health' },
  { name: 'problems', Card: EntityProblemsCard, testId: 'cs-card-problems' },
  { name: 'incidents and maintenance', Card: EntityIncidentsCard, testId: 'cs-card-incidents' },
  { name: 'slo', Card: EntitySloCard, testId: 'cs-card-slo' },
] as const;

describe.each(sections)('$name card: shared states', ({ Card, testId }) => {
  it('shows a loading state first', async () => {
    renderCard({ Card });
    expect(screen.getByTestId('cs-loading')).toBeInTheDocument();
    await screen.findByTestId('cs-card-open');
  });

  it('asks the viewer to connect when there is no connection', async () => {
    const { api } = renderCard({ Card, options: { connected: false } });
    expect(await screen.findByTestId('cs-connect')).toBeInTheDocument();
    expect(api.calls.listWidgets).toBeUndefined();
  });

  it('says so when the entity is not linked, and never reads a widget', async () => {
    const { api } = renderCard({ Card, options: { links: [] } });
    const body = await screen.findByTestId('cs-not-linked');
    expect(body).toHaveTextContent('not linked to a Checkstack system');
    expect(screen.getByTestId(testId)).toHaveAttribute('data-state', 'not-linked');
    expect(api.calls.listWidgets).toBeUndefined();
  });

  it('does not treat a suggestion as a link', async () => {
    renderCard({
      Card,
      options: { links: [{ ...appliedLink, provenance: 'suggestion', verified: false }] },
    });
    const body = await screen.findByTestId('cs-not-linked');
    expect(body).toHaveTextContent('Checkstack suggests Checkout');
  });

  it('shows an error, not an empty state, when the connection read fails', async () => {
    renderCard({ Card, options: { connectionError: 'Checkstack is unreachable' } });
    const error = await screen.findByTestId('cs-error');
    expect(error).toHaveTextContent('Checkstack is unreachable');
    expect(screen.queryByTestId('cs-empty')).not.toBeInTheDocument();
  });

  it('renders nothing when the viewer may not read any of its widgets', async () => {
    const { container } = renderCard({
      Card,
      options: { served: [] },
    });
    await waitFor(() => expect(screen.queryByTestId('cs-loading')).not.toBeInTheDocument());
    expect(container).toBeEmptyDOMElement();
  });

  it('links to the linked system in Checkstack (an absolute URL)', async () => {
    renderCard({ Card });
    const link = await screen.findByTestId('cs-card-open');
    expect(link).toHaveAttribute('href', 'https://checkstack.example.com/systems/sys_checkout');
    expect(screen.getByTestId('cs-card-system')).toHaveTextContent('Checkout');
  });
});

describe('health card', () => {
  it('shows the status, the strip and every check with its last run', async () => {
    renderCard({ Card: EntityHealthCard });
    expect(await screen.findByTestId('cs-health-status')).toHaveTextContent('Degraded');
    expect(screen.getByTestId('cs-health-summary')).toHaveTextContent('1 of 2 checks passing');
    const strip = screen.getByTestId('cs-health-strip');
    expect(strip.children).toHaveLength(2);
    const rows = within(screen.getByTestId('cs-health-checks')).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Checkout API');
    expect(rows[0]).toHaveTextContent('30 s ago');
    expect(rows[1]).toHaveTextContent('Unhealthy');
    expect(rows[1]).toHaveAttribute('data-tone', 'danger');
  });

  it('shows the empty state when no check is configured', async () => {
    renderCard({
      Card: EntityHealthCard,
      options: {
        data: {
          ...quietData,
          'healthcheck.healthSection': { items: [] },
          'healthcheck.checks': { checks: [] },
        },
      },
    });
    expect(await screen.findByTestId('cs-empty')).toHaveTextContent(
      'No check is configured on the linked systems.',
    );
  });

  it('shows an inline error when the checks read fails, keeping the summary', async () => {
    renderCard({ Card: EntityHealthCard, options: { failing: ['healthcheck.checks'] } });
    expect(await screen.findByTestId('cs-error')).toHaveTextContent('502 Bad Gateway');
    expect(screen.getByTestId('cs-health-summary')).toBeInTheDocument();
    expect(screen.queryByTestId('cs-empty')).not.toBeInTheDocument();
  });

  it('falls back to the widget layout when the payload has a new shape', async () => {
    renderCard({
      Card: EntityHealthCard,
      options: { data: { 'healthcheck.checks': { checks: 'unexpected' }, 'healthcheck.healthSection': { items: [] } } },
    });
    expect(await screen.findByTestId('cs-generic')).toBeInTheDocument();
  });

  it('renders nothing for the part the viewer may not read', async () => {
    renderCard({ Card: EntityHealthCard, options: { denied: ['healthcheck.checks'] } });
    await screen.findByTestId('cs-health-summary');
    expect(screen.queryByTestId('cs-health-checks')).not.toBeInTheDocument();
  });
});

describe('problems card', () => {
  it('shows the count and each problem as an alert row', async () => {
    renderCard({ Card: EntityProblemsCard });
    expect(await screen.findByTestId('cs-problems-count')).toHaveTextContent('2');
    const rows = within(screen.getByTestId('cs-problems-list')).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('p95 latency above 800 ms');
    expect(rows[0]).toHaveAttribute('data-tone', 'danger');
  });

  it('shows a positive all-clear when nothing is open', async () => {
    renderCard({ Card: EntityProblemsCard, options: { data: quietData } });
    expect(await screen.findByTestId('cs-empty')).toHaveTextContent('No open problems');
    expect(screen.queryByTestId('cs-problems-count')).not.toBeInTheDocument();
  });

  it('shows an error, never the all-clear, when the read fails', async () => {
    renderCard({ Card: EntityProblemsCard, options: { failing: ['problems.openSection'] } });
    expect(await screen.findByTestId('cs-error')).toBeInTheDocument();
    expect(screen.queryByTestId('cs-empty')).not.toBeInTheDocument();
  });

  it('renders nothing when the viewer is denied', async () => {
    const { container } = renderCard({
      Card: EntityProblemsCard,
      options: { denied: ['problems.openSection'] },
    });
    await waitFor(() => expect(screen.queryByTestId('cs-loading')).not.toBeInTheDocument());
    expect(container).toBeEmptyDOMElement();
  });

  it('retries a failed read', async () => {
    const { api } = renderCard({
      Card: EntityProblemsCard,
      options: { failing: ['problems.openSection'] },
    });
    await screen.findByTestId('cs-error');
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() =>
      expect(api.calls['resolveWidgetData:problems.openSection']).toBeGreaterThanOrEqual(2),
    );
  });
});

describe('incidents and maintenance card', () => {
  it('shows incidents with severity and maintenance with the active window first', async () => {
    renderCard({ Card: EntityIncidentsCard });
    const incidents = await screen.findByTestId('cs-lane-incidents');
    expect(incidents).toHaveTextContent('Checkout latency');
    expect(incidents).toHaveTextContent('Minor');
    expect(incidents).toHaveTextContent('Investigating');
    expect(incidents).toHaveTextContent('opened 1 h ago');
    const windows = within(screen.getByTestId('cs-lane-maintenance')).getAllByRole('listitem');
    expect(windows[0]).toHaveTextContent('Network window');
    expect(windows[0]).toHaveTextContent('In progress');
    expect(windows[1]).toHaveTextContent('DB upgrade');
    expect(windows[1]).toHaveTextContent('starts in 1 h');
  });

  it('shows an empty state per lane', async () => {
    renderCard({ Card: EntityIncidentsCard, options: { data: quietData } });
    const incidents = await screen.findByTestId('cs-lane-incidents');
    expect(incidents).toHaveTextContent('No open incidents');
    expect(screen.getByTestId('cs-lane-maintenance')).toHaveTextContent(
      'No window is planned or in progress.',
    );
  });

  it('shows an error for the lane that failed, not an empty lane', async () => {
    renderCard({ Card: EntityIncidentsCard, options: { failing: ['incident.open'] } });
    expect(await screen.findByTestId('cs-error')).toBeInTheDocument();
    expect(screen.queryByTestId('cs-lane-incidents')).not.toBeInTheDocument();
    expect(screen.getByTestId('cs-lane-maintenance')).toBeInTheDocument();
  });
});

describe('slo card', () => {
  it('shows the budget remaining, the meter and the verdict', async () => {
    renderCard({ Card: EntitySloCard });
    expect(await screen.findByTestId('cs-slo-remaining')).toHaveTextContent('41%');
    expect(screen.getByRole('progressbar', { name: 'Error budget remaining' })).toHaveAttribute(
      'aria-valuenow',
      '41',
    );
    expect(screen.getByTestId('cs-slo-verdict')).toHaveTextContent('Within budget');
  });

  it('shows the empty state for a system with no objective (a null budget)', async () => {
    renderCard({
      Card: EntitySloCard,
      options: {
        data: { 'slo.budget': { remainingPercent: null, items: [] } },
      },
    });
    expect(await screen.findByTestId('cs-empty')).toHaveTextContent(
      'No objective is defined for the linked systems.',
    );
    expect(screen.queryByTestId('cs-slo-remaining')).not.toBeInTheDocument();
  });

  it('tones a nearly spent budget as danger', async () => {
    const { container } = renderCard({
      Card: EntitySloCard,
      options: {
        data: { 'slo.budget': { remainingPercent: 8, items: [{ title: 'Breaching', tone: 'danger' }] } },
      },
    });
    await screen.findByTestId('cs-slo-remaining');
    expect(container.querySelector('[data-tone="danger"]')).not.toBeNull();
  });
});

describe('connecting', () => {
  it('shows a compact prompt per card, and every card reads again when one connects', async () => {
    const api = scriptedApi({ connected: false });
    render(
      <TestApiProvider apis={[[checkstackApiRef, api]]}>
        <EntityHealthCard entityRef={ENTITY_REF} now={NOW} />
        <EntitySloCard entityRef={ENTITY_REF} now={NOW} />
      </TestApiProvider>,
    );
    expect(await screen.findAllByTestId('cs-connect')).toHaveLength(2);
    expect(screen.getAllByTestId('cs-connect-button')).toHaveLength(2);
    // The viewer connects through one surface; the event reaches every card.
    api.control.connected = true;
    act(() => {
      window.dispatchEvent(new Event('checkstack:connected'));
    });
    await waitFor(() => expect(screen.getAllByTestId('cs-card-open')).toHaveLength(2));
    expect(screen.queryByTestId('cs-connect')).not.toBeInTheDocument();
  });
});

describe('the shared read', () => {
  it('reads the connection, links and widget list once for several cards', async () => {
    const api = scriptedApi();
    render(
      <TestApiProvider apis={[[checkstackApiRef, api]]}>
        <EntityHealthCard entityRef={ENTITY_REF} now={NOW} />
        <EntityProblemsCard entityRef={ENTITY_REF} now={NOW} />
        <EntityIncidentsCard entityRef={ENTITY_REF} now={NOW} />
        <EntitySloCard entityRef={ENTITY_REF} now={NOW} />
      </TestApiProvider>,
    );
    await waitFor(() => expect(screen.getAllByTestId('cs-card-open')).toHaveLength(4));
    expect(api.calls.getConnection).toBe(1);
    expect(api.calls.resolveEntityLinks).toBe(1);
    expect(api.calls.listWidgets).toBe(1);
  });
});

describe('optional entity widgets', () => {
  const rc12 = { served: fullEntityDescriptors, data: fullBusyData };

  it('shows each check\'s recent runs as a strip on the health card', async () => {
    renderCard({ Card: EntityHealthCard, options: rc12 });
    const strips = await screen.findAllByTestId('cs-check-history');
    expect(strips).toHaveLength(2);
    expect(strips[1]).toHaveAttribute(
      'aria-label',
      'Payments probe, last 4 runs: Healthy, Unhealthy, Unhealthy, Degraded',
    );
  });

  it('shows the anomalies under the problems, and says "problems and anomalies"', async () => {
    renderCard({ Card: EntityProblemsCard, options: rc12 });
    const lane = await screen.findByTestId('cs-anomalies');
    expect(lane).toHaveTextContent('Active anomalies (1)');
    expect(lane).toHaveTextContent('Spike in response time - Checkout');
    expect(screen.getByTestId('cs-card-problems')).toHaveTextContent('Problems and anomalies');
  });

  it('is an all-clear only when there are no problems and no anomalies', async () => {
    renderCard({
      Card: EntityProblemsCard,
      options: {
        served: fullEntityDescriptors,
        data: {
          ...fullBusyData,
          'problems.openSection': { open: 0, problems: [] },
          'anomaly.activeSection': { active: 0, anomalies: [] },
        },
      },
    });
    expect(await screen.findByTestId('cs-empty')).toHaveTextContent('No open problems or anomalies');
  });

  it('shows the budget burn under the SLO meter', async () => {
    renderCard({ Card: EntitySloCard, options: rc12 });
    const burn = await screen.findByTestId('cs-slo-burn');
    expect(burn).toHaveTextContent('Burning 2.1x the sustainable rate - worsening');
    expect(burn).toHaveTextContent('41% left');
  });

  it.each([
    ['health', EntityHealthCard, 'cs-check-history'],
    ['problems', EntityProblemsCard, 'cs-anomalies'],
    ['slo', EntitySloCard, 'cs-slo-burn'],
  ] as const)('falls back to today\'s %s card, with no error, on a Checkstack without them', async (_name, Card, testId) => {
    renderCard({ Card });
    await screen.findByTestId('cs-card-open');
    expect(screen.queryByTestId(testId)).not.toBeInTheDocument();
    expect(screen.queryByTestId('cs-error')).not.toBeInTheDocument();
  });

  it('keeps the card when an optional widget fails to parse, without an error', async () => {
    renderCard({
      Card: EntitySloCard,
      options: { served: fullEntityDescriptors, data: { ...fullBusyData, 'slo.burn': { objectives: 'nope' } } },
    });
    await screen.findByTestId('cs-slo-remaining');
    expect(screen.queryByTestId('cs-slo-burn')).not.toBeInTheDocument();
  });
});
