import { deepStrictEqual, strictEqual } from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import {
  changesetPackages,
  gitReader,
  globToRegex,
  isVersionPackagesBranch,
  uncoveredPackages,
} from '../.github/scripts/changeset-coverage.mjs';

describe('changeset coverage helpers', () => {
  test('exempts only the changesets Version Packages branch', () => {
    strictEqual(isVersionPackagesBranch('changeset-release/main'), true);
    strictEqual(isVersionPackagesBranch('feat/changeset-release'), false);
    strictEqual(isVersionPackagesBranch('main'), false);
    strictEqual(isVersionPackagesBranch(undefined), false);
  });

  test('matches single-segment and recursive globs', () => {
    strictEqual(globToRegex('*.md').test('README.md'), true);
    strictEqual(globToRegex('*.md').test('docs/a.md'), false);
    strictEqual(globToRegex('**/*.test.ts').test('src/a/b.test.ts'), true);
  });

  test('reads package names from changeset frontmatter only', () => {
    const content = [
      '---',
      '"@checkstack/backstage-plugin": patch',
      '"@checkstack/backstage-plugin-common": major',
      '---',
      '',
      '"@checkstack/not-frontmatter": minor',
    ].join('\n');
    deepStrictEqual(changesetPackages(content), [
      '@checkstack/backstage-plugin',
      '@checkstack/backstage-plugin-common',
    ]);
  });

  test('returns nothing for a file without frontmatter', () => {
    deepStrictEqual(changesetPackages('just text'), []);
  });
});

describe('changeset coverage from git', () => {
  /** A repo with `main`, then a PR branch on top; returns both SHAs. */
  function repoWith({ pr, config }: { pr: Record<string, string>; config?: object }) {
    const cwd = mkdtempSync(path.join(tmpdir(), 'coverage-'));
    const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
    const write = (file: string, content: string) => {
      mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
      writeFileSync(path.join(cwd, file), content);
    };
    git('init', '-q', '-b', 'main');
    git('config', 'user.email', 'ci@example.com');
    git('config', 'user.name', 'ci');
    git('config', 'commit.gpgsign', 'false');
    write('plugins/a/package.json', JSON.stringify({ name: '@x/a' }));
    write('plugins/b/package.json', JSON.stringify({ name: '@x/b' }));
    write('plugins/p/package.json', JSON.stringify({ name: '@x/p', private: true }));
    write('.changeset/README.md', 'readme');
    if (config) write('.changeset/coverage-config.json', JSON.stringify(config));
    git('add', '-A');
    git('commit', '-q', '-m', 'base');
    const base = git('rev-parse', 'HEAD');
    for (const [file, content] of Object.entries(pr)) write(file, content);
    git('add', '-A');
    git('commit', '-q', '-m', 'pr');
    return { reader: gitReader({ cwd }), base, head: git('rev-parse', 'HEAD') };
  }

  test('lists public packages changed without a changeset', () => {
    const { reader, base, head } = repoWith({
      pr: {
        'plugins/a/src/x.ts': 'a',
        'plugins/b/src/x.ts': 'b',
        'plugins/p/src/x.ts': 'p',
        '.changeset/one.md': '---\n"@x/a": patch\n---\n\nFix.',
      },
    });
    deepStrictEqual(uncoveredPackages({ reader, base, head, configRef: base }), ['@x/b']);
  });

  test('honours ignored files from the base branch config only', () => {
    const { reader, base, head } = repoWith({
      config: { ignoredFiles: ['**/*.test.ts'], ignoredPackages: [] },
      pr: {
        'plugins/a/src/x.test.ts': 'test only',
        // A PR cannot widen its own exemptions.
        '.changeset/coverage-config.json': JSON.stringify({ ignoredFiles: [], ignoredPackages: ['@x/b'] }),
        'plugins/b/src/x.ts': 'b',
      },
    });
    deepStrictEqual(uncoveredPackages({ reader, base, head, configRef: base }), ['@x/b']);
  });
});
