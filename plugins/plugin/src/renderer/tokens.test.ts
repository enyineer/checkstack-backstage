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
const css = readFileSync(join(__dirname, 'tokens.module.css'), 'utf8');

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

  it('never uses an on-accent foreground token as a text colour', () => {
    // `--bui-accent-fg` is the foreground ON an accent fill (white in light
    // mode), so using it for text makes the text invisible. Every plugin
    // stylesheet must use a foreground token family instead.
    const stylesheets = [
      'tokens.module.css',
      'primitives.module.css',
      'renderer.module.css',
      '../surfaces/surfaces.module.css',
      '../entity/cards.module.css',
    ];
    const offenders: string[] = [];
    for (const relative of stylesheets) {
      const content = readFileSync(join(__dirname, relative), 'utf8');
      for (const line of content.split('\n')) {
        if (/^\s*color:\s*var\(--bui-accent-fg/.test(line)) {
          offenders.push(`${relative}: ${line.trim()}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
