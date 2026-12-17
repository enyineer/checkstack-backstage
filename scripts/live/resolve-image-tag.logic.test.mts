import { strictEqual } from 'node:assert/strict';
import { describe, test } from 'node:test';

import { newestReleaseTag } from './resolve-image-tag.logic.mts';

describe('newestReleaseTag', () => {
  test('picks the highest release candidate, numerically', () => {
    strictEqual(
      newestReleaseTag({ tags: ['1.0.0-rc.9', '1.0.0-rc.11', '1.0.0-rc.10'] }),
      '1.0.0-rc.11',
    );
  });

  test('a stable release outranks its release candidates', () => {
    strictEqual(newestReleaseTag({ tags: ['1.0.0-rc.12', '1.0.0'] }), '1.0.0');
  });

  test('a newer version outranks an older stable release', () => {
    strictEqual(newestReleaseTag({ tags: ['1.0.0', '1.1.0-rc.1'] }), '1.1.0-rc.1');
  });

  test('ignores moving and unrelated tags', () => {
    strictEqual(
      newestReleaseTag({ tags: ['latest', 'main', 'sha-abc', '2.0.0-beta.1', '1.0.0-rc.3'] }),
      '1.0.0-rc.3',
    );
  });

  test('returns undefined when nothing matches', () => {
    strictEqual(newestReleaseTag({ tags: ['latest'] }), undefined);
  });
});
