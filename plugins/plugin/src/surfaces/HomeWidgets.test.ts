import {
  CHECKSTACK_WIDGET_IDS,
  type WidgetDescriptor,
} from '@checkstack/backstage-plugin-common';

import { HOME_WIDGETS, pickWidget } from './HomeWidgets';
import type { ResolvedWidget } from './useWidgetSurface';

/**
 * The home widget shell matches a Checkstack widget id. The Checkstack ids are
 * camelCase (`catalog.mySystems`), so the match MUST be case-insensitive: a
 * case-sensitive "systems" would never match `catalog.mySystems`, and the "My
 * systems" widget would render its empty state instead of its data.
 */

const widget = (id: string): ResolvedWidget => ({
  descriptor: {
    id,
    surface: 'home',
    title: id,
    appliesTo: {},
    environment: 'production',
    layout: { version: 1, root: { type: 'text', markdown: id } },
  } as WidgetDescriptor,
  state: {
    kind: 'ready',
    envelope: {
      widgetId: id,
      data: {},
      dtoVersion: 1,
      freshAt: '2026-12-11T22:00:00.000Z',
      openUrl: '/',
      truncated: false,
    },
  },
});

const widgets = [
  widget('problems.openHome'),
  widget('catalog.mySystems'),
  widget('maintenance.upcomingHome'),
  widget('slo.budgetHome'),
  widget('healthcheck.recentRuns'),
  widget('dashboards.saved'),
];

describe('pickWidget', () => {
  it('matches catalog.mySystems for the "systems" home widget (case-insensitive)', () => {
    expect(pickWidget({ widgets, widgetId: 'systems' })?.descriptor.id).toBe(
      'catalog.mySystems',
    );
  });

  it('matches the other home widgets by a substring', () => {
    expect(pickWidget({ widgets, widgetId: 'problems' })?.descriptor.id).toBe(
      'problems.openHome',
    );
    expect(pickWidget({ widgets, widgetId: 'maintenance' })?.descriptor.id).toBe(
      'maintenance.upcomingHome',
    );
    expect(pickWidget({ widgets, widgetId: 'slo' })?.descriptor.id).toBe(
      'slo.budgetHome',
    );
  });

  it('returns undefined when nothing matches', () => {
    expect(pickWidget({ widgets, widgetId: 'nonexistent' })).toBeUndefined();
  });
});

describe('HOME_WIDGETS', () => {
  it('names every home widget Checkstack serves by its exact id', () => {
    for (const entry of HOME_WIDGETS) {
      expect(pickWidget({ widgets, widgetId: entry.widgetId })?.descriptor.id).toBe(
        entry.widgetId,
      );
    }
    // The home widgets this plugin registers are exactly the ones the contract
    // suite asserts Checkstack still serves.
    expect(HOME_WIDGETS.map(entry => entry.widgetId)).toEqual([
      ...CHECKSTACK_WIDGET_IDS.home,
    ]);
  });

  it('falls back to the short hint when an exact id was renamed', () => {
    const renamed = [widget('healthcheck.latestRuns')];
    expect(pickWidget({ widgets: renamed, widgetId: 'healthcheck.recentRuns' })).toBeUndefined();
    expect(pickWidget({ widgets: renamed, widgetId: 'runs' })?.descriptor.id).toBe(
      'healthcheck.latestRuns',
    );
  });
});
