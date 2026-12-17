import { Alert, Skeleton, Text } from '@backstage/ui';
import { useEntity } from '@backstage/plugin-catalog-react';
import { useApi } from '@backstage/frontend-plugin-api';
import { useState } from 'react';

import type { EntityLink } from '@checkstack/backstage-plugin-common';

import { checkstackApiRef } from '../api/client';
import { ConnectCheckstack } from './ConnectCheckstack';
import { WidgetCard } from './WidgetCard';
import styles from './surfaces.module.css';
import { linkBarModel } from './linkBarModel';
import { entityRefFrom, useEntityLinks } from './useEntityLinks';
import { useWidgetSurface } from './useWidgetSurface';

const ENVIRONMENTS = ['production', 'staging', 'development'];

/** The tab's link bar: the real link, or the connect / unlinked message. */
function LinkBar({
  link,
  suggested,
  needsConnect,
}: {
  link?: EntityLink;
  suggested?: EntityLink;
  needsConnect: boolean;
}) {
  if (link) return <LinkHeader link={link} />;
  if (needsConnect) {
    return (
      <span data-testid="cs-link-bar">
        Connect Checkstack to see this component&apos;s link
      </span>
    );
  }
  return (
    <span data-testid="cs-link-bar">
      This component is not linked to a Checkstack system
      {suggested ? (
        <>
          {'. Suggested: '}
          <strong>{suggested.systemName}</strong>
          {' (accept it in the Checkstack link review)'}
        </>
      ) : null}
    </span>
  );
}

/** How a link's provenance reads in the header ("by annotation"). */
const provenanceWord = ({ provenance }: { provenance: EntityLink['provenance'] }): string => {
  switch (provenance) {
    case 'annotation':
      return 'annotation';
    case 'imported':
      return 'a Checkstack import';
    default:
      return 'a suggestion';
  }
};

/** The link header: the real link, its provenance and its readable source. */
function LinkHeader({ link }: { link: EntityLink }) {
  return (
    <span data-testid="cs-link-bar">
      Linked to <strong>{link.systemName}</strong> by{' '}
      {provenanceWord({ provenance: link.provenance })}
      {link.source ? (
        <>
          {' in '}
          {link.sourceUrl ? (
            <a
              className={styles.footerLink}
              href={link.sourceUrl}
              target="_blank"
              rel="noreferrer"
            >
              {link.source}
            </a>
          ) : (
            link.source
          )}
        </>
      ) : null}
      {link.verified ? ', verified' : ''}
    </span>
  );
}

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
  // Bumped when the viewer connects, so the link header re-resolves too (the
  // widget surface reloads itself; the link header is a separate read).
  const [refreshKey, setRefreshKey] = useState(0);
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
    onConnected: () => setRefreshKey(value => value + 1),
  });
  const { links } = useEntityLinks({ entityRef, environment, refreshKey });

  // A suggestion is not a link: only an applied link is stated and opened.
  const { applied: primaryLink, suggested } = linkBarModel({ links });
  const openUrl = primaryLink
    ? `${api.baseUrl.replace(/\/$/, '')}/systems/${primaryLink.systemId}`
    : undefined;

  return (
    <div className={styles.tab} data-testid="cs-entity-tab">
      <div className={styles.linkBar}>
        <LinkBar
          link={primaryLink}
          suggested={suggested}
          needsConnect={surface.status === 'needs-connect'}
        />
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
