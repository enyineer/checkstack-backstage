import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * The catalog processor guard.
 *
 * Backstage's processor rules forbid a catalog processor from making external
 * API calls, so the Checkstack module must not import `node:http`/`node:https`,
 * `node-fetch`, `axios` or use `fetch`. This guard fails the build if one
 * appears in the module's source.
 */
const srcDir = join(__dirname);
const repoRoot = join(__dirname, '..', '..', '..', '..');

const sourceFiles = ({ dir }: { dir: string }): string[] => {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      found.push(...sourceFiles({ dir: full }));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      found.push(full);
    }
  }
  return found;
};

const FORBIDDEN = [
  /from\s+['"]node:http/,
  /from\s+['"]node:https/,
  /from\s+['"]node-fetch/,
  /from\s+['"]axios/,
  /\bfetch\s*\(/,
];

describe('the catalog module makes no external calls', () => {
  it('has no http client or fetch in its source', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles({ dir: srcDir })) {
      if (file.endsWith('.test.ts')) continue;
      const content = readFileSync(file, 'utf8');
      if (FORBIDDEN.some(pattern => pattern.test(content))) {
        offenders.push(relative(repoRoot, file));
      }
    }
    expect(offenders).toEqual([]);
  });
});
