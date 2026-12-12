// Packs every published workspace exactly as `yarn npm publish` would (the
// prepack hook rewrites the manifest) and fails when a tarball would ship
// sources instead of build output, point its exports at `src`, be private, or
// depend on a sibling at a version that is not the one in this repository.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const workspaces = readdirSync(join(root, 'plugins')).map(dir => join(root, 'plugins', dir));
const manifests = new Map(
  workspaces.map(dir => [dir, JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))]),
);
const versions = new Map([...manifests.values()].map(m => [m.name, m.version]));
const problems = [];
const out = mkdtempSync(join(tmpdir(), 'packs-'));

for (const [dir, manifest] of manifests) {
  if (manifest.private) continue;
  const tarball = join(out, `${manifest.name.replace(/[@/]/g, '_')}.tgz`);
  execFileSync('yarn', ['pack', '--out', tarball], { cwd: dir, stdio: 'pipe' });
  const files = execFileSync('tar', ['tzf', tarball], { encoding: 'utf8' }).trim().split('\n');
  const packed = JSON.parse(execFileSync('tar', ['xzOf', tarball, 'package/package.json'], { encoding: 'utf8' }));
  const fail = message => problems.push(`${manifest.name}: ${message}`);

  if (!files.includes('package/dist/index.d.ts')) fail('no dist/index.d.ts in the tarball');
  if (files.some(file => file.startsWith('package/src/'))) fail('the tarball ships src/');
  if (packed.publishConfig?.access !== 'public') fail('publishConfig.access is not "public"');
  if (JSON.stringify(packed.exports ?? {}).includes('./src/')) fail('exports still point at src/');
  if (!String(packed.main ?? '').startsWith('./dist/') && !String(packed.main ?? '').startsWith('dist/')) {
    fail(`main is ${packed.main}, not a dist file`);
  }
  for (const [dep, range] of Object.entries(packed.dependencies ?? {})) {
    if (versions.has(dep) && range !== versions.get(dep)) {
      fail(`depends on ${dep}@${range}, but this repository has ${versions.get(dep)}`);
    }
  }
  console.log(`${manifest.name}@${manifest.version}: ${files.length} files`);
}
rmSync(out, { recursive: true, force: true });

// changesets/action finds what was published by reading the CLI's v2 output
// ("New tag:" lines). The v3 CLI prints a different summary, so the action
// pushed no tags and created no releases for 0.1.0. Keep the CLI on the major
// the pinned action reads; move both together.
const SUPPORTED_CHANGESETS_CLI_MAJOR = '2';
const rootManifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const installedCli = JSON.parse(
  readFileSync(join(root, 'node_modules', '@changesets', 'cli', 'package.json'), 'utf8'),
).version;
if (installedCli.split('.')[0] !== SUPPORTED_CHANGESETS_CLI_MAJOR) {
  problems.push(
    `@changesets/cli is ${installedCli} (range ${rootManifest.devDependencies['@changesets/cli']}); ` +
      `changesets/action reads only the v${SUPPORTED_CHANGESETS_CLI_MAJOR} publish output`,
  );
}

if (problems.length > 0) {
  console.error(`\n${problems.length} packaging problem(s):\n${problems.map(p => `- ${p}`).join('\n')}`);
  process.exit(1);
}
console.log('\nEvery published package packs its build output.');
