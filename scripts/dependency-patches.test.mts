// The security fixes force domutils 4 and patch css-select 4 to run on it (see
// .yarn/patches). These build tools are the only users, and only a build with a
// CSS selector would fail, so prove both here.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { stripVTControlCharacters } from 'node:util';

const fromRoot = createRequire(import.meta.url);
const from = (name: string) => createRequire(fromRoot.resolve(name));

test('renderkid applies CSS selectors with the patched css-select', () => {
  const RenderKid = fromRoot(fromRoot.resolve('renderkid'));
  const renderer = new RenderKid();
  renderer.style({ 'ul > li': { display: 'block' } });
  assert.match(
    stripVTControlCharacters(
      renderer.render('<ul><li>one</li><li>two</li></ul>'),
    ),
    /one\s*\n\s*two/,
  );
});

test('svgo matches selectors with the patched css-select', () => {
  const svgo = from('postcss-svgo')('svgo');
  const { data } = svgo.optimize(
    '<svg xmlns="http://www.w3.org/2000/svg"><rect r="1" width="1" height="1"/></svg>',
    {
      plugins: [
        {
          name: 'removeAttributesBySelector',
          params: { selector: 'svg > rect:first-child', attributes: 'r' },
        },
      ],
    },
  );
  assert.ok(data.includes('<rect'));
  assert.ok(!data.includes(' r="1"'));
});
