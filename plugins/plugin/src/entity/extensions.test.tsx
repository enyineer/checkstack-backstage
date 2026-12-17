import type { Entity } from '@backstage/catalog-model';
import {
  coreExtensionData,
  createFrontendModule,
} from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { createTestEntityPage } from '@backstage/plugin-catalog-react/testUtils';
import { renderTestApp } from '@backstage/frontend-test-utils';
import { screen, waitFor } from '@testing-library/react';

import { checkstackApiRef } from '../api/client';
import {
  checkstackCardOrderDataRef,
  checkstackPlugin,
  CHECKSTACK_TAB_ID,
} from '../plugin';
import { scriptedApi } from './testApi';

/**
 * The extension model: the Checkstack tab composes the cards attached to its
 * `cards` input, and a deployment reorders, disables or moves them from
 * app-config. These tests run the real plugin in a test app.
 */

type TestAppConfig = NonNullable<Parameters<typeof renderTestApp>[0]>['config'];

const annotated: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: 'checkout-api',
    namespace: 'default',
    annotations: { 'checkstack.dev/system-id': 'sys_checkout' },
  },
  spec: { type: 'service' },
};

const plain: Entity = {
  ...annotated,
  metadata: { name: 'unlinked-worker', namespace: 'default' },
};

const render = ({
  entity = annotated,
  extensions = [],
  api = scriptedApi(),
  modules = [],
}: {
  entity?: Entity;
  extensions?: Array<Record<string, unknown>>;
  api?: ReturnType<typeof scriptedApi>;
  modules?: Array<ReturnType<typeof createFrontendModule>>;
} = {}) => {
  const view = renderTestApp({
    features: [checkstackPlugin, ...modules],
    extensions: [createTestEntityPage({ entity })],
    apis: [[checkstackApiRef, api]],
    config: { app: { extensions } } as TestAppConfig,
    // The plugin also contributes home widgets and pages whose hosts (the home
    // page, the app router) are not part of this test app.
    isExpectedError: () => true,
  });
  return { api, ...view };
};

const sectionOrder = () =>
  screen
    .getAllByTestId(/^cs-card-(health|problems|incidents|slo)$/)
    .map(node => node.getAttribute('data-section'));

describe('the Checkstack tab', () => {
  it('has the id the cards attach to', () => {
    expect(CHECKSTACK_TAB_ID).toBe('entity-content:checkstack/checkstack');
  });

  it('composes the four cards by default, in order', async () => {
    render();
    await screen.findByTestId('cs-sections');
    await waitFor(() =>
      expect(sectionOrder()).toEqual(['health', 'problems', 'incidents', 'slo']),
    );
    expect(screen.getByTestId('cs-link-bar')).toHaveTextContent('Linked to Checkout');
  });

  it('does not render a card that app-config disabled', async () => {
    render({ extensions: [{ 'entity-card:checkstack/problems': false }] });
    await screen.findByTestId('cs-sections');
    await waitFor(() => expect(sectionOrder()).toEqual(['health', 'incidents', 'slo']));
  });

  it('reorders cards with `order` in app-config', async () => {
    render({
      extensions: [
        { 'entity-card:checkstack/slo': { config: { order: 1 } } },
        { 'entity-card:checkstack/health': { config: { order: 99 } } },
      ],
    });
    await screen.findByTestId('cs-sections');
    await waitFor(() =>
      expect(sectionOrder()).toEqual(['slo', 'problems', 'incidents', 'health']),
    );
  });

  it('shows one not-linked message, not four cards, for an unlinked component', async () => {
    const api = scriptedApi({ links: [] });
    // The compact status card reads on its own; this test is about the tab.
    render({
      entity: plain,
      api,
      extensions: [{ 'entity-card:checkstack/checkstack-status': false }],
    });
    expect(await screen.findByTestId('cs-not-linked')).toBeInTheDocument();
    expect(screen.queryByTestId('cs-sections')).not.toBeInTheDocument();
    expect(api.calls.listWidgets).toBeUndefined();
  });

  it('is gone when the tab itself is disabled', async () => {
    render({ extensions: [{ 'entity-content:checkstack/checkstack': false }] });
    // The overview still renders (it holds the status card), the tab is not there.
    await screen.findByTestId('cs-entity-card');
    expect(screen.queryByTestId('cs-entity-tab')).not.toBeInTheDocument();
    expect(screen.queryByTestId('cs-card-health')).not.toBeInTheDocument();
  });
});

