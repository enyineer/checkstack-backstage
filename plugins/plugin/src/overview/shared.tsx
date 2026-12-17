import { RiCheckboxCircleLine } from '@remixicon/react';
import type { ReactNode } from 'react';

import cards from '../entity/cards.module.css';
import { formatRelativeTime } from '../renderer/resolve';
import { resolveCheckstackUrl } from '../entity/urls';
import { useCheckstackBaseUrl } from '../entity/useBaseUrl';
import type { OverviewFilter } from './filter';
import styles from './overview.module.css';

/** The props every overview section takes. */
export interface OverviewSectionProps {
  /**
   * Narrow the section's systems. Wins over the overview page's filter field by
   * field; it can only narrow what the viewer's Checkstack account may read.
   */
  filter?: OverviewFilter;
  /** The clock, for tests and screenshots. Defaults to `Date.now()`. */
  now?: number;
  /**
   * Render without the card frame and header, for a host that supplies its own
   * (the Backstage home page puts every widget in a titled card already).
   */
  bare?: boolean;
}

/** A title that links to Checkstack when the payload carries a deep link. */
export function RowTitle({ title, href }: { title: string; href?: string }) {
  const baseUrl = useCheckstackBaseUrl();
  if (!href || !baseUrl) return <span className={styles.rowLink}>{title}</span>;
  return (
    <a
      className={styles.rowLink}
      href={resolveCheckstackUrl({ baseUrl, url: href })}
      target="_blank"
      rel="noreferrer"
    >
      {title}
    </a>
  );
}

/** The positive empty state: nothing to report, in a success tone. */
export function AllClear({
  title,
  text,
  icon,
}: {
  title: string;
  text: string;
  icon?: ReactNode;
}) {
  return (
    <div className={cards.allClear} data-tone="success" data-testid="cs-empty">
      {icon ?? <RiCheckboxCircleLine size={24} aria-hidden="true" />}
      <span className={cards.allClearText}>
        <strong>{title}</strong>
        <span className={cards.sub}>{text}</span>
      </span>
    </div>
  );
}

/** A neutral empty state (nothing exists, which is not "all clear"). */
export function NothingHere({ title, text }: { title: string; text: string }) {
  return (
    <div className={cards.stateBlock} data-testid="cs-empty">
      <Strong>{title}</Strong>
      <span className={cards.sub}>{text}</span>
    </div>
  );
}

function Strong({ children }: { children: ReactNode }) {
  return <strong className={cards.muted}>{children}</strong>;
}

/** The pill of a count or status in the card header. */
export function HeaderPill({
  tone,
  children,
  testId,
}: {
  tone: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <span className={cards.pill} data-tone={tone} data-testid={testId}>
      {children}
    </span>
  );
}

/** "12 m ago", or "just now" within a few seconds of the clock. */
export function formatAge({ value, now }: { value: unknown; now: number }): string | undefined {
  const text = formatRelativeTime({ value, now });
  if (text === undefined) return undefined;
  const instant = typeof value === 'string' ? Date.parse(value) : Number.NaN;
  return Number.isFinite(instant) && Math.abs(now - instant) < 10_000 ? 'just now' : text;
}
