import type { WidgetSurface } from './tokens';

/**
 * The widget ids Checkstack's default widgets contribute per host surface
 * (`<pluginId>.<widgetId>`, from `embed.listWidgets`).
 *
 * The plugin renders whatever a surface serves (the entity tab and card are
 * generic), but the Backstage HOME page needs a static extension per widget, so
 * the home ids are named here. The live contract suite asserts every id below is
 * still served, which is how a widget Checkstack renames or removes is noticed.
 */
export const CHECKSTACK_WIDGET_IDS = {
  'entity-section': [
    'problems.openSection',
    'maintenance.forEntity',
    'incident.open',
    'healthcheck.healthSection',
    'healthcheck.checks',
    'slo.budget',
  ],
  'entity-card': ['healthcheck.health'],
  home: [
    'problems.openHome',
    'catalog.mySystems',
    'maintenance.upcomingHome',
    'slo.budgetHome',
    'healthcheck.recentRuns',
    'dashboards.saved',
  ],
} as const satisfies Record<WidgetSurface, readonly string[]>;
