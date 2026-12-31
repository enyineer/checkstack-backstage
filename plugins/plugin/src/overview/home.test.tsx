import { createExtensionTester, renderInTestApp } from '@backstage/frontend-test-utils';
import { homePageWidgetDataRef } from '@backstage/plugin-home-react/alpha';
import { screen, waitFor } from '@testing-library/react';

import { checkstackApiRef } from '../api/client';
import { checkstackPlugin } from '../plugin';
import { BUILT_IN_OVERVIEW_SECTION_NAMES } from './builtIn';
import { overviewApi, homeDescriptorsWithoutOverview } from './testApi';

/**
 * The overview sections on the Backstage home page: one `home-page-widget`
 * extension per section, named `checkstack-overview-<name>`, that renders the
 * section without its own card (the home page already frames every widget).
 */

const SECTION_TEST_IDS: Record<(typeof BUILT_IN_OVERVIEW_SECTION_NAMES)[number], string> = {
  'fleet-health': 'cs-overview-fleetHealth',
  systems: 'cs-overview-systems',
  problems: 'cs-overview-problems',
  anomalies: 'cs-overview-anomalies',
  incidents: 'cs-overview-incidents',
  maintenance: 'cs-overview-maintenance',
  slo: 'cs-overview-slo',
};

const widgetOf = ({
  name,
  config,
}: {
  name: string;
  config?: Record<string, unknown>;
}) => {
  const extension = checkstackPlugin.getExtension(
    `home-page-widget:checkstack/overview-${name}` as never,
  );
  const tester = createExtensionTester(extension as never, { config } as never);
  return (tester as unknown as { get: (ref: unknown) => { name?: string; title?: string; component: JSX.Element } }).get(
    homePageWidgetDataRef,
  );
};

describe.each(BUILT_IN_OVERVIEW_SECTION_NAMES)('home widget overview-%s', name => {
  it('is named, titled and described for the home page widget catalog', () => {
    const widget = widgetOf({ name });
    expect(widget.name).toBe(`checkstack-overview-${name}`);
    expect(widget.title).toBeTruthy();
  });

  it('renders the section bare, as the viewer', async () => {
    const api = overviewApi();
    renderInTestApp(widgetOf({ name }).component, { apis: [[checkstackApiRef, api]] });
    const root = await screen.findByTestId(SECTION_TEST_IDS[name]);
    await waitFor(() => expect(root).toHaveAttribute('data-state', 'ready'));
    expect(root.tagName).toBe('DIV');
    expect(api.reads).toHaveLength(1);
  });

  it('says which Checkstack it needs when no overview widget is served', async () => {
    renderInTestApp(widgetOf({ name }).component, {
      apis: [[checkstackApiRef, overviewApi({ served: homeDescriptorsWithoutOverview })]],
    });
    expect(await screen.findByTestId('cs-unsupported')).toHaveTextContent(
      'needs Checkstack 1.0 or later',
    );
  });

  it('takes a group and mineOnly from its app-config', async () => {
    const api = overviewApi();
    renderInTestApp(widgetOf({ name, config: { groupId: 'g1', mineOnly: true } }).component, {
      apis: [[checkstackApiRef, api]],
    });
    await screen.findByTestId('cs-overview-hint');
    expect(api.reads[0].filter).toEqual({ groupId: 'g1', mineOnly: true });
  });
});
