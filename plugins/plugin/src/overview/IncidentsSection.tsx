import { RiErrorWarningLine } from '@remixicon/react';

import cards from '../entity/cards.module.css';
import { toneOfSeverity } from '../entity/sectionData';
import { useOverviewFilter } from './filter';
import { OverviewSectionCard } from './OverviewSectionCard';
import styles from './overview.module.css';
import { AllClear, formatAge, HeaderPill, RowTitle, type OverviewSectionProps } from './shared';
import { useOverviewSection } from './useOverviewSection';

/**
 * The active incidents (anything not resolved), worst severity first, with the
 * systems each one affects. Reads `incident.activeOverview` AS the viewer;
 * only systems the viewer may read are named.
 */
export function OverviewIncidentsSection(props: OverviewSectionProps) {
  const filter = useOverviewFilter({ filter: props.filter });
  const now = props.now ?? Date.now();
  const { state, reload, connect, connecting } = useOverviewSection({
    section: 'incidents',
    filter,
  });

  return (
    <OverviewSectionCard
      section="incidents"
      title="Active incidents"
      icon={<RiErrorWarningLine size={20} />}
      state={state}
      onRetry={reload}
      onConnect={connect}
      connecting={connecting}
      filter={filter}
      bare={props.bare}
      now={now}
      headerAside={
        state.kind === 'ready' && state.data && state.data.active > 0 ? (
          <HeaderPill tone="danger" testId="cs-incidents-count">
            {state.data.active}
          </HeaderPill>
        ) : null
      }
    >
      {data =>
        data.active === 0 && data.incidents.length === 0 ? (
          <AllClear
            title="No active incidents"
            text="Nothing is open on the systems you can access."
          />
        ) : (
          <ul className={styles.incidentList} data-testid="cs-incidents-list">
            {data.incidents.map((incident, index) => (
              <li
                key={`${incident.title}-${index}`}
                className={styles.incidentRow}
                data-tone={toneOfSeverity({ severity: incident.severity })}
              >
                <span className={styles.incidentHead}>
                  <span className={cards.pill} data-tone={toneOfSeverity({ severity: incident.severity })}>
                    {incident.severity}
                  </span>
                  <RowTitle title={incident.title} href={incident.href} />
                </span>
                <span className={cards.sub}>
                  {incident.status}
                  {formatAge({ value: incident.at, now })
                    ? ` - opened ${formatAge({ value: incident.at, now })}`
                    : ''}
                </span>
                {incident.systems.length > 0 ? (
                  <span className={styles.systemChips}>
                    {incident.systems.map(name => (
                      <span key={name} className={styles.systemChip}>
                        {name}
                      </span>
                    ))}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )
      }
    </OverviewSectionCard>
  );
}
