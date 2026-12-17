import type { WidgetDescriptor } from '@checkstack/backstage-plugin-common';
import { Alert, Card, CardBody, CardHeader, Skeleton, Text } from '@backstage/ui';
import type { ReactNode } from 'react';

import { WidgetRenderer } from '../renderer/WidgetRenderer';
import { formatRelativeTime } from '../renderer/resolve';
import type { WidgetViewState } from '../renderer/state';
import { resolveCheckstackUrl } from '../entity/urls';
import { useCheckstackBaseUrl } from '../entity/useBaseUrl';
import styles from './surfaces.module.css';

/**
 * The state panel every widget surface renders. A `denied` state renders
 * NOTHING: a viewer without access must not be able to tell a forbidden system
 * from an empty one.
 */

export interface WidgetBodyProps {
  descriptor: WidgetDescriptor;
  state: WidgetViewState;
  now?: number;
  onRetry?: () => void;
}

const LoadingState = ({ rows = 3 }: { rows?: number }) => (
  <div className={styles.skeletonRow} data-testid="cs-loading">
    {Array.from({ length: rows }, (_, index) => (
      <Skeleton key={index} height={48} rounded />
    ))}
  </div>
);

const EmptyState = ({ text }: { text: string }) => (
  <Text className={styles.stateText} data-testid="cs-empty">
    {text}
  </Text>
);

/** The body of a widget: the state panel, without a card wrapper. */
export function WidgetBody({
  descriptor,
  state,
  now,
  onRetry,
}: WidgetBodyProps): ReactNode {
  switch (state.kind) {
    case 'denied':
      return null;
    case 'loading':
      return <LoadingState />;
    case 'empty':
      return <EmptyState text={state.text} />;
    case 'error':
      return (
        <Alert
          status="warning"
          title={state.template?.title ?? 'Checkstack is unreachable'}
          description={
            state.staleFreshAt
              ? `${state.message} Showing the last data ${formatRelativeTime({
                  value: state.staleFreshAt,
                  now: now ?? Date.now(),
                }) ?? state.staleFreshAt}.`
              : state.message
          }
          customActions={
            onRetry ? (
              <button type="button" onClick={onRetry}>
                Retry
              </button>
            ) : undefined
          }
        />
      );
    case 'ready':
      return (
        <>
          <WidgetRenderer layout={descriptor.layout} data={state.envelope.data} now={now} />
          <WidgetFooter
            openUrl={state.envelope.openUrl}
            hiddenCount={state.envelope.hiddenCount}
            truncated={state.envelope.truncated}
          />
        </>
      );
    default:
      return null;
  }
}

/** A widget with its own card wrapper, for the entity surfaces. */
export function WidgetCard({ descriptor, state, now, onRetry }: WidgetBodyProps) {
  if (state.kind === 'denied') return null;
  return (
    <Card className={styles.card} data-testid={`cs-widget-card-${descriptor.id}`}>
      <CardHeader>
        <Text variant="title-small" weight="bold">
          {descriptor.title}
        </Text>
      </CardHeader>
      <CardBody>
        <WidgetBody descriptor={descriptor} state={state} now={now} onRetry={onRetry} />
      </CardBody>
    </Card>
  );
}

/** The "Open in Checkstack" deep link and the hidden-count note. */
export function WidgetFooter({
  openUrl,
  hiddenCount,
  truncated,
}: {
  openUrl: string;
  hiddenCount?: number;
  truncated?: boolean;
}) {
  // A widget's `openUrl` may be a path on Checkstack; it must open Checkstack,
  // never a page of this Backstage.
  const baseUrl = useCheckstackBaseUrl();
  const href = baseUrl ? resolveCheckstackUrl({ baseUrl, url: openUrl }) : openUrl;
  return (
    <div className={styles.widgetFooter}>
      <a href={href} target="_blank" rel="noreferrer" className={styles.footerLink}>
        Open in Checkstack
      </a>
      {hiddenCount && hiddenCount > 0 ? (
        <span className={styles.footerNote}>{hiddenCount} hidden (no access)</span>
      ) : null}
      {truncated ? <span className={styles.footerNote}>Showing the first rows</span> : null}
    </div>
  );
}
