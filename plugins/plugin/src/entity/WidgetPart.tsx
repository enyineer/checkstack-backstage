import { Alert, Button } from '@backstage/ui';
import type { ReactNode } from 'react';
import type { z } from 'zod';

import { WidgetRenderer } from '../renderer/WidgetRenderer';
import cards from './cards.module.css';
import { parseSectionData } from './sectionData';
import type { SectionWidgetState } from './useCheckstackSection';

/**
 * One widget of a card: the card's own shape when the payload parses, the
 * widget's generic layout when it does not (a newer Checkstack), an inline
 * error when its read failed, and nothing when the viewer may not read it.
 */
export function WidgetPart<T>({
  widget,
  schema,
  now,
  onRetry,
  children,
}: {
  widget: SectionWidgetState | undefined;
  schema: z.ZodType<T>;
  now: number;
  onRetry: () => void;
  children: (data: T) => ReactNode;
}) {
  if (!widget || widget.kind === 'hidden') return null;
  if (widget.kind === 'error') {
    return (
      <Alert
        status="warning"
        title="Checkstack is unreachable"
        description={widget.message}
        customActions={
          <Button size="small" variant="secondary" onPress={onRetry}>
            Retry
          </Button>
        }
        data-testid="cs-error"
      />
    );
  }
  const data = parseSectionData({ schema, data: widget.envelope.data });
  if (data === undefined) {
    return (
      <div className={cards.body} data-testid="cs-generic">
        <WidgetRenderer
          layout={widget.descriptor.layout}
          data={widget.envelope.data}
          now={now}
        />
      </div>
    );
  }
  return <>{children(data)}</>;
}
