import { RiHeartPulseLine } from '@remixicon/react';
import type { SystemStatusKind } from '@checkstack/backstage-plugin-common';

import cards from '../entity/cards.module.css';
import { useOverviewFilter } from './filter';
import { OverviewSectionCard } from './OverviewSectionCard';
import styles from './overview.module.css';
import { HeaderPill, NothingHere, type OverviewSectionProps } from './shared';
import { useOverviewSection } from './useOverviewSection';

const STATUSES: ReadonlyArray<{
  kind: SystemStatusKind;
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
}> = [
  { kind: 'down', label: 'Down', tone: 'danger' },
  { kind: 'degraded', label: 'Degraded', tone: 'warning' },
  { kind: 'nodata', label: 'No data', tone: 'warning' },
  { kind: 'maintenance', label: 'Maintenance', tone: 'info' },
  { kind: 'paused', label: 'Paused', tone: 'neutral' },
  { kind: 'up', label: 'Up', tone: 'success' },
];

/**
 * The fleet health summary: how many of the systems you can read are in each
 * status, as one segmented bar and a legend. Reads `healthcheck.fleetHealth`
 * AS the viewer; the counts cover only systems the viewer's account may read.
 */
export function OverviewFleetHealthSection(props: OverviewSectionProps) {
  const filter = useOverviewFilter({ filter: props.filter });
  const { state, reload, connect, connecting } = useOverviewSection({
    section: 'fleetHealth',
    filter,
  });

  return (
    <OverviewSectionCard
      section="fleetHealth"
      title="Fleet health"
      icon={<RiHeartPulseLine size={20} />}
      state={state}
      onRetry={reload}
      onConnect={connect}
      connecting={connecting}
      filter={filter}
      bare={props.bare}
      now={props.now}
      headerAside={
        state.kind === 'ready' && state.data && state.data.counts.down > 0 ? (
          <HeaderPill tone="danger" testId="cs-fleet-down">
            {state.data.counts.down} down
          </HeaderPill>
        ) : null
      }
    >
      {data => {
        if (data.total === 0) {
          return (
            <NothingHere
              title="No systems"
              text="No system matches, or none is set up for you in Checkstack yet."
            />
          );
        }
        const shown = STATUSES.filter(status => data.counts[status.kind] > 0);
        return (
          <div className={cards.body}>
            <div className={styles.fleetTotal}>
              <span className={cards.count} data-testid="cs-fleet-total">
                {data.total}
              </span>
              <span className={cards.muted}>{data.total === 1 ? 'system' : 'systems'}</span>
            </div>
            <div
              className={styles.fleetBar}
              role="img"
              aria-label={shown
                .map(status => `${data.counts[status.kind]} ${status.label.toLowerCase()}`)
                .join(', ')}
              data-testid="cs-fleet-bar"
            >
              {shown.map(status => (
                <span
                  key={status.kind}
                  className={styles.fleetSegment}
                  data-tone={status.tone}
                  data-status={status.kind}
                  style={{ flexGrow: data.counts[status.kind] }}
                  title={`${status.label}: ${data.counts[status.kind]}`}
                />
              ))}
            </div>
            <ul className={styles.legend} data-testid="cs-fleet-legend">
              {STATUSES.map(status => (
                <li
                  key={status.kind}
                  className={styles.legendItem}
                  data-tone={status.tone}
                  data-status={status.kind}
                >
                  <span className={cards.dot} aria-hidden="true" />
                  <span>{status.label}</span>
                  <span className={styles.legendCount}>{data.counts[status.kind]}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      }}
    </OverviewSectionCard>
  );
}
