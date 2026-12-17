import { Skeleton, Text } from '@backstage/ui';

import { ConnectCheckstack } from './ConnectCheckstack';
import { WidgetBody } from './WidgetCard';
import styles from './surfaces.module.css';
import { useWidgetSurface, type ResolvedWidget } from './useWidgetSurface';

/**
 * The home page widgets (v4).
 *
 * Checkstack contributes its home widgets as DATA: each Backstage home widget is
 * a thin shell that resolves the `home` surface and renders the Checkstack
 * widget whose id it matches, so the design lives in the Checkstack widget
 * layout and not in Backstage code.
 */
export interface HomeWidgetContentProps {
  /** Which Checkstack widget id this home widget renders (`<plugin>.<widget>`). */
  widgetId: string;
  /**
   * A short name used when the exact id is not served (a Checkstack release that
   * renamed the widget): matched against the end of an id, then anywhere in it.
   */
  hint?: string;
}

export const pickWidget = ({
  widgets,
  widgetId,
}: {
  widgets: ResolvedWidget[];
  widgetId: string;
}): ResolvedWidget | undefined => {
  const needle = widgetId.toLowerCase();
  const exact = widgets.find(widget => widget.descriptor.id === widgetId);
  if (exact) return exact;
  const suffix = widgets.find(widget =>
    widget.descriptor.id.toLowerCase().endsWith(`.${needle}`),
  );
  if (suffix) return suffix;
  return widgets.find(widget =>
    widget.descriptor.id.toLowerCase().includes(needle),
  );
};

export function HomeWidgetContent({ widgetId, hint }: HomeWidgetContentProps) {
  const surface = useWidgetSurface({
    surface: 'home',
    emptySubject: 'data',
  });

  if (surface.status === 'needs-connect') {
    return (
      <ConnectCheckstack onConnect={surface.connect} connecting={surface.connecting} />
    );
  }
  if (surface.status === 'loading') {
    return (
      <div className={styles.skeletonRow}>
        <Skeleton height={32} rounded />
        <Skeleton height={32} rounded />
        <Skeleton height={32} rounded />
      </div>
    );
  }
  if (surface.status === 'error') {
    return <Text className={styles.stateText}>{surface.errorMessage}</Text>;
  }

  const widget =
    pickWidget({ widgets: surface.widgets, widgetId }) ??
    (hint ? pickWidget({ widgets: surface.widgets, widgetId: hint }) : undefined);
  if (!widget) {
    return <Text className={styles.stateText}>No data you can see</Text>;
  }
  return (
    <div className={styles.homeWidget} data-testid={`cs-home-${hint ?? widgetId}`}>
      <WidgetBody
        descriptor={widget.descriptor}
        state={widget.state}
        onRetry={surface.reload}
      />
    </div>
  );
}

/**
 * The home widgets Checkstack contributes (`surface: "home"`), in display order.
 * `widgetId` is the exact id the Checkstack embed platform serves; `hint` is the
 * short name used for the test id and as the fallback match.
 */
export const HOME_WIDGETS = [
  { name: 'problems', widgetId: 'problems.openHome', hint: 'problems', title: 'Problems in my systems' },
  { name: 'my-systems', widgetId: 'catalog.mySystems', hint: 'systems', title: 'My systems' },
  { name: 'maintenance', widgetId: 'maintenance.upcomingHome', hint: 'maintenance', title: 'Upcoming maintenance' },
  { name: 'slo-budget', widgetId: 'slo.budgetHome', hint: 'slo', title: 'SLO budget' },
  { name: 'recent-runs', widgetId: 'healthcheck.recentRuns', hint: 'runs', title: 'Recent health check runs' },
  { name: 'dashboards', widgetId: 'dashboards.saved', hint: 'dashboards', title: 'Your dashboards' },
] as const;
