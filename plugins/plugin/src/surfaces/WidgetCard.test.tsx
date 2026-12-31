import type { WidgetDescriptor } from '@checkstack/backstage-plugin-common';
import { render, screen } from '@testing-library/react';

import { WidgetBody, WidgetCard } from './WidgetCard';

const descriptor: WidgetDescriptor = {
  id: 'health.overview',
  surface: 'entity-section',
  title: 'Health',
  appliesTo: { entityKinds: ['component'] },
  environment: 'production',
  layout: {
    version: 1,
    root: {
      type: 'stat',
      label: 'Status',
      value: { path: 'status' },
      tone: 'warning',
    },
  },
};

const envelope = {
  widgetId: 'health.overview',
  data: { status: 'Degraded' },
  dtoVersion: 1,
  freshAt: '2026-12-11T21:59:30.000Z',
  openUrl: 'https://checkstack.example.com/systems/sys_a',
  truncated: false,
  hiddenCount: 1,
};

describe('WidgetBody states', () => {
  it('renders nothing when denied', () => {
    const { container } = render(
      <WidgetBody descriptor={descriptor} state={{ kind: 'denied' }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('renders the empty text', () => {
    render(
      <WidgetBody
        descriptor={descriptor}
        state={{ kind: 'empty', text: 'No problems you can see' }}
      />,
    );
    expect(screen.getByTestId('cs-empty')).toHaveTextContent('No problems you can see');
  });

  it('renders an error with the last freshness in one time format', () => {
    render(
      <WidgetBody
        descriptor={descriptor}
        state={{
          kind: 'error',
          message: 'Checkstack is unreachable.',
          staleFreshAt: envelope.freshAt,
        }}
        now={Date.parse('2026-12-12T04:00:00.000Z')}
      />,
    );
    expect(screen.getByText('Checkstack is unreachable')).toBeInTheDocument();
    // Relative, never a raw ISO timestamp (finding 2).
    expect(screen.getByText(/Showing the last data 6 h ago/)).toBeInTheDocument();
  });

  it('renders the widget and the footer for a ready state', () => {
    render(
      <WidgetBody descriptor={descriptor} state={{ kind: 'ready', envelope }} />,
    );
    expect(screen.getByTestId('cs-widget')).toBeInTheDocument();
    expect(screen.getByText('Degraded')).toBeInTheDocument();
    expect(screen.getByText('Open in Checkstack')).toHaveAttribute(
      'href',
      'https://checkstack.example.com/systems/sys_a',
    );
    expect(screen.getByText('1 hidden (no access)')).toBeInTheDocument();
  });
});

describe('WidgetCard', () => {
  it('renders nothing at all when denied, never an empty card', () => {
    const { container } = render(
      <WidgetCard descriptor={descriptor} state={{ kind: 'denied' }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('renders the widget title', () => {
    render(<WidgetCard descriptor={descriptor} state={{ kind: 'ready', envelope }} />);
    expect(screen.getByText('Health')).toBeInTheDocument();
  });
});
