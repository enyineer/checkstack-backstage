import type { EntityLink } from '@checkstack/backstage-plugin-common';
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

import styles from './cards.module.css';
import type { SectionState } from './useCheckstackSection';
import { resolveCheckstackUrl } from './urls';
import { useCheckstackBaseUrl } from './useBaseUrl';

export interface SectionCardProps {
  /** The section id, used for the test id and data attribute (`health`). */
  section: string;
  title: string;
  icon: ReactNode;
  state: SectionState;
  onRetry: () => void;
  onConnect: () => void;
  connecting?: boolean;
  /** A tone-coloured pill in the header (a status, a count). */
  headerAside?: ReactNode;
  /** The deep link; defaults to the linked system's page. */
  openUrl?: string;
  /** Rendered when `state` is ready. */
  children: (link: EntityLink) => ReactNode;
}

/**
 * The card chrome every Checkstack section shares: the header with the linked
 * system, the footer deep link, and the states that are NOT data. Each
 * outcome stays distinct so a failure never reads as an empty section:
 *
 * - `hidden`: the viewer may not read it, render nothing;
 * - `needs-connect`: a compact Connect Checkstack prompt (several cards can be
 *   placed on one page, so it is not a full-size card each);
 * - `not-linked`: the entity has no applied link;
 * - `error`: the call failed, with Retry.
 */
export function SectionCard({
  section,
  title,
  icon,
  state,
  onRetry,
  onConnect,
  connecting,
  headerAside,
  openUrl,
  children,
}: SectionCardProps) {
  const baseUrl = useCheckstackBaseUrl();

  if (state.kind === 'hidden') return null;
  const link = state.kind === 'ready' ? state.link : undefined;
  let href: string | undefined;
  if (baseUrl && openUrl) {
    href = resolveCheckstackUrl({ baseUrl, url: openUrl });
  } else if (baseUrl && link) {
    href = `${baseUrl.replace(/\/+$/, '')}/systems/${link.systemId}`;
  }

  return (
    <Card
      className={styles.card}
      data-testid={`cs-card-${section}`}
      data-section={section}
      data-state={state.kind}
    >
      <CardHeader>
        <div className={styles.headerRow}>
          <span className={styles.headerIcon} aria-hidden="true">
            {icon}
          </span>
          <div className={styles.headerText}>
            <Text variant="title-x-small" weight="bold">
              {title}
            </Text>
            {link ? (
              <span className={styles.headerSubtitle} data-testid="cs-card-system">
                {link.systemName}
              </span>
            ) : null}
          </div>
          {state.kind === 'ready' ? headerAside : null}
        </div>
      </CardHeader>
      <CardBody>
        {state.kind === 'loading' ? (
          <div className={styles.body} data-testid="cs-loading">
            <Skeleton height={28} rounded />
            <Skeleton height={48} rounded />
          </div>
        ) : null}
        {state.kind === 'needs-connect' ? (
          <div className={styles.stateBlock} data-testid="cs-connect">
            <Text className={styles.muted}>
              Connect your Checkstack account to see this entity&apos;s{' '}
              {title.toLowerCase()}. One pop-up, one click if you are already signed
              in to Checkstack.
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
        {state.kind === 'not-linked' ? (
          <div className={styles.stateBlock} data-testid="cs-not-linked">
            <Text className={styles.muted}>
              This entity is not linked to a Checkstack system.
            </Text>
            {state.suggested ? (
              <span className={styles.sub}>
                Checkstack suggests <strong>{state.suggested.systemName}</strong>. A
                suggestion is applied in the Checkstack link review.
              </span>
            ) : (
              <span className={styles.sub}>
                Add the <code>checkstack.dev/system-id</code> annotation to link it.
              </span>
            )}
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
        {state.kind === 'ready' ? children(state.link) : null}
      </CardBody>
      {state.kind === 'ready' && href ? (
        <CardFooter>
          <div className={styles.footer}>
            <a
              className={styles.footerLink}
              href={href}
              target="_blank"
              rel="noreferrer"
              data-testid="cs-card-open"
            >
              Open in Checkstack
            </a>
          </div>
        </CardFooter>
      ) : null}
    </Card>
  );
}
