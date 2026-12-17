import { Alert, Button, Skeleton, Text } from '@backstage/ui';
import { useApi } from '@backstage/frontend-plugin-api';
import type { EntityLink, WidgetEnvironment } from '@checkstack/backstage-plugin-common';
import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { CheckstackNotConnectedError, checkstackApiRef } from '../api/client';
import { ConnectCheckstack } from '../surfaces/ConnectCheckstack';
import { linkBarModel } from '../surfaces/linkBarModel';
import surfaces from '../surfaces/surfaces.module.css';
import cards from './cards.module.css';
import { CheckstackEnvironmentProvider, WithEntityRef } from './context';
import { EntityHealthCard } from './HealthCard';
import { EntityIncidentsCard } from './IncidentsCard';
import { EntityProblemsCard } from './ProblemsCard';
import { EntitySloCard } from './SloCard';
import { loadConnection, loadEntityLinks } from './sectionClient';
import { useConnect, useOnConnected } from './useConnect';

const ENVIRONMENTS = ['production', 'staging', 'development'];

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

type TabGate =
  | { kind: 'loading' }
  | { kind: 'needs-connect' }
  | { kind: 'error'; message: string }
  | { kind: 'not-linked'; suggested?: EntityLink }
  | { kind: 'linked'; link: EntityLink };

/** The viewer's connection and the entity's applied link, for the tab's bar. */
function useTabGate({
  entityRef,
  environment,
}: {
  entityRef: string;
  environment: WidgetEnvironment;
}): { gate: TabGate; reload: () => void; connect: () => Promise<void>; connecting: boolean } {
  const api = useApi(checkstackApiRef);
  const [gate, setGate] = useState<TabGate>({ kind: 'loading' });
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce(value => value + 1), []);
  const { connect, connecting } = useConnect({ onConnected: reload });
  useOnConnected({ onConnected: reload });

  useEffect(() => {
    let cancelled = false;
    const force = nonce > 0;
    const run = async () => {
      setGate({ kind: 'loading' });
      try {
        const connection = await loadConnection({ api, force });
        if (cancelled) return;
        if (!connection.connected) {
          setGate({ kind: 'needs-connect' });
          return;
        }
        const links = await loadEntityLinks({ api, entityRef, environment, force });
        if (cancelled) return;
        const { applied, suggested } = linkBarModel({ links });
        setGate(applied ? { kind: 'linked', link: applied } : { kind: 'not-linked', suggested });
      } catch (error) {
        if (cancelled) return;
        setGate(
          error instanceof CheckstackNotConnectedError
            ? { kind: 'needs-connect' }
            : {
                kind: 'error',
                message: error instanceof Error ? error.message : 'Checkstack is unreachable.',
              },
        );
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [api, entityRef, environment, nonce]);

  return { gate, reload, connect, connecting };
}

/** The tab's link bar: the real link, or the connect / unlinked message. */
function LinkBar({ gate }: { gate: TabGate }) {
  if (gate.kind === 'linked') {
    const { link } = gate;
    return (
      <span data-testid="cs-link-bar">
        Linked to <strong>{link.systemName}</strong> by{' '}
        {provenanceWord({ provenance: link.provenance })}
        {link.source ? (
          <>
            {' in '}
            {link.sourceUrl ? (
              <a
                className={surfaces.footerLink}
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
  if (gate.kind === 'needs-connect') {
    return (
      <span data-testid="cs-link-bar">
        Connect Checkstack to see this component&apos;s link
      </span>
    );
  }
  if (gate.kind === 'not-linked') {
    return (
      <span data-testid="cs-link-bar">
        This component is not linked to a Checkstack system
        {gate.suggested ? (
          <>
            {'. Suggested: '}
            <strong>{gate.suggested.systemName}</strong>
            {' (accept it in the Checkstack link review)'}
          </>
        ) : null}
      </span>
    );
  }
  return <span data-testid="cs-link-bar" />;
}

export interface EntityCheckstackTabProps {
  /**
   * The sections to show. Defaults to the four Checkstack cards (health,
   * problems, incidents and maintenance, SLO budget). The Checkstack tab
   * extension passes the cards attached to it, so a deployment can reorder,
   * disable or add sections from `app-config.yaml`.
   */
  children?: ReactNode;
  /** The entity ref to show; defaults to the entity of the entity page. */
  entityRef?: string;
}

/**
 * The Checkstack tab on a catalog entity page.
 *
 * It owns what is shared by every section: the link bar (which Checkstack system
 * this entity is linked to, and how), the environment picker, and the connect /
 * not-linked / unreachable states. It renders its sections only for a connected
 * viewer on a linked entity, so those states appear once, not once per card.
 * Every section reads AS the viewer; a viewer without access sees nothing.
 */
export function EntityCheckstackTab({ children, entityRef }: EntityCheckstackTabProps) {
  return (
    <WithEntityRef entityRef={entityRef}>
      {ref => <TabView entityRef={ref}>{children}</TabView>}
    </WithEntityRef>
  );
}

function TabView({
  entityRef,
  children,
}: {
  entityRef: string;
  children?: ReactNode;
}) {
  const api = useApi(checkstackApiRef);
  const [environment, setEnvironment] = useState('production');
  const { gate, reload, connect, connecting } = useTabGate({ entityRef, environment });
  const openUrl =
    gate.kind === 'linked'
      ? `${api.baseUrl.replace(/\/$/, '')}/systems/${gate.link.systemId}`
      : undefined;

  return (
    <div className={surfaces.tab} data-testid="cs-entity-tab">
      <div className={surfaces.linkBar}>
        <LinkBar gate={gate} />
        <span className={surfaces.linkBarSpacer} />
        <label>
          <span className={surfaces.homeRowMeta}>environment </span>
          <select
            className={surfaces.envSelect}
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
          <a className={surfaces.footerLink} href={openUrl} target="_blank" rel="noreferrer">
            Open in Checkstack
          </a>
        ) : null}
      </div>

      {gate.kind === 'needs-connect' ? (
        <ConnectCheckstack onConnect={connect} connecting={connecting} />
      ) : null}

      {gate.kind === 'loading' ? (
        <div className={surfaces.widgetGrid} data-testid="cs-entity-loading">
          <Skeleton height={120} rounded />
          <Skeleton height={120} rounded />
          <Skeleton height={120} rounded />
        </div>
      ) : null}

      {gate.kind === 'error' ? (
        <Alert
          status="warning"
          title="Checkstack is unreachable"
          description={gate.message}
          customActions={
            <Button size="small" variant="secondary" onPress={reload}>
              Retry
            </Button>
          }
          data-testid="cs-error"
        />
      ) : null}

      {gate.kind === 'not-linked' ? (
        <Text className={surfaces.stateText} data-testid="cs-not-linked">
          Link this entity with the <code>checkstack.dev/system-id</code> or{' '}
          <code>checkstack.dev/import</code> annotation to see its health, problems,
          incidents, maintenance and SLO budget here.
        </Text>
      ) : null}

      {gate.kind === 'linked' ? (
        <CheckstackEnvironmentProvider value={environment}>
          <div className={cards.sections} data-testid="cs-sections">
            {children ?? (
              <>
                <EntityHealthCard entityRef={entityRef} />
                <EntityProblemsCard entityRef={entityRef} />
                <EntityIncidentsCard entityRef={entityRef} />
                <EntitySloCard entityRef={entityRef} />
              </>
            )}
          </div>
        </CheckstackEnvironmentProvider>
      ) : null}
    </div>
  );
}
