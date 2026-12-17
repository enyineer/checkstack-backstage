import { RiAlarmWarningLine, RiCheckboxCircleLine } from '@remixicon/react';

import cards from './cards.module.css';
import { useCardEnvironment, WithEntityRef, type EntityCardProps } from './context';
import { formatRelativeTime } from '../renderer/resolve';
import {
  SECTION_WIDGET_IDS,
  anomalySectionDataSchema,
  problemsDataSchema,
  type AnomalySectionData,
} from './sectionData';
import { SectionCard } from './SectionCard';
import { useCheckstackSection, type SectionWidgetState } from './useCheckstackSection';
import { WidgetPart } from './WidgetPart';

const [PROBLEMS_ID, ANOMALY_ID] = SECTION_WIDGET_IDS.problems;

/** The anomalies, when this Checkstack serves them (rc.12 and later) and they parse. */
const anomaliesOf = (widget: SectionWidgetState | undefined): AnomalySectionData | undefined =>
  widget?.kind === 'ready' ? anomalySectionDataSchema.safeParse(widget.envelope.data).data : undefined;

/**
 * The problems and anomalies card: the open-problem count and each problem as
 * an alert row, then the active anomalies on the linked systems.
 *
 * Reads the `problems.openSection` and `anomaly.activeSection` widgets AS the
 * viewer. A Checkstack older than 1.0.0-rc.12 serves no anomaly widget, and the
 * card then shows problems only, exactly as before.
 */
export function EntityProblemsCard(props: EntityCardProps) {
  return (
    <WithEntityRef entityRef={props.entityRef}>
      {entityRef => <ProblemsCardView {...props} entityRef={entityRef} />}
    </WithEntityRef>
  );
}

function ProblemsCardView({
  entityRef,
  environment,
  now = Date.now(),
}: EntityCardProps & { entityRef: string }) {
  const { state, reload, connect, connecting } = useCheckstackSection({
    widgetIds: SECTION_WIDGET_IDS.problems,
    entityRef,
    environment: useCardEnvironment({ environment }),
  });

  return (
    <SectionCard
      section="problems"
      title="Problems and anomalies"
      icon={<RiAlarmWarningLine size={20} />}
      state={state}
      onRetry={reload}
      onConnect={connect}
      connecting={connecting}
    >
      {() =>
        state.kind === 'ready' ? (
          <WidgetPart
            widget={state.widgets[PROBLEMS_ID]}
            schema={problemsDataSchema}
            now={now}
            onRetry={reload}
          >
            {data => {
              const anomalies = anomaliesOf(state.widgets[ANOMALY_ID]);
              if (data.open === 0 && data.problems.length === 0 && !anomalies?.anomalies.length) {
                const widget = state.widgets[PROBLEMS_ID];
                const text =
                  widget?.kind === 'ready'
                    ? (widget.descriptor.layout.empty?.text ??
                      'Nothing is firing on the linked systems.')
                    : 'Nothing is firing on the linked systems.';
                return (
                  <div className={cards.allClear} data-tone="success" data-testid="cs-empty">
                    <RiCheckboxCircleLine size={24} aria-hidden="true" />
                    <span className={cards.allClearText}>
                      <strong>{anomalies ? 'No open problems or anomalies' : 'No open problems'}</strong>
                      <span className={cards.sub}>{text}</span>
                    </span>
                  </div>
                );
              }
              const tone = data.open >= 5 ? 'danger' : 'warning';
              return (
                <div className={cards.body}>
                  <div className={cards.countRow} data-tone={tone}>
                    <span className={cards.count} data-testid="cs-problems-count">
                      {data.open}
                    </span>
                    <span className={cards.muted}>
                      open {data.open === 1 ? 'problem' : 'problems'}
                    </span>
                  </div>
                  <ul className={cards.alertList} data-testid="cs-problems-list">
                    {data.problems.map((problem, index) => (
                      <li
                        key={`${problem.title}-${index}`}
                        className={cards.alertRow}
                        data-tone={problem.tone ?? tone}
                      >
                        <span className={cards.alertTitle}>{problem.title}</span>
                        {problem.subtitle ? (
                          <span className={cards.sub}>{problem.subtitle}</span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  {anomalies && anomalies.anomalies.length > 0 ? (
                    <div className={cards.lane} data-testid="cs-anomalies">
                      <span className={cards.laneLabel}>Active anomalies ({anomalies.active})</span>
                      <ul className={cards.anomalyList}>
                        {anomalies.anomalies.map((anomaly, index) => (
                          <li
                            key={`${anomaly.title}-${index}`}
                            className={cards.anomalyRow}
                            data-tone={anomaly.tone ?? 'warning'}
                          >
                            <span className={cards.dot} aria-hidden="true" />
                            <span>
                              {anomaly.title}
                              {anomaly.system ? (
                                <span className={cards.sub}>{` - ${anomaly.system}`}</span>
                              ) : null}
                            </span>
                            <span className={cards.sub}>
                              {formatRelativeTime({ value: anomaly.at, now }) ?? ''}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              );
            }}
          </WidgetPart>
        ) : null
      }
    </SectionCard>
  );
}