describe('placing a card on the overview', () => {
  const overview = { id: 'entity-content:catalog/overview', input: 'cards' };

  it('re-attaches one card with attachTo, leaving the tab to the rest', async () => {
    render({
      extensions: [{ 'entity-card:checkstack/slo': { attachTo: overview } }],
    });
    await waitFor(() => expect(screen.getAllByTestId('cs-card-slo')).toHaveLength(1));
    const tab = await screen.findByTestId('cs-sections');
    await waitFor(() => expect(tab.querySelectorAll('[data-section]')).toHaveLength(3));
    expect(tab.querySelector('[data-section="slo"]')).toBeNull();
  });

  it('shows a card on the overview alone when the tab is disabled', async () => {
    render({
      extensions: [
        { 'entity-content:checkstack/checkstack': false },
        { 'entity-card:checkstack/health': { attachTo: overview } },
        { 'entity-card:checkstack/problems': { attachTo: overview } },
      ],
    });
    await screen.findByTestId('cs-card-health');
    expect(await screen.findByTestId('cs-card-problems')).toBeInTheDocument();
    expect(screen.queryByTestId('cs-entity-tab')).not.toBeInTheDocument();
    expect(screen.queryByTestId('cs-card-slo')).not.toBeInTheDocument();
  });

  it('keeps a card off an entity that has no Checkstack annotation', async () => {
    const api = scriptedApi();
    render({
      entity: plain,
      api,
      extensions: [
        { 'entity-content:checkstack/checkstack': false },
        { 'entity-card:checkstack/health': { attachTo: overview } },
      ],
    });
    // Wait for the page to settle: the (unfiltered) status card renders.
    await screen.findByTestId('cs-entity-card');
    expect(screen.queryByTestId('cs-card-health')).not.toBeInTheDocument();
  });

  it('lets config replace the default filter, then shows the not-linked state', async () => {
    const api = scriptedApi({ links: [] });
    render({
      entity: plain,
      api,
      extensions: [
        { 'entity-content:checkstack/checkstack': false },
        {
          'entity-card:checkstack/health': {
            attachTo: overview,
            config: { filter: { kind: 'component' } },
          },
        },
      ],
    });
    expect(await screen.findByTestId('cs-not-linked')).toBeInTheDocument();
  });

  it('reads the environment from the card config', async () => {
    const api = scriptedApi();
    const listWidgets = jest.spyOn(api, 'listWidgets');
    render({
      api,
      extensions: [
        { 'entity-content:checkstack/checkstack': false },
        {
          'entity-card:checkstack/health': {
            attachTo: overview,
            config: { environment: 'staging' },
          },
        },
      ],
    });
    await screen.findByTestId('cs-card-health');
    expect(listWidgets).toHaveBeenCalledWith(
      expect.objectContaining({ environment: 'staging' }),
    );
  });
});

describe('adding your own section to the tab (the README example)', () => {
  const runbook = EntityCardBlueprint.make({
    name: 'runbook',
    attachTo: { id: CHECKSTACK_TAB_ID, input: 'cards' },
    params: {
      loader: async () => <div data-testid="runbook-card" data-section="runbook" />,
      filter: entity => Boolean(entity.metadata.annotations?.['checkstack.dev/system-id']),
    },
  });
  const module = createFrontendModule({ pluginId: 'checkstack', extensions: [runbook] });

  it('renders after the Checkstack cards when it gives no order', async () => {
    render({ modules: [module] });
    const tab = await screen.findByTestId('cs-sections');
    await waitFor(() =>
      expect(
        [...tab.querySelectorAll('[data-section]')].map(node => node.getAttribute('data-section')),
      ).toEqual(['health', 'problems', 'incidents', 'slo', 'runbook']),
    );
  });

  it('is placed among the cards by checkstackCardOrderDataRef', async () => {
    const ordered = EntityCardBlueprint.makeWithOverrides({
      name: 'ordered',
      attachTo: { id: CHECKSTACK_TAB_ID, input: 'cards' },
      output: [
        coreExtensionData.reactElement,
        EntityCardBlueprint.dataRefs.filterFunction.optional(),
        EntityCardBlueprint.dataRefs.filterExpression.optional(),
        EntityCardBlueprint.dataRefs.type.optional(),
        checkstackCardOrderDataRef.optional(),
      ],
      factory(originalFactory) {
        return [
          ...originalFactory({
            loader: async () => <div data-testid="ordered-card" data-section="ordered" />,
          }),
          checkstackCardOrderDataRef(15),
        ];
      },
    });
    render({ modules: [createFrontendModule({ pluginId: 'checkstack', extensions: [ordered] })] });
    const tab = await screen.findByTestId('cs-sections');
    await waitFor(() =>
      expect(
        [...tab.querySelectorAll('[data-section]')].map(node => node.getAttribute('data-section')),
      ).toEqual(['health', 'ordered', 'problems', 'incidents', 'slo']),
    );
  });
});
