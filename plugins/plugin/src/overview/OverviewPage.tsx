import { OVERVIEW_MIN_CHECKSTACK_VERSION } from '@checkstack/backstage-plugin-common';
import { Alert, Button, Card, CardBody, Container, Skeleton, Text } from '@backstage/ui';
import { Fragment, type ReactNode } from 'react';

import cards from '../entity/cards.module.css';
import { ConnectCheckstack } from '../surfaces/ConnectCheckstack';
import { isBuiltInOverviewSection } from './builtIn';
import { OverviewFilterProvider, type OverviewFilter } from './filter';
import styles from './overview.module.css';
import { useOverviewAccess } from './useOverviewAccess';

/** One section attached to the overview page. */
export interface OverviewPageSection {
  /** A stable key (the attached extension's id). */
  key: string;
  element: ReactNode;
  /** Lower comes first. Sections without an order keep their attach order, last. */
  order?: number;
  /** `full` spans the whole row of the grid. */
  width?: 'half' | 'full';
}

export interface OverviewPageProps {
  /** The sections to compose, in any order; the page sorts them by `order`. */
  sections: readonly OverviewPageSection[];
  /**
   * Narrow every section to a Checkstack group and/or to the systems the
   * viewer's teams own or follow. A section's own filter wins field by field.
   */
  filter?: OverviewFilter;
  /** Replaces the intro line under the header. */
  intro?: ReactNode;
}

/**
 * The Checkstack overview page: the whole instance the viewer may see, as the
 * sections attached to it.
 *
 * It owns what is the same for every section so they do not each repeat it:
 * one Connect Checkstack prompt, one "needs Checkstack rc.12" note, one "your
 * account can access nothing" note and one Retry for an unreachable Checkstack.
 * Everything else is a section, and a section is any extension attached to the
 * page's `sections` input (see `OverviewSectionBlueprint`).
 */
export function OverviewPage({ sections, filter, intro }: OverviewPageProps) {
  const { state, reload, connect, connecting } = useOverviewAccess({ filter });

  const ordered = sections
    .map((section, index) => ({ section, index }))
    .sort(
      (a, b) =>
        (a.section.order ?? Number.MAX_SAFE_INTEGER) -
          (b.section.order ?? Number.MAX_SAFE_INTEGER) || a.index - b.index,
    )
    .map(({ section }) => section);
  const custom = ordered.filter(section => !isBuiltInOverviewSection({ key: section.key }));

  const renderSections = (list: readonly OverviewPageSection[]) =>
    list.length === 0 ? null : (
      <div className={styles.sections} data-testid="cs-overview-sections">
        {list.map(section => (
          <div
            key={section.key}
            className={section.width === 'full' ? styles.wide : undefined}
            data-extension={section.key}
          >
            <Fragment>{section.element}</Fragment>
          </div>
        ))}
      </div>
    );

  let body: ReactNode;
  switch (state.kind) {
    case 'loading': {
      body = (
        <div className={cards.body} data-testid="cs-loading">
          <Skeleton height={96} rounded />
          <Skeleton height={192} rounded />
        </div>
      );
      break;
    }
    case 'needs-connect': {
      body = <ConnectCheckstack onConnect={connect} connecting={connecting} />;
      break;
    }
    case 'error': {
      body = (
        <Alert
          status="warning"
          title="Checkstack is unreachable"
          description={state.message}
          customActions={
            <Button size="small" variant="secondary" onPress={reload}>
              Retry
            </Button>
          }
          data-testid="cs-error"
        />
      );
      break;
    }
    case 'unsupported': {
      body = (
        <>
          <Card data-testid="cs-overview-unsupported">
            <CardBody>
              <div className={cards.stateBlock}>
                <Text weight="bold">
                  The overview needs Checkstack {OVERVIEW_MIN_CHECKSTACK_VERSION} or later
                </Text>
                <span className={cards.sub}>
                  Your Checkstack does not serve the instance overview yet, or an administrator
                  switched it off in Checkstack&apos;s Embeds settings.
                </span>
              </div>
            </CardBody>
          </Card>
          {renderSections(custom)}
        </>
      );
      break;
    }
    case 'no-access': {
      body = (
        <>
          <Card data-testid="cs-overview-no-access">
            <CardBody>
              <div className={cards.stateBlock}>
                <Text weight="bold">Your Checkstack account cannot access any system</Text>
                <span className={cards.sub}>
                  The overview shows only what your account may read. Ask a Checkstack
                  administrator to add you to a team that owns systems.
                </span>
              </div>
            </CardBody>
          </Card>
          {renderSections(custom)}
        </>
      );
      break;
    }
    case 'ready': {
      body = renderSections(ordered);
      break;
    }
    default: {
      body = null;
    }
  }

  return (
    <OverviewFilterProvider value={filter}>
      <Container>
        <div className={styles.page} data-testid="cs-overview" data-state={state.kind}>
          <span className={styles.pageIntro}>
            {intro ??
              'Health, problems and incidents across every Checkstack system your account can access.'}
          </span>
          {body}
        </div>
      </Container>
    </OverviewFilterProvider>
  );
}
