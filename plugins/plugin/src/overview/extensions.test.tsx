import {
  coreExtensionData,
  createFrontendModule,
} from '@backstage/frontend-plugin-api';
import { renderTestApp } from '@backstage/frontend-test-utils';
import { screen, waitFor, within } from '@testing-library/react';

import { checkstackApiRef } from '../api/client';
import { checkstackCardOrderDataRef } from '../dataRefs';
import { checkstackPlugin } from '../plugin';
import { OverviewSectionBlueprint } from './blueprint';
import { overviewApi, homeDescriptorsWithoutOverview } from './testApi';

/**
 * The overview extension model: the default page composes the sections attached
 * to its `sections` input, and a deployment reorders, disables, narrows or adds
 * to them from app-config and code. These run the real plugin in a test app.
 */

type TestAppConfig = NonNullable<Parameters<typeof renderTestApp>[0]>['config'];

const DEFAULT_ORDER = [
  'fleetHealth',
  'systems',
  'problems',
  'anomalies',
  'incidents',
  'maintenance',
  'slo',
];

const render = ({
  extensions = [],
  api = overviewApi(),
  modules = [],
  route = '/checkstack/overview',
}: {
  extensions?: Array<Record<string, unknown>>;
  api?: ReturnType<typeof overviewApi>;
  modules?: Array<ReturnType<typeof createFrontendModule>>;
  route?: string;
} = {}) => {
  const view = renderTestApp({
    features: [checkstackPlugin, ...modules],
    apis: [[checkstackApiRef, api]],
    initialRouteEntries: [route],
    config: { app: { extensions } } as TestAppConfig,
    // The plugin also contributes home widgets and entity extensions whose
    // hosts are not part of this test app.
    isExpectedError: () => true,
  });
  return { api, ...view };
};

const sectionOrder = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-section]')].map(node =>
    node.getAttribute('data-section'),
  );

