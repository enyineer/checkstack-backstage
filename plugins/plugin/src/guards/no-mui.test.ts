import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * The no-MUI guard.
 *
 * Every Checkstack Backstage package renders with BUI (`@backstage/ui`) only.
 * This guard fails the build if any of the packages declares a
 * `@material-ui/*` or `@mui/*` dependency (in any section) or imports one from
 * its own source. The `.eslintrc.js` of each package carries the same rule as
 * `no-restricted-imports`, so a violation is caught at lint time too.
 */

const repoRoot = join(__dirname, '..', '..', '..', '..');
const packages = ['common', 'plugin', 'plugin-backend', 'catalog-backend-module'];
const MUI = /^(@material-ui\/|@mui\/)/;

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

const dependencySections = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
] as const;

describe('no Material UI in the Checkstack Backstage packages', () => {
  it.each(packages)('%s declares no @material-ui/* or @mui/* dependency', pkg => {
    const manifest = JSON.parse(
      readFileSync(join(repoRoot, 'plugins', pkg, 'package.json'), 'utf8'),
    ) as Record<string, Record<string, string> | undefined>;
    const offenders: string[] = [];
    for (const section of dependencySections) {
      for (const name of Object.keys(manifest[section] ?? {})) {
        if (MUI.test(name)) offenders.push(`${section}:${name}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it.each(packages)('%s imports no @material-ui/* or @mui/*', pkg => {
    const srcDir = join(repoRoot, 'plugins', pkg, 'src');
    const offenders: string[] = [];
    for (const file of sourceFiles({ dir: srcDir })) {
      const content = readFileSync(file, 'utf8');
      if (/from\s+'(@material-ui|@mui)\//.test(content) || /require\('(@material-ui|@mui)\//.test(content)) {
        offenders.push(relative(repoRoot, file));
      }
    }
    expect(offenders).toEqual([]);
  });
});
