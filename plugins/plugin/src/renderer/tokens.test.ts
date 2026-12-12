import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The tone bridge guard.
 *
 * The widget vocabulary carries semantic tones, never colours. The renderer maps
 * each tone to BUI token families in one global stylesheet, so the same widget
 * follows the host theme in light and dark. This guard fails if that bridge
 * stops referencing BUI tokens or starts shipping a colour literal.
 */
const css = readFileSync(join(__dirname, 'tokens.css'), 'utf8');

describe('the tone bridge', () => {
  it('defines every tone', () => {
    for (const tone of ['neutral', 'info', 'success', 'warning', 'danger']) {
      expect(css).toContain(`[data-tone='${tone}']`);
    }
  });

  it('defines every accent', () => {
    for (const accent of ['neutral', 'brand', 'info', 'success', 'warning', 'danger']) {
      expect(css).toContain(`[data-accent='${accent}']`);
    }
  });

  it('maps tones to BUI token families, never a colour literal', () => {
    expect(css).toContain('var(--bui-fg-');
    expect(css).toContain('var(--bui-bg-');
    expect(css).toContain('var(--bui-border-');
    // No hex, rgb() or hsl() anywhere: colours come from BUI tokens only.
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\b(rgb|rgba|hsl|hsla)\(/);
  });
});
