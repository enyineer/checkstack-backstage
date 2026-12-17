import { RiCheckboxCircleLine, RiCalendarScheduleLine, RiErrorWarningLine } from '@remixicon/react';

import { formatRelativeTime } from '../renderer/resolve';
import cards from './cards.module.css';
import { useCardEnvironment, WithEntityRef, type EntityCardProps } from './context';
import {
  SECTION_WIDGET_IDS,
  incidentsDataSchema,
  maintenanceDataSchema,
  toneOfSeverity,
} from './sectionData';
import { SectionCard } from './SectionCard';
import { useCheckstackSection } from './useCheckstackSection';
import { WidgetPart } from './WidgetPart';

const [INCIDENTS_ID, MAINTENANCE_ID] = SECTION_WIDGET_IDS.incidents;

const isActive = (status: string | undefined): boolean =>
  /progress|active|ongoing/i.test(status ?? '');

/**
 * The incidents and maintenance card: two lanes on one timeline, the open
 * incidents (by severity) and the maintenance windows, active ones first.
 *
 * Reads the `incident.open` and `maintenance.forEntity` widgets AS the viewer.
 */
export function EntityIncidentsCard(props: EntityCardProps) {
  return (
    <WithEntityRef entityRef={props.entityRef}>
      {entityRef => <IncidentsCardView {...props} entityRef={entityRef} />}
    </WithEntityRef>
  );
}

function IncidentsCardView({
  entityRef,
  environment,
  now = Date.now(),
}: EntityCardProps & { entityRef: string }) {
  const { state, reload, connect, connecting } = useCheckstackSection({
    widgetIds: SECTION_WIDGET_IDS.incidents,
    entityRef,
    environment: useCardEnvironment({ environment }),
  });

  return (
    <SectionCard
      section="incidents"
      title="Incidents and maintenance"
      icon={<RiErrorWarningLine size={20} />}
      state={state}
      onRetry={reload}
      onConnect={connect}
      connecting={connecting}
    >
      {() =>
        state.kind === 'ready' ? (
          <div className={cards.body}>
            <WidgetPart
              widget={state.widgets[INCIDENTS_ID]}
              schema={incidentsDataSchema}
              now={now}
              onRetry={reload}
            >
              {data => (
                <div className={cards.lane} data-testid="cs-lane-incidents">
                  <span className={cards.laneLabel}>Incidents</span>
                  {data.incidents.length === 0 ? (
                    <div className={cards.allClear} data-tone="success" data-testid="cs-empty">
                      <RiCheckboxCircleLine size={20} aria-hidden="true" />
                      <span className={cards.allClearText}>
                        <strong>No open incidents</strong>
                      </span>
                    </div>
                  ) : (
                    <ul className={cards.timeline}>
                      {data.incidents.map((incident, index) => (
                        <li
                          key={`${incident.title}-${index}`}
                          className={cards.timelineItem}
                          data-tone={toneOfSeverity({ severity: incident.severity })}
                        >
                          <span className={cards.timelineTitle}>{incident.title}</span>
                          <span className={cards.timelineMeta}>
                            {incident.severity ? (
                              <span
                                className={cards.pill}
                                data-tone={toneOfSeverity({ severity: incident.severity })}
                              >
                                {incident.severity}
                              </span>
                            ) : null}
                            {incident.status ? <span>{incident.status}</span> : null}
                            {incident.at ? (
                              <span>
                                opened {formatRelativeTime({ value: incident.at, now }) ?? incident.at}
                              </span>
                            ) : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </WidgetPart>
            <WidgetPart
              widget={state.widgets[MAINTENANCE_ID]}
              schema={maintenanceDataSchema}
              now={now}
              onRetry={reload}
            >
              {data => {
                const windows = [...data.windows].sort(
                  (a, b) => Number(isActive(b.status)) - Number(isActive(a.status)),
                );
                return (
                  <div className={cards.lane} data-testid="cs-lane-maintenance">
                    <span className={cards.laneLabel}>Maintenance</span>
                    {windows.length === 0 ? (
                      <span className={cards.muted} data-testid="cs-empty">
                        No window is planned or in progress.
                      </span>
                    ) : (
                      <ul className={cards.timeline}>
                        {windows.map((window, index) => (
                          <li
                            key={`${window.title}-${index}`}
                            className={cards.timelineItem}
                            data-tone={isActive(window.status) ? 'info' : 'neutral'}
                          >
                            <span className={cards.timelineTitle}>{window.title}</span>
                            <span className={cards.timelineMeta}>
                              <RiCalendarScheduleLine size={14} aria-hidden="true" />
                              {window.status ? (
                                <span
                                  className={cards.pill}
                                  data-tone={isActive(window.status) ? 'info' : 'neutral'}
                                >
                                  {window.status}
                                </span>
                              ) : null}
                              {window.at ? (
                                <span>
                                  {isActive(window.status) ? 'started' : 'starts'}{' '}
                                  {formatRelativeTime({ value: window.at, now }) ?? window.at}
                                </span>
                              ) : null}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              }}
            </WidgetPart>
          </div>
        ) : null
      }
    </SectionCard>
  );
}
