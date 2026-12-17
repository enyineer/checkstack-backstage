import { RiAlarmWarningLine } from '@remixicon/react';

import cards from '../entity/cards.module.css';
import { useOverviewFilter } from './filter';
import styles from './overview.module.css';
import { OverviewSectionCard } from './OverviewSectionCard';
import { AllClear, formatAge, HeaderPill, RowTitle, type OverviewSectionProps } from './shared';
import { useOverviewSection } from './useOverviewSection';

/**
 * The open problems across every system the viewer may read, as alert rows with
 * their severity. Reads `problems.openOverview` AS the viewer. Problems that
 * belong to no system (a satellite, say) are not part of this section.
 */
export function OverviewProblemsSection(props: OverviewSectionProps) {
  const filter = useOverviewFilter({ filter: props.filter });
  const now = props.now ?? Date.now();
  const { state, reload, connect, connecting } = useOverviewSection({
    section: 'problems',
    filter,
  });

  return (
    <OverviewSectionCard
      section="problems"
      title="Open problems"
      icon={<RiAlarmWarningLine size={20} />}
      state={state}
      onRetry={reload}
      onConnect={connect}
      connecting={connecting}
      filter={filter}
      bare={props.bare}
      now={now}
      headerAside={
        state.kind === 'ready' && state.data && state.data.open > 0 ? (
          <HeaderPill tone={state.data.open >= 5 ? 'danger' : 'warning'} testId="cs-problems-count">
            {state.data.open}
          </HeaderPill>
        ) : null
      }
    >
      {data =>
        data.open === 0 && data.problems.length === 0 ? (
          <AllClear
            title="No open problems"
            text="Nothing is firing on the systems you can access."
          />
        ) : (
          <div className={cards.body}>
            {data.open > data.problems.length ? (
              <span className={cards.muted}>
                {data.open} open, the {data.problems.length} most recent shown
              </span>
            ) : null}
            <ul className={cards.alertList} data-testid="cs-problems-list">
              {data.problems.map((problem, index) => (
                <li
                  key={`${problem.title}-${index}`}
                  className={cards.alertRow}
                  data-tone={problem.tone}
                >
                  <RowTitle title={problem.title} href={problem.href} />
                  <span className={cards.sub}>
                    {[
                      problem.badge,
                      problem.subtitle,
                      formatAge({ value: problem.at, now }),
                    ]
                      .filter(Boolean)
                      .join(' - ')}
                  </span>
                  <span className={styles.systemChips} data-testid="cs-problem-systems">
                    {problem.systems.length > 0 ? (
                      problem.systems.map(name => (
                        <span key={name} className={styles.systemChip}>
                          {name}
                        </span>
                      ))
                    ) : (
                      <span className={styles.systemChip}>Instance-level</span>
                    )}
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
