import { RiServerLine } from '@remixicon/react';
import { Button, SearchField } from '@backstage/ui';
import type { SystemsOverviewData } from '@checkstack/backstage-plugin-common';
import { useEffect, useMemo, useState } from 'react';

import cards from '../entity/cards.module.css';
import { useOverviewFilter } from './filter';
import { OverviewSectionCard } from './OverviewSectionCard';
import styles from './overview.module.css';
import { NothingHere, RowTitle, type OverviewSectionProps } from './shared';
import { useOverviewSection } from './useOverviewSection';

/** Rows per page of the systems table. */
export const SYSTEMS_PAGE_SIZE = 10;

export interface OverviewSystemsSectionProps extends OverviewSectionProps {
  /** Rows per page. Defaults to {@link SYSTEMS_PAGE_SIZE}. */
  pageSize?: number;
}

type SystemRow = SystemsOverviewData['systems'][number];

/** The status chips offered, worst first. */
const STATUS_FILTERS: ReadonlyArray<{ kind: SystemRow['status']; label: string }> = [
  { kind: 'down', label: 'Down' },
  { kind: 'degraded', label: 'Degraded' },
  { kind: 'nodata', label: 'No data' },
  { kind: 'maintenance', label: 'Maintenance' },
  { kind: 'paused', label: 'Paused' },
  { kind: 'up', label: 'Up' },
];

function SystemsTable({
  data,
  pageSize,
}: {
  data: SystemsOverviewData;
  pageSize: number;
}) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<SystemRow['status'] | undefined>();
  const [page, setPage] = useState(0);

  const present = useMemo(
    () => STATUS_FILTERS.filter(entry => data.systems.some(row => row.status === entry.kind)),
    [data.systems],
  );
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return data.systems.filter(
      row =>
        (!status || row.status === status) &&
        (!needle || row.name.toLowerCase().includes(needle)),
    );
  }, [data.systems, query, status]);

  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  // A narrower filter can leave the current page past the end.
  useEffect(() => setPage(current => Math.min(current, pages - 1)), [pages]);
  const visible = matches.slice(page * pageSize, page * pageSize + pageSize);

  return (
    <div className={cards.body}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarSearch}>
          <SearchField
            aria-label="Filter systems by name"
            placeholder="Filter systems"
            size="small"
            value={query}
            onChange={value => {
              setQuery(value);
              setPage(0);
            }}
          />
        </div>
        <div className={styles.filterChips} data-testid="cs-systems-status-filter">
          {present.map(entry => {
            const tone = data.systems.find(row => row.status === entry.kind)?.tone;
            return (
              <button
                key={entry.kind}
                type="button"
                className={styles.chip}
                data-tone={tone}
                aria-pressed={status === entry.kind}
                onClick={() => {
                  setStatus(current => (current === entry.kind ? undefined : entry.kind));
                  setPage(0);
                }}
              >
                {entry.label}
              </button>
            );
          })}
        </div>
      </div>
      {matches.length === 0 ? (
        <NothingHere title="No match" text="No system matches this filter." />
      ) : (
        <table className={styles.systemTable} data-testid="cs-systems-table">
          <thead>
            <tr>
              <th scope="col">System</th>
              <th scope="col">Status</th>
              <th scope="col">Checks</th>
            </tr>
          </thead>
          <tbody>
            {visible.map(row => (
              <tr key={row.id} data-tone={row.tone} data-status={row.status}>
                <td>
                  <span className={styles.systemName}>
                    <span className={cards.dot} aria-hidden="true" />
                    <RowTitle title={row.name} href={row.href} />
                  </span>
                </td>
                <td>
                  <span className={cards.checkResult}>{row.statusLabel}</span>
                </td>
                <td className={cards.sub}>
                  {row.checksTotal === 0
                    ? 'none'
                    : `${row.checksPassing} of ${row.checksTotal} passing`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className={styles.pager} data-testid="cs-systems-pager">
        <span>
          {matches.length === 0
            ? `0 of ${data.total}`
            : `${page * pageSize + 1} to ${page * pageSize + visible.length} of ${matches.length}`}
          {data.total > data.systems.length
            ? ` (the ${data.systems.length} most urgent of ${data.total})`
            : ''}
        </span>
        <span className={styles.pagerButtons}>
          <Button
            size="small"
            variant="secondary"
            isDisabled={page === 0}
            onPress={() => setPage(current => current - 1)}
            aria-label="Previous page"
          >
            Previous
          </Button>
          <Button
            size="small"
            variant="secondary"
            isDisabled={page >= pages - 1}
            onPress={() => setPage(current => current + 1)}
            aria-label="Next page"
          >
            Next
          </Button>
        </span>
      </div>
    </div>
  );
}

/**
 * The systems list with status: every system the viewer may read, worst first,
 * filterable by name and status and paginated. Reads
 * `healthcheck.systemsOverview` AS the viewer; Checkstack serves at most the
 * 200 most urgent systems and the section says so when the list is capped.
 */
export function OverviewSystemsSection({
  pageSize = SYSTEMS_PAGE_SIZE,
  ...props
}: OverviewSystemsSectionProps) {
  const filter = useOverviewFilter({ filter: props.filter });
  const { state, reload, connect, connecting } = useOverviewSection({
    section: 'systems',
    filter,
  });

  return (
    <OverviewSectionCard
      section="systems"
      title="Systems"
      icon={<RiServerLine size={20} />}
      state={state}
      onRetry={reload}
      onConnect={connect}
      connecting={connecting}
      filter={filter}
      bare={props.bare}
      now={props.now}
    >
      {data =>
        data.systems.length === 0 ? (
          <NothingHere
            title="No systems"
            text="No system matches, or none is set up for you in Checkstack yet."
          />
        ) : (
          <SystemsTable data={data} pageSize={pageSize} />
        )
      }
    </OverviewSectionCard>
  );
}
