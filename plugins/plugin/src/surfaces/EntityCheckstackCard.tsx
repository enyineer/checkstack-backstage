import { Card, CardBody, CardHeader, Skeleton, Text } from '@backstage/ui';
import { useEntity } from '@backstage/plugin-catalog-react';

import { ConnectCheckstack } from './ConnectCheckstack';
import { WidgetBody } from './WidgetCard';
import styles from './surfaces.module.css';
import { entityRefFrom } from './useEntityLinks';
import { useWidgetSurface } from './useWidgetSurface';

/**
 * The Checkstack status card on a catalog entity page (v1, the card surface).
 *
 * The compact counterpart of the tab: the `entity-card` widgets of the entity,
 * resolved AS the viewer, with the same states (connect, loading, error,
 * empty, denied renders nothing).
 */
export function EntityCheckstackCard() {
  const { entity } = useEntity();
  const entityRef = entityRefFrom({
    kind: entity.kind,
    namespace: entity.metadata.namespace,
    name: entity.metadata.name,
  });
  const surface = useWidgetSurface({
    surface: 'entity-card',
    entityRef,
    emptySubject: 'status you can see',
  });

  if (surface.status === 'needs-connect') {
    return <ConnectCheckstack onConnect={surface.connect} connecting={surface.connecting} />;
  }

  return (
    <Card data-testid="cs-entity-card">
      <CardHeader>
        <Text variant="title-small" weight="bold">
          Checkstack
        </Text>
      </CardHeader>
      <CardBody>
        {surface.status === 'loading' ? (
          <div className={styles.skeletonRow}>
            <Skeleton height={40} rounded />
          </div>
        ) : null}
        {surface.status === 'error' ? (
          <Text className={styles.stateText}>{surface.errorMessage}</Text>
        ) : null}
        {surface.status === 'ready'
          ? surface.widgets.map(widget => (
              <WidgetBody
                key={widget.descriptor.id}
                descriptor={widget.descriptor}
                state={widget.state}
                onRetry={surface.reload}
              />
            ))
          : null}
      </CardBody>
    </Card>
  );
}
