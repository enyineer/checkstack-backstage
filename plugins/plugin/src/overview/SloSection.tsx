import { RiDonutChartLine } from '@remixicon/react';

import cards from '../entity/cards.module.css';
import { useOverviewFilter } from './filter';
import { OverviewSectionCard } from './OverviewSectionCard';
import styles from './overview.module.css';
import { HeaderPill, NothingHere, RowTitle, type OverviewSectionProps } from './shared';
import { useOverviewSection } from './useOverviewSection';

/**
 * The service level objectives with their error budget, tightest first. Reads
 * `slo.budgetOverview` AS the viewer; only objectives of systems the viewer
 * may read are served.
 */
export function OverviewSloSection(props: OverviewSectionProps) {
  const filter = useOverviewFilter({ filter: props.filter });
  const { state, reload, connect, connecting } = useOverviewSection({
    section: 'slo',
    filter,
  });

  return (
    <OverviewSectionCard
      section="slo"
      title="SLO error budgets"
      icon={<RiDonutChartLine size={20} />}
      state={state}
      onRetry={reload}
      onConnect={connect}
      connecting={connecting}
      filter={filter}
      bare={props.bare}
      now={props.now}
      headerAside={
        state.kind === 'ready' && state.data && state.data.breaching > 0 ? (
          <HeaderPill tone="danger" testId="cs-slo-breaching">
            {state.data.breaching} breaching
          </HeaderPill>
        ) : null
      }
    >
      {data =>
        data.objectives.length === 0 ? (
          <NothingHere
            title="No objectives"
            text="No SLO is defined on the systems you can access."
          />
        ) : (
          <div className={cards.body}>
            <span className={cards.muted} data-testid="cs-slo-summary">
              {data.breaching} of {data.total} {data.total === 1 ? 'objective' : 'objectives'}{' '}
              breaching
            </span>
            <ul className={styles.signalList} data-testid="cs-slo-list">
              {data.objectives.map((objective, index) => (
                <li
                  key={`${objective.title}-${index}`}
                  className={styles.sloRow}
                  data-tone={objective.tone}
                >
                  <span className={styles.sloHead}>
                    <RowTitle title={objective.title} href={objective.href} />
                    <span className={cards.checkResult}>
                      {Math.round(objective.remainingPercent)}%
                    </span>
                  </span>
                  <div
                    className={cards.meter}
                    role="meter"
                    aria-label={`Error budget remaining for ${objective.title}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(objective.remainingPercent)}
                  >
                    <div
                      className={cards.meterFill}
                      style={{ width: `${Math.max(0, Math.min(100, objective.remainingPercent))}%` }}
                    />
                  </div>
                  <span className={cards.sub}>
                    {[objective.system, objective.badge].filter(Boolean).join(' - ')}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )
      }
    </OverviewSectionCard>
  );
}
