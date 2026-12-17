import type { OverviewSectionData, OverviewSectionName } from '@checkstack/backstage-plugin-common';
import { OVERVIEW_MIN_CHECKSTACK_VERSION } from '@checkstack/backstage-plugin-common';
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  Skeleton,
  Text,
} from '@backstage/ui';
import type { ReactNode } from 'react';

import cards from '../entity/cards.module.css';
import { resolveCheckstackUrl } from '../entity/urls';
import { useCheckstackBaseUrl } from '../entity/useBaseUrl';
import { WidgetRenderer } from '../renderer/WidgetRenderer';
import { describeFilter, type OverviewFilter } from './filter';
import styles from './overview.module.css';
import type { OverviewSectionState } from './useOverviewSection';

export interface OverviewSectionCardProps<S extends OverviewSectionName> {
  /** The section name, used for the test id and data attribute (`problems`). */
  section: S;
  title: string;
  icon: ReactNode;
  state: OverviewSectionState<S>;
  onRetry: () => void;
  onConnect: () => void;
  connecting?: boolean;
  /** The filter in effect, named in the footer hint. */
  filter?: OverviewFilter;
  /** A tone-coloured pill in the header (a count, a status). */
  headerAside?: ReactNode;
  /** The clock for the generic fallback, for tests and screenshots. */
  now?: number;
  /** No card frame or header (the host supplies its own). */
  bare?: boolean;
  /** Rendered when `state` is ready and the payload has the section's shape. */
  children: (data: OverviewSectionData[S]) => ReactNode;
}

/**
 * The card chrome every overview section shares: the header, the footer (the
 * honest "showing what you can access" hint and the deep link) and the states
 * that are NOT data. Each outcome stays distinct so a failure never reads as an
 * empty section:
 *
 * - `hidden`: the viewer may read nothing, render nothing (the page says so once);
 * - `needs-connect`: a compact Connect Checkstack prompt;
 * - `unsupported`: Checkstack does not serve this section, not an error;
 * - `error`: the call failed, with Retry.
 */
export function OverviewSectionCard<S extends OverviewSectionName>({
  section,
  title,
  icon,
  state,
  onRetry,
  onConnect,
  connecting,
  filter,
  headerAside,
  now = Date.now(),
  bare,
  children,
}: OverviewSectionCardProps<S>) {
  const baseUrl = useCheckstackBaseUrl();
  if (state.kind === 'hidden') return null;

  const envelope = state.kind === 'ready' ? state.envelope : undefined;
  const href =
    envelope && baseUrl ? resolveCheckstackUrl({ baseUrl, url: envelope.openUrl }) : undefined;
  const filterNote = describeFilter({ filter });

  const bodyContent = (
    <>
      {state.kind === 'loading' ? (
        <div className={cards.body} data-testid="cs-loading">
          <Skeleton height={28} rounded />
          <Skeleton height={48} rounded />
        </div>
      ) : null}
      {state.kind === 'needs-connect' ? (
        <div className={cards.stateBlock} data-testid="cs-connect">
          <Text className={cards.muted}>
            Connect your Checkstack account to see the {title.toLowerCase()} you can access.
          </Text>
          <Button
            size="small"
            variant="primary"
            onPress={onConnect}
            isPending={connecting}
            data-testid="cs-connect-button"
          >
            Connect Checkstack
          </Button>
        </div>
      ) : null}
      {state.kind === 'unsupported' ? (
        <div className={cards.stateBlock} data-testid="cs-unsupported">
          <Text className={cards.muted}>
            This section needs Checkstack {OVERVIEW_MIN_CHECKSTACK_VERSION} or later.
          </Text>
          <span className={cards.sub}>
            Your Checkstack does not serve it yet, or an administrator switched it off in
            Checkstack&apos;s Embeds settings.
          </span>
        </div>
      ) : null}
      {state.kind === 'error' ? (
        <Alert
          status="warning"
          title="Checkstack is unreachable"
          description={state.message}
          customActions={
            <Button size="small" variant="secondary" onPress={onRetry}>
              Retry
            </Button>
          }
          data-testid="cs-error"
        />
      ) : null}
      {state.kind === 'ready' && state.data === undefined ? (
        <div className={cards.body} data-testid="cs-generic">
          <WidgetRenderer layout={state.descriptor.layout} data={state.envelope.data} now={now} />
        </div>
      ) : null}
      {state.kind === 'ready' && state.data !== undefined ? children(state.data) : null}
    </>
  );

  const footerContent =
    state.kind === 'ready' ? (
      <div className={cards.footer}>
        <span data-testid="cs-overview-hint">
          Showing what your Checkstack account can access
          {filterNote ? `, narrowed to ${filterNote}` : ''}.
        </span>
        {state.envelope.truncated ? (
          <span data-testid="cs-overview-truncated">
            The list is capped; open Checkstack for the rest.
          </span>
        ) : null}
        {href ? (
          <a
            className={cards.footerLink}
            href={href}
            target="_blank"
            rel="noreferrer"
            data-testid="cs-overview-open"
          >
            Open in Checkstack
          </a>
        ) : null}
      </div>
    ) : null;

  if (bare) {
    return (
      <div
        className={cards.body}
        data-testid={`cs-overview-${section}`}
        data-section={section}
        data-state={state.kind}
      >
        {bodyContent}
        {footerContent}
      </div>
    );
  }

  return (
    <Card
      className={`${cards.card} ${styles.card}`}
      data-testid={`cs-overview-${section}`}
      data-section={section}
      data-state={state.kind}
    >
      <CardHeader>
        <div className={cards.headerRow}>
          <span className={cards.headerIcon} aria-hidden="true">
            {icon}
          </span>
          <div className={cards.headerText}>
            <Text variant="title-x-small" weight="bold">
              {title}
            </Text>
          </div>
          {state.kind === 'ready' ? headerAside : null}
        </div>
      </CardHeader>
      <CardBody>{bodyContent}</CardBody>
      {footerContent ? <CardFooter>{footerContent}</CardFooter> : null}
    </Card>
  );
}
