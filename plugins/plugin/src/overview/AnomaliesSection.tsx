import { RiPulseLine } from '@remixicon/react';

import cards from '../entity/cards.module.css';
import { useOverviewFilter } from './filter';
import { OverviewSectionCard } from './OverviewSectionCard';
import styles from './overview.module.css';
import { AllClear, formatAge, HeaderPill, RowTitle, type OverviewSectionProps } from './shared';
import { useOverviewSection } from './useOverviewSection';

/**
 * The active anomalies (spikes and drifts the anomaly engine confirmed and
 * nobody suppressed) on the systems the viewer may read. Reads
 * `anomaly.activeOverview` AS the viewer.
 */
export function OverviewAnomaliesSection(props: OverviewSectionProps) {
  const filter = useOverviewFilter({ filter: props.filter });
  const now = props.now ?? Date.now();
  const { state, reload, connect, connecting } = useOverviewSection({
    section: 'anomalies',
    filter,
  });

  return (
    <OverviewSectionCard
      section="anomalies"
      title="Active anomalies"
      icon={<RiPulseLine size={20} />}
      state={state}
      onRetry={reload}
      onConnect={connect}
      connecting={connecting}
      filter={filter}
      bare={props.bare}
      now={now}
      headerAside={
        state.kind === 'ready' && state.data && state.data.active > 0 ? (
          <HeaderPill tone="warning" testId="cs-anomalies-count">
            {state.data.active}
          </HeaderPill>
        ) : null
      }
    >
      {data =>
        data.active === 0 && data.anomalies.length === 0 ? (
          <AllClear
            title="No active anomalies"
            text="No metric is behaving unusually on the systems you can access."
          />
        ) : (
          <ul className={styles.signalList} data-testid="cs-anomalies-list">
            {data.anomalies.map((anomaly, index) => (
              <li
                key={`${anomaly.title}-${index}`}
                className={styles.signalRow}
                data-tone={anomaly.tone}
              >
                <span className={cards.dot} aria-hidden="true" />
                <span className={styles.signalMain}>
                  <RowTitle title={anomaly.title} href={anomaly.href} />
                  <span className={cards.sub}>
                    {[anomaly.system, anomaly.badge].filter(Boolean).join(' - ')}
                  </span>
                </span>
                <span className={cards.sub}>
                  {formatAge({ value: anomaly.at, now }) ?? ''}
                </span>
              </li>
            ))}
          </ul>
        )
      }
    </OverviewSectionCard>
  );
}