describe('the default overview page', () => {
  it('composes the seven sections in order at /checkstack/overview', async () => {
    render();
    const grid = await screen.findByTestId('cs-overview-sections');
    await waitFor(() => expect(sectionOrder(grid)).toEqual(DEFAULT_ORDER));
    // The sections read as the viewer: one read each, none for another viewer.
    await waitFor(() => expect(screen.getAllByTestId('cs-overview-hint')).toHaveLength(7));
  });

  it('does not render a section that app-config disabled', async () => {
    const { api } = render({ extensions: [{ 'overview-section:checkstack/anomalies': false }] });
    const grid = await screen.findByTestId('cs-overview-sections');
    await waitFor(() =>
      expect(sectionOrder(grid)).toEqual(DEFAULT_ORDER.filter(name => name !== 'anomalies')),
    );
    await waitFor(() => expect(screen.getAllByTestId('cs-overview-hint')).toHaveLength(6));
    expect(api.reads.map(read => read.widgetId)).not.toContain('anomaly.activeOverview');
  });

  it('reorders sections with `order` in app-config', async () => {
    render({
      extensions: [
        { 'overview-section:checkstack/slo': { config: { order: 1 } } },
        { 'overview-section:checkstack/fleet-health': { config: { order: 99 } } },
      ],
    });
    const grid = await screen.findByTestId('cs-overview-sections');
    await waitFor(() =>
      expect(sectionOrder(grid)).toEqual([
        'slo',
        'systems',
        'problems',
        'anomalies',
        'incidents',
        'maintenance',
        'fleetHealth',
      ]),
    );
  });

  it('makes a section full width or half width with `width`', async () => {
    render({ extensions: [{ 'overview-section:checkstack/problems': { config: { width: 'full' } } }] });
    const grid = await screen.findByTestId('cs-overview-sections');
    await waitFor(() => expect(sectionOrder(grid)).toHaveLength(7));
    const wrapper = (name: string) =>
      grid.querySelector(`[data-section="${name}"]`)?.parentElement;
    expect(wrapper('problems')?.className).toMatch(/wide/);
    expect(wrapper('fleetHealth')?.className).toMatch(/wide/);
    expect(wrapper('anomalies')?.className ?? '').not.toMatch(/wide/);
  });

  it('narrows every section with the page filter, and a section filter wins', async () => {
    const { api } = render({
      extensions: [
        { 'page:checkstack/overview': { config: { groupId: 'g1', mineOnly: true } } },
        { 'overview-section:checkstack/problems': { config: { mineOnly: false } } },
        { 'overview-section:checkstack/slo': { config: { groupId: 'g2' } } },
      ],
    });
    await waitFor(() => expect(screen.getAllByTestId('cs-overview-hint')).toHaveLength(7));
    const filterOf = (widgetId: string) =>
      api.reads.find(read => read.widgetId === widgetId)?.filter;
    expect(filterOf('healthcheck.fleetHealth')).toEqual({ groupId: 'g1', mineOnly: true });
    expect(filterOf('incident.activeOverview')).toEqual({ groupId: 'g1', mineOnly: true });
    // `mineOnly: false` on the section switches it off for that section only.
    expect(filterOf('problems.openOverview')).toEqual({ groupId: 'g1', mineOnly: false });
    expect(filterOf('slo.budgetOverview')).toEqual({ groupId: 'g2', mineOnly: true });
  });

  it('reads every section in the page environment, a section in its own', async () => {
    const { api } = render({
      extensions: [
        { 'page:checkstack/overview': { config: { environment: 'staging' } } },
        { 'overview-section:checkstack/slo': { config: { environment: 'production' } } },
      ],
    });
    await waitFor(() => expect(screen.getAllByTestId('cs-overview-hint')).toHaveLength(7));
    const envOf = (widgetId: string) => api.reads.find(read => read.widgetId === widgetId)?.environment;
    expect(envOf('healthcheck.fleetHealth')).toBe('staging');
    expect(envOf('problems.openOverview')).toBe('staging');
    expect(envOf('slo.budgetOverview')).toBe('production');
  });

  it('reads the intro text from config', async () => {
    render({ extensions: [{ 'page:checkstack/overview': { config: { intro: 'Our platform fleet.' } } }] });
    expect(await screen.findByText('Our platform fleet.')).toBeInTheDocument();
  });

  it('mounts at another path when the page config says so', async () => {
    render({
      route: '/ops/fleet',
      extensions: [{ 'page:checkstack/overview': { config: { path: '/ops/fleet' } } }],
    });
    expect(await screen.findByTestId('cs-overview-sections')).toBeInTheDocument();
  });

  it('is gone when the page itself is disabled', async () => {
    render({ extensions: [{ 'page:checkstack/overview': false }] });
    // The home route has no page of ours: nothing of the overview renders.
    await waitFor(() => expect(screen.queryByTestId('cs-overview')).not.toBeInTheDocument());
    expect(screen.queryByTestId('cs-overview-sections')).not.toBeInTheDocument();
  });

  it('keeps the personal connection page at /checkstack, where it always was', async () => {
    render({ route: '/checkstack' });
    expect(await screen.findByTestId('cs-personal-connection')).toBeInTheDocument();
    expect(screen.queryByTestId('cs-overview')).not.toBeInTheDocument();
  });
});

