import { strictEqual, throws } from 'node:assert/strict';
import { describe, test } from 'node:test';

import { replaceHashConstant } from './sync-contract.logic.mts';

const OLD = 'a'.repeat(64);
const NEW = 'b'.repeat(64);

describe('replaceHashConstant', () => {
  test('rewrites the pinned hash, wrapped or not', () => {
    const wrapped = `export const WIDGET_LAYOUT_SCHEMA_SHA256 =\n  '${OLD}';\n`;
    strictEqual(
      replaceHashConstant({ source: wrapped, sha256: NEW }),
      `export const WIDGET_LAYOUT_SCHEMA_SHA256 =\n  '${NEW}';\n`,
    );
    const inline = `export const WIDGET_LAYOUT_SCHEMA_SHA256 = '${OLD}';\n`;
    strictEqual(
      replaceHashConstant({ source: inline, sha256: NEW }),
      `export const WIDGET_LAYOUT_SCHEMA_SHA256 = '${NEW}';\n`,
    );
  });

  test('refuses a malformed hash or a file without the constant', () => {
    throws(() => replaceHashConstant({ source: `x = '${OLD}'`, sha256: NEW }));
    throws(() =>
      replaceHashConstant({
        source: `export const WIDGET_LAYOUT_SCHEMA_SHA256 = '${OLD}';`,
        sha256: 'nope',
      }),
    );
  });
});
