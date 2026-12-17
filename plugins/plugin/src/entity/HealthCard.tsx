import { RiHeartPulseLine } from '@remixicon/react';

import { formatRelativeTime } from '../renderer/resolve';
import cards from './cards.module.css';
import { useCardEnvironment, WithEntityRef, type EntityCardProps } from './context';
import {
  SECTION_WIDGET_IDS,
  healthChecksDataSchema,
  healthSummaryDataSchema,
  checkHistoryDataSchema,
  toneOfLabel,
  type CheckHistoryData,
  type HealthChecksData,
  type HealthSummaryData,
} from './sectionData';
import { SectionCard } from './SectionCard';
import { useCheckstackSection, type SectionWidgetState } from './useCheckstackSection';
import { WidgetPart } from './WidgetPart';

const [SUMMARY_ID, CHECKS_ID, HISTORY_ID] = SECTION_WIDGET_IDS.health;

/** The passing share of the checks, as the summary the strip sits under. */
function Strip({ checks }: { checks: HealthChecksData['checks'] }) {
  if (checks.length === 0) return null;
  return (
    <div
      className={cards.strip}
      role="img"
      aria-label={`${checks.length} checks: ${checks
        .map(check => `${check.check} ${check.result}`)
        .join(', ')}`}
      data-testid="cs-health-strip"
    >
      {checks.map((check, index) => (
        <span
          key={`${check.check}-${index}`}
          className={cards.stripCell}
          data-tone={toneOfLabel({ label: check.result })}
          title={`${check.check}: ${check.result}`}
        />
      ))}
    </div>
  );
}

/** A check's recent runs as a compact strip, oldest on the left. */
function HistoryStrip({ runs, check }: { runs: CheckHistoryData['checks'][number]['runs']; check: string }) {
  if (runs.length === 0) return null;
  return (
    <span
      className={cards.historyStrip}
      role="img"
      aria-label={`${check}, last ${runs.length} runs: ${runs.map(run => run.result).join(', ')}`}
      data-testid="cs-check-history"
    >
      {runs.map((run, index) => (
        <span
          key={`${run.at}-${index}`}
          className={cards.historyCell}
          data-tone={toneOfLabel({ label: run.result })}
          title={`${run.result} - ${run.at}`}
        />
      ))}
    </span>
  );
}

function CheckRows({
  checks,
  history,
  now,
}: {
  checks: HealthChecksData['checks'];
  history?: CheckHistoryData;
  now: number;
}) {
  return (
    <ul className={cards.checkList} data-testid="cs-health-checks">
      {checks.map((check, index) => {
        const tone = toneOfLabel({ label: check.result });
        return (
          <li
            key={`${check.check}-${index}`}
            className={cards.checkRow}
            data-tone={tone}
          >
            <span className={cards.dot} aria-hidden="true" />
            <span className={cards.checkName}>
              {check.check}
              {history?.checks.find(entry => entry.check === check.check) ? (
                <HistoryStrip
                  check={check.check}
                  runs={history.checks.find(entry => entry.check === check.check)?.runs ?? []}
                />
              ) : null}
            </span>
            <span className={cards.checkMeta}>
              <span className={cards.checkResult}>{check.result}</span>
              {check.at ? (
                <span className={cards.sub}>
                  {formatRelativeTime({ value: check.at, now }) ?? check.at}
                </span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** The check history, when this Checkstack serves it (rc.12 and later) and it parses. */
const historyOf = (widget: SectionWidgetState | undefined): CheckHistoryData | undefined =>
  widget?.kind === 'ready'
    ? checkHistoryDataSchema.safeParse(widget.envelope.data).data
    : undefined;

/**
 * The health card: the linked system's overall status as a header pill, the
 * result of every check as a strip, and each check with its last run.
 *
 * Reads the `healthcheck.healthSection` and `healthcheck.checks` widgets AS the
 * viewer. Checkstack serves no per-check history for an entity, so the strip
 * shows the latest result of each check, not a time series.
 */
export function EntityHealthCard(props: EntityCardProps) {
  return (
    <WithEntityRef entityRef={props.entityRef}>
      {entityRef => <HealthCardView {...props} entityRef={entityRef} />}
    </WithEntityRef>
  );
}

function HealthCardView({
  entityRef,
  environment,
  now = Date.now(),
}: EntityCardProps & { entityRef: string }) {
  const { state, reload, connect, connecting } = useCheckstackSection({
    widgetIds: SECTION_WIDGET_IDS.health,
    entityRef,
    environment: useCardEnvironment({ environment }),
  });

  const summary: HealthSummaryData | undefined =
    state.kind === 'ready' && state.widgets[SUMMARY_ID]?.kind === 'ready'
      ? healthSummaryDataSchema.safeParse(state.widgets[SUMMARY_ID].envelope.data).data
      : undefined;
  const headline = summary?.items[0];

  return (
    <SectionCard
      section="health"
      title="Health"
      icon={<RiHeartPulseLine size={20} />}
      state={state}
      onRetry={reload}
      onConnect={connect}
      connecting={connecting}
      headerAside={
        headline?.badge ? (
          <span
            className={cards.pill}
            data-tone={headline.tone ?? toneOfLabel({ label: headline.badge })}
            data-testid="cs-health-status"
          >
            {headline.badge}
          </span>
        ) : null
      }
    >
      {() => {
        if (state.kind !== 'ready') return null;
        const checksWidget = state.widgets[CHECKS_ID];
        const emptyText =
          checksWidget?.kind === 'ready'
            ? (checksWidget.descriptor.layout.empty?.text ??
              'No health check is configured for this system.')
            : 'No health check is configured for this system.';
        return (
          <div className={cards.body}>
            <WidgetPart
              widget={state.widgets[SUMMARY_ID]}
              schema={healthSummaryDataSchema}
              now={now}
              onRetry={reload}
            >
              {data =>
                data.items[0] ? (
                  <span className={cards.muted} data-testid="cs-health-summary">
                    {data.items[0].title}
                  </span>
                ) : null
              }
            </WidgetPart>
            <WidgetPart
              widget={checksWidget}
              schema={healthChecksDataSchema}
              now={now}
              onRetry={reload}
            >
              {data =>
                data.checks.length === 0 ? (
                  <span className={cards.muted} data-testid="cs-empty">
                    {emptyText}
                  </span>
                ) : (
                  <>
                    <Strip checks={data.checks} />
                    <CheckRows
                      checks={data.checks}
                      history={historyOf(state.widgets[HISTORY_ID])}
                      now={now}
                    />
                  </>
                )
              }
            </WidgetPart>
          </div>
        );
      }}
    </SectionCard>
  );
}
