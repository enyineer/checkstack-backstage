import { RiToolsLine } from '@remixicon/react';
import type { MaintenanceOverviewData } from '@checkstack/backstage-plugin-common';

import cards from '../entity/cards.module.css';
import { formatAbsoluteTime } from '../renderer/resolve';
import { useOverviewFilter } from './filter';
import { OverviewSectionCard } from './OverviewSectionCard';
import styles from './overview.module.css';
import { AllClear, HeaderPill, RowTitle, type OverviewSectionProps } from './shared';
import { useOverviewSection } from './useOverviewSection';

type Window = MaintenanceOverviewData['windows'][number];

function Lane({
  label,
  tone,
  windows,
  now,
  testId,
}: {
  label: string;
  tone: 'info' | 'neutral';
  windows: Window[];
  now: number;
  testId: string;
}) {
  if (windows.length === 0) return null;
  return (
    <div className={cards.lane} data-testid={testId}>
      <span className={cards.laneLabel}>{label}</span>
      <ol className={cards.timeline} data-tone={tone}>
        {windows.map((window, index) => (
          <li
            key={`${window.title}-${index}`}
            className={cards.timelineItem}
            data-tone={tone}
          >
            <RowTitle title={window.title} href={window.href} />
            <span className={cards.timelineMeta}>
              <span>
                {formatAbsoluteTime({ value: window.startAt, now }) ?? window.startAt}
                {window.endAt
                  ? ` to ${formatAbsoluteTime({ value: window.endAt, now }) ?? window.endAt}`
                  : ''}
              </span>
              {window.systems.map(name => (
                <span key={name} className={styles.systemChip}>
                  {name}
                </span>
              ))}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * Maintenance across the systems the viewer may read: the windows in progress
 * and the upcoming ones, as two lanes. Reads `maintenance.overview` AS the
 * viewer.
 */
export function OverviewMaintenanceSection(props: OverviewSectionProps) {
  const filter = useOverviewFilter({ filter: props.filter });
  const now = props.now ?? Date.now();
  const { state, reload, connect, connecting } = useOverviewSection({
    section: 'maintenance',
    filter,
  });

  return (
    <OverviewSectionCard
      section="maintenance"
      title="Maintenance"
      icon={<RiToolsLine size={20} />}
      state={state}
      onRetry={reload}
      onConnect={connect}
      connecting={connecting}
      filter={filter}
      bare={props.bare}
      now={now}
      headerAside={
        state.kind === 'ready' && state.data && state.data.active > 0 ? (
          <HeaderPill tone="info" testId="cs-maintenance-active">
            {state.data.active} in progress
          </HeaderPill>
        ) : null
      }
    >
      {data =>
        data.windows.length === 0 ? (
          <AllClear
            title="No maintenance planned"
            text="No window is running or scheduled on the systems you can access."
          />
        ) : (
          <div className={cards.body}>
            <Lane
              label="In progress"
              tone="info"
              windows={data.windows.filter(window => window.status === 'In progress')}
              now={now}
              testId="cs-maintenance-active-lane"
            />
            <Lane
              label="Scheduled"
              tone="neutral"
              windows={data.windows.filter(window => window.status === 'Scheduled')}
              now={now}
              testId="cs-maintenance-upcoming-lane"
            />
          </div>
        )
      }
    </OverviewSectionCard>
  );
}
