import type {
  WidgetDataEnvelope,
  WidgetStateTemplate,
} from '@checkstack/backstage-plugin-common';

/**
 * The view state every widget surface handles: loading, empty, error, denied
 * and ready. The decision is pure so it can be tested per branch and so the
 * surfaces stay thin.
 *
 * `denied` is the Checkstack per-viewer decision (`no-readable-system`): the
 * surface renders NOTHING, never an empty widget that implies "there is
 * nothing", because a viewer without access must not be able to tell an empty
 * system from a forbidden one.
 */

export type WidgetViewStatus = 'loading' | 'error' | 'denied' | 'ready';

export interface WidgetViewInput {
  status: WidgetViewStatus;
  envelope?: WidgetDataEnvelope;
  /** Whether the resolved payload has nothing to show. */
  isEmpty?: boolean;
  /** The noun used by the default empty text ("No <subject> you can see"). */
  emptySubject?: string;
  /** A human-readable error message. */
  errorMessage?: string;
  /** The layout's own empty / loading / error templates. */
  templates?: {
    empty?: WidgetStateTemplate;
    loading?: WidgetStateTemplate;
    error?: WidgetStateTemplate;
  };
}

export type WidgetViewState =
  | { kind: 'denied' }
  | { kind: 'loading'; template?: WidgetStateTemplate }
  | {
      kind: 'error';
      message: string;
      template?: WidgetStateTemplate;
      staleFreshAt?: string;
    }
  | { kind: 'empty'; text: string; template?: WidgetStateTemplate }
  | { kind: 'ready'; envelope: WidgetDataEnvelope };

const emptyText = ({
  template,
  subject,
}: {
  template?: WidgetStateTemplate;
  subject?: string;
}): string => {
  if (template?.text) return template.text;
  if (template?.title) return template.title;
  return subject ? `No ${subject} you can see` : 'Nothing you can see';
};

/** Derive the render state of one widget from its data and the layout. */
export function deriveWidgetViewState(input: WidgetViewInput): WidgetViewState {
  const templates = input.templates ?? {};
  if (input.status === 'denied') {
    return { kind: 'denied' };
  }
  if (input.status === 'loading') {
    return { kind: 'loading', template: templates.loading };
  }
  if (input.status === 'error') {
    return {
      kind: 'error',
      message: input.errorMessage ?? 'Checkstack is unreachable.',
      template: templates.error,
      staleFreshAt: input.envelope?.freshAt,
    };
  }
  const envelope = input.envelope;
  if (!envelope) {
    return {
      kind: 'error',
      message: input.errorMessage ?? 'Checkstack returned no data.',
      template: templates.error,
    };
  }
  if (input.isEmpty) {
    return {
      kind: 'empty',
      text: emptyText({ template: templates.empty, subject: input.emptySubject }),
      template: templates.empty,
    };
  }
  return { kind: 'ready', envelope };
}