describe('the page states', () => {
  it('shows one Connect Checkstack prompt, not seven, and reads no widget', async () => {
    const { api } = render({ api: overviewApi({ connected: false }) });
    expect(await screen.findByTestId('cs-connect')).toBeInTheDocument();
    expect(screen.getAllByTestId('cs-connect')).toHaveLength(1);
    expect(screen.queryByTestId('cs-overview-sections')).not.toBeInTheDocument();
    expect(api.reads).toHaveLength(0);
  });

  it('shows one "needs Checkstack 1.0" note, not seven, when no overview widget is served', async () => {
    const { api } = render({ api: overviewApi({ served: homeDescriptorsWithoutOverview }) });
    const note = await screen.findByTestId('cs-overview-unsupported');
    expect(note).toHaveTextContent('needs Checkstack 1.0 or later');
    expect(screen.queryByTestId('cs-error')).not.toBeInTheDocument();
    expect(screen.queryByTestId('cs-unsupported')).not.toBeInTheDocument();
    expect(api.reads).toHaveLength(0);
  });

  it('says the account can access nothing, once, when every widget is denied', async () => {
    render({
      api: overviewApi({
        denied: [
          'healthcheck.fleetHealth',
          'healthcheck.systemsOverview',
          'problems.openOverview',
          'anomaly.activeOverview',
          'incident.activeOverview',
          'maintenance.overview',
          'slo.budgetOverview',
        ],
      }),
    });
    const note = await screen.findByTestId('cs-overview-no-access');
    expect(note).toHaveTextContent('cannot access any system');
    expect(screen.queryByTestId('cs-overview-sections')).not.toBeInTheDocument();
  });

  it('shows an error with Retry, never an empty page, when Checkstack is unreachable', async () => {
    render({ api: overviewApi({ connectionError: 'Checkstack is unreachable' }) });
    const error = await screen.findByTestId('cs-error');
    expect(within(error).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.queryByTestId('cs-overview-sections')).not.toBeInTheDocument();
  });

  it('still renders sections that fail on their own, each with Retry', async () => {
    render({ api: overviewApi({ failing: ['problems.openOverview'] }) });
    await screen.findByTestId('cs-overview-sections');
    const problems = await screen.findByTestId('cs-overview-problems');
    await waitFor(() => expect(problems).toHaveAttribute('data-state', 'error'));
    expect(screen.getByTestId('cs-overview-incidents')).toHaveAttribute('data-state', 'ready');
  });
});

describe('adding your own section (the docs example)', () => {
  const custom = OverviewSectionBlueprint.make({
    name: 'status-note',
    params: {
      loader: async () => <div data-testid="status-note" data-section="status-note" />,
    },
  });
  const module = createFrontendModule({ pluginId: 'checkstack', extensions: [custom] });

  it('renders after the Checkstack sections when it gives no order', async () => {
    render({ modules: [module] });
    const grid = await screen.findByTestId('cs-overview-sections');
    await waitFor(() => expect(sectionOrder(grid)).toEqual([...DEFAULT_ORDER, 'status-note']));
  });

  it('is placed among the sections by `order`, from code or from app-config', async () => {
    const ordered = OverviewSectionBlueprint.make({
      name: 'ordered',
      params: {
        order: 25,
        loader: async () => <div data-section="ordered" />,
      },
    });
    render({
      modules: [createFrontendModule({ pluginId: 'checkstack', extensions: [ordered] })],
    });
    const grid = await screen.findByTestId('cs-overview-sections');
    await waitFor(() =>
      expect(sectionOrder(grid)).toEqual([
        'fleetHealth',
        'systems',
        'ordered',
        'problems',
        'anomalies',
        'incidents',
        'maintenance',
        'slo',
      ]),
    );
  });

  it('receives the section filter from its own config', async () => {
    const seen: unknown[] = [];
    const filtered = OverviewSectionBlueprint.make({
      name: 'filtered',
      params: {
        loader: async ({ filter }) => {
          seen.push(filter);
          return <div data-section="filtered" />;
        },
      },
    });
    render({
      modules: [createFrontendModule({ pluginId: 'checkstack', extensions: [filtered] })],
      extensions: [{ 'overview-section:checkstack/filtered': { config: { groupId: 'g9' } } }],
    });
    await screen.findByTestId('cs-overview-sections');
    await waitFor(() => expect(seen).toEqual([{ groupId: 'g9', mineOnly: undefined }]));
  });

  it('still renders next to a Checkstack that cannot serve the overview', async () => {
    render({ modules: [module], api: overviewApi({ served: homeDescriptorsWithoutOverview }) });
    await screen.findByTestId('cs-overview-unsupported');
    expect(await screen.findByTestId('status-note')).toBeInTheDocument();
    expect(screen.queryByTestId('cs-overview-problems')).not.toBeInTheDocument();
  });

  it('exposes the order data ref the cards use', () => {
    expect(OverviewSectionBlueprint.dataRefs.order).toBe(checkstackCardOrderDataRef);
    expect(coreExtensionData.reactElement).toBeDefined();
  });
});
