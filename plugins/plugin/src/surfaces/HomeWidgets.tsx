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
  /** Which Checkstack widget id this home widget renders. */
  widgetId: string;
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

export function HomeWidgetContent({ widgetId }: HomeWidgetContentProps) {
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

  const widget = pickWidget({ widgets: surface.widgets, widgetId });
  if (!widget) {
    return <Text className={styles.stateText}>No data you can see</Text>;
  }
  return (
    <div className={styles.homeWidget} data-testid={`cs-home-${widgetId}`}>
      <WidgetBody
        descriptor={widget.descriptor}
        state={widget.state}
        onRetry={surface.reload}
      />
    </div>
  );
}

/** The four home widget ids Checkstack contributes, in display order. */
export const HOME_WIDGETS = [
  { name: 'problems', widgetId: 'problems', title: 'Problems in my systems' },
  { name: 'my-systems', widgetId: 'systems', title: 'My systems' },
  { name: 'maintenance', widgetId: 'maintenance', title: 'Upcoming maintenance' },
  { name: 'slo-budget', widgetId: 'slo', title: 'SLO budget' },
] as const;
