import { RiTargetLine } from '@remixicon/react';

import cards from './cards.module.css';
import { useCardEnvironment, WithEntityRef, type EntityCardProps } from './context';
import {
  SECTION_WIDGET_IDS,
  sloBurnDataSchema,
  sloDataSchema,
  toneOfBudget,
} from './sectionData';
import { SectionCard } from './SectionCard';
import { useCheckstackSection, type SectionWidgetState } from './useCheckstackSection';
import { WidgetPart } from './WidgetPart';

const [SLO_ID, BURN_ID] = SECTION_WIDGET_IDS.slo;

/**
 * The SLO card: the error budget remaining as a meter, with Checkstack's own
 * verdict ("Within budget", "Breaching").
 *
 * Reads the `slo.budget` widget AS the viewer, and, from Checkstack 1.0.0-rc.12,
 * `slo.burn`: each objective's budget burn rate and trend. An older Checkstack
 * serves the remaining percentage only, and the card shows just that.
 */
export function EntitySloCard(props: EntityCardProps) {
  return (
    <WithEntityRef entityRef={props.entityRef}>
      {entityRef => <SloCardView {...props} entityRef={entityRef} />}
    </WithEntityRef>
  );
}

/** Each objective's burn, when this Checkstack serves `slo.burn` and it parses. */
function Burn({ widget }: { widget: SectionWidgetState | undefined }) {
  const data = widget?.kind === 'ready' ? sloBurnDataSchema.safeParse(widget.envelope.data).data : undefined;
  if (!data || data.objectives.length === 0) return null;
  return (
    <ul className={cards.burnList} data-testid="cs-slo-burn">
      {data.objectives.map((objective, index) => (
        <li key={`${objective.title}-${index}`} className={cards.burnRow} data-tone={objective.tone ?? 'neutral'}>
          <span className={cards.burnHead}>
            <span>{objective.title}</span>
            <span>{Math.round(objective.remainingPercent)}% left</span>
          </span>
          <span className={cards.burnLabel}>
            {objective.label}
            {objective.trend ? ` - ${objective.trend.toLowerCase()}` : ''}
          </span>
        </li>
      ))}
    </ul>
  );
}

function SloCardView({
  entityRef,
  environment,
  now = Date.now(),
}: EntityCardProps & { entityRef: string }) {
  const { state, reload, connect, connecting } = useCheckstackSection({
    widgetIds: SECTION_WIDGET_IDS.slo,
    entityRef,
    environment: useCardEnvironment({ environment }),
  });

  return (
    <SectionCard
      section="slo"
      title="SLO budget"
      icon={<RiTargetLine size={20} />}
      state={state}
      onRetry={reload}
      onConnect={connect}
      connecting={connecting}
    >
      {() =>
        state.kind === 'ready' ? (
          <WidgetPart
            widget={state.widgets[SLO_ID]}
            schema={sloDataSchema}
            now={now}
            onRetry={reload}
          >
            {data => {
              if (data.remainingPercent === null) {
                const widget = state.widgets[SLO_ID];
                const text =
                  widget?.kind === 'ready'
                    ? (widget.descriptor.layout.empty?.text ??
                      'No objective is defined for the linked systems.')
                    : 'No objective is defined for the linked systems.';
                return (
                  <span className={cards.muted} data-testid="cs-empty">
                    {text}
                  </span>
                );
              }
              const remaining = Math.max(0, Math.min(100, data.remainingPercent));
              const tone = toneOfBudget({ remainingPercent: remaining });
              const verdict = data.items[0];
              return (
                <div className={cards.budget} data-tone={tone}>
                  <div className={cards.budgetFigure}>
                    <span className={cards.count} data-testid="cs-slo-remaining">
                      {Math.round(remaining)}%
                    </span>
                    <span className={cards.muted}>error budget remaining</span>
                  </div>
                  <div
                    className={cards.meter}
                    role="progressbar"
                    aria-label="Error budget remaining"
                    aria-valuenow={Math.round(remaining)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div className={cards.meterFill} style={{ width: `${remaining}%` }} />
                  </div>
                  <div className={cards.meterScale} aria-hidden="true">
                    <span>0%</span>
                    <span>100%</span>
                  </div>
                  {verdict ? (
                    <span
                      className={cards.pill}
                      data-tone={verdict.tone ?? tone}
                      data-testid="cs-slo-verdict"
                      style={{ alignSelf: 'flex-start' }}
                    >
                      {verdict.title}
                    </span>
                  ) : null}
                  <Burn widget={state.widgets[BURN_ID]} />
                </div>
              );
            }}
          </WidgetPart>
        ) : null
      }
    </SectionCard>
  );
}
