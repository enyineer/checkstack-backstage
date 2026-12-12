import { Alert, Skeleton, Text } from '@backstage/ui';
import { useEntity } from '@backstage/plugin-catalog-react';
import { useApi } from '@backstage/frontend-plugin-api';
import { useState } from 'react';

import { checkstackApiRef } from '../api/client';
import { ConnectCheckstack } from './ConnectCheckstack';
import { WidgetCard } from './WidgetCard';
import styles from './surfaces.module.css';
import { entityRefFrom, useEntityLinks } from './useEntityLinks';
import { useWidgetSurface } from './useWidgetSurface';

const ENVIRONMENTS = ['production', 'staging', 'development'];

/**
 * The Checkstack tab on a catalog entity page (v1).
 *
 * It shows the link provenance, an environment picker defaulting to production,
 * and every widget of the `entity-section` surface, each resolved AS the viewer.
 * A viewer without access sees the denied state (nothing), never data.
 */
export function EntityCheckstackTab() {
  const { entity } = useEntity();
  const api = useApi(checkstackApiRef);
  const [environment, setEnvironment] = useState('production');
  const entityRef = entityRefFrom({
    kind: entity.kind,
    namespace: entity.metadata.namespace,
    name: entity.metadata.name,
  });
  const surface = useWidgetSurface({
    surface: 'entity-section',
    entityRef,
    environment,
    emptySubject: 'widgets',
  });
  const { links } = useEntityLinks({ entityRef, environment });

  const primaryLink = links[0];
  const openUrl = primaryLink
    ? `${api.baseUrl.replace(/\/$/, '')}/systems/${primaryLink.systemId}`
    : undefined;

  return (
    <div className={styles.tab} data-testid="cs-entity-tab">
      <div className={styles.linkBar}>
        {primaryLink ? (
          <span data-testid="cs-link-bar">
            Linked to <strong>{primaryLink.systemName}</strong> by{' '}
            {primaryLink.provenance}
            {primaryLink.verified ? ', verified' : ''}
          </span>
        ) : (
          <span data-testid="cs-link-bar">This component is not linked to a Checkstack system</span>
        )}
        <span className={styles.linkBarSpacer} />
        <label>
          <span className={styles.homeRowMeta}>environment </span>
          <select
            className={styles.envSelect}
            value={environment}
            onChange={event => setEnvironment(event.target.value)}
            aria-label="Environment"
            data-testid="cs-environment"
          >
            {ENVIRONMENTS.map(env => (
              <option key={env} value={env}>
                {env}
              </option>
            ))}
          </select>
        </label>
        {openUrl ? (
          <a
            className={styles.footerLink}
            href={openUrl}
            target="_blank"
            rel="noreferrer"
          >
            Open in Checkstack
          </a>
        ) : null}
      </div>

      {surface.status === 'needs-connect' ? (
        <ConnectCheckstack onConnect={surface.connect} connecting={surface.connecting} />
      ) : null}

      {surface.status === 'loading' ? (
        <div className={styles.widgetGrid} data-testid="cs-entity-loading">
          <Skeleton height={120} rounded />
          <Skeleton height={120} rounded />
          <Skeleton height={120} rounded />
        </div>
      ) : null}

      {surface.status === 'error' ? (
        <Alert
          status="warning"
          title="Checkstack is unreachable"
          description={surface.errorMessage}
          customActions={
            <button type="button" onClick={surface.reload}>
              Retry
            </button>
          }
        />
      ) : null}

      {surface.status === 'ready' ? renderReady() : null}
    </div>
  );

  function renderReady() {
    if (surface.widgets.length === 0) {
      return <Text className={styles.stateText}>No widgets you can see</Text>;
    }
    return (
      <div className={styles.widgetGrid}>
        {surface.widgets.map(widget => (
          <WidgetCard
            key={widget.descriptor.id}
            descriptor={widget.descriptor}
            state={widget.state}
            onRetry={surface.reload}
          />
        ))}
      </div>
    );
  }
}
