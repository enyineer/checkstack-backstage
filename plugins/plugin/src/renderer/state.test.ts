import type { WidgetDataEnvelope } from '@checkstack/backstage-plugin-common';

import { deriveWidgetViewState } from './state';

const envelope: WidgetDataEnvelope = {
  widgetId: 'health.overview',
  data: { status: 'Degraded' },
  dtoVersion: 1,
  freshAt: '2026-12-11T21:59:30.000Z',
  openUrl: 'https://checkstack.example.com/systems/sys_a',
  truncated: false,
};

describe('deriveWidgetViewState', () => {
  it('renders nothing when the viewer is denied', () => {
    expect(deriveWidgetViewState({ status: 'denied' })).toEqual({ kind: 'denied' });
  });

  it('renders a loading state with the layout template', () => {
    expect(
      deriveWidgetViewState({
        status: 'loading',
        templates: { loading: { text: 'Loading' } },
      }),
    ).toEqual({ kind: 'loading', template: { text: 'Loading' } });
  });

  it('renders an error with the last freshness when data exists', () => {
    const state = deriveWidgetViewState({
      status: 'error',
      errorMessage: 'Checkstack is unreachable.',
      envelope,
    });
    expect(state.kind).toBe('error');
    if (state.kind !== 'error') throw new Error('expected error');
    expect(state.message).toBe('Checkstack is unreachable.');
    expect(state.staleFreshAt).toBe(envelope.freshAt);
  });

  it('renders the default empty text with the subject', () => {
    const state = deriveWidgetViewState({
      status: 'ready',
      envelope,
      isEmpty: true,
      emptySubject: 'problems',
    });
    expect(state).toEqual({ kind: 'empty', text: 'No problems you can see', template: undefined });
  });

  it('prefers the layout empty template over the default text', () => {
    const state = deriveWidgetViewState({
      status: 'ready',
      envelope,
      isEmpty: true,
      emptySubject: 'problems',
      templates: { empty: { text: 'Nothing to report' } },
    });
    expect(state).toEqual({
      kind: 'empty',
      text: 'Nothing to report',
      template: { text: 'Nothing to report' },
    });
  });

  it('falls back to a generic empty text without a subject', () => {
    const state = deriveWidgetViewState({ status: 'ready', envelope, isEmpty: true });
    expect(state).toEqual({ kind: 'empty', text: 'Nothing you can see', template: undefined });
  });

  it('renders ready with the envelope', () => {
    const state = deriveWidgetViewState({ status: 'ready', envelope });
    expect(state).toEqual({ kind: 'ready', envelope });
  });

  it('treats a ready state without an envelope as an error', () => {
    const state = deriveWidgetViewState({ status: 'ready' });
    expect(state.kind).toBe('error');
  });
});
