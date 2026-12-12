import { render, screen } from '@testing-library/react';

import { renderMarkdown } from './markdown';

describe('renderMarkdown', () => {
  it('renders bold, italic and code without raw HTML', () => {
    render(<div data-testid="md">{renderMarkdown({ markdown: 'a **b** _c_ `d`' })}</div>);
    const md = screen.getByTestId('md');
    expect(md.querySelector('strong')).toHaveTextContent('b');
    expect(md.querySelector('em')).toHaveTextContent('c');
    expect(md.querySelector('code')).toHaveTextContent('d');
  });

  it('never interprets raw HTML', () => {
    const { container } = render(
      <div data-testid="md">{renderMarkdown({ markdown: '<img src=x onerror=alert(1)>' })}</div>,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByTestId('md').textContent).toContain('<img');
  });

  it('renders a link only for an allowed scheme', () => {
    render(
      <div data-testid="md">
        {renderMarkdown({ markdown: '[safe](https://example.com) [evil](javascript:alert(1))' })}
      </div>,
    );
    const md = screen.getByTestId('md');
    const anchors = md.querySelectorAll('a');
    expect(anchors).toHaveLength(1);
    expect(anchors[0]).toHaveAttribute('href', 'https://example.com');
    // The rejected link text is still shown, but as plain text.
    expect(md.textContent).toContain('evil');
  });

  it('turns single newlines into line breaks', () => {
    render(<div data-testid="md">{renderMarkdown({ markdown: 'one\ntwo' })}</div>);
    expect(screen.getByTestId('md').querySelectorAll('br')).toHaveLength(1);
  });
});
