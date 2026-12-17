import { RiAlarmWarningLine, RiCheckboxCircleLine } from '@remixicon/react';

import cards from './cards.module.css';
import { useCardEnvironment, WithEntityRef, type EntityCardProps } from './context';
import { SECTION_WIDGET_IDS, problemsDataSchema } from './sectionData';
import { SectionCard } from './SectionCard';
import { useCheckstackSection } from './useCheckstackSection';
import { WidgetPart } from './WidgetPart';

const [PROBLEMS_ID] = SECTION_WIDGET_IDS.problems;

/**
 * The problems card: the open-problem count and each problem as an alert row.
 *
 * Reads the `problems.openSection` widget AS the viewer. Checkstack serves no
 * anomaly widget for an entity, so anomalies are not shown here.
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
      title="Problems"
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
              if (data.open === 0 && data.problems.length === 0) {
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
                      <strong>No open problems</strong>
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
                </div>
              );
            }}
          </WidgetPart>
        ) : null
      }
    </SectionCard>
  );
}
