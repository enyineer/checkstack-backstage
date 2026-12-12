/**
 * CI guard: every pending changeset parses for `changeset version`, names only
 * packages of this repository, and agrees with its bump (a major bump needs a
 * `BREAKING CHANGES:` section, and that section needs a major bump).
 * Usage: yarn check:changesets
 */
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { findChangesetIssues } from './check-changesets.logic.mts';

const ROOT = path.join(import.meta.dirname, '..');

async function workspacePackages(): Promise<Set<string>> {
  const names = new Set<string>();
  const entries = await readdir(path.join(ROOT, 'plugins'), { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const manifest = path.join(ROOT, 'plugins', entry.name, 'package.json');
    const pkg = JSON.parse(await readFile(manifest, 'utf8')) as { name?: string };
    if (pkg.name) names.add(pkg.name);
  }
  return names;
}

// The repo tsconfig targets CommonJS, so no top-level await.
async function main(): Promise<void> {
  const packages = await workspacePackages();
  const dir = path.join(ROOT, '.changeset');
  const files = (await readdir(dir)).filter(file => file.endsWith('.md') && file !== 'README.md');
  const issues = [];
  for (const file of files) {
    const content = await readFile(path.join(dir, file), 'utf8');
    issues.push(...findChangesetIssues({ file, content, workspacePackages: packages }));
  }
  if (issues.length > 0) {
    for (const issue of issues) console.error(`✗ .changeset/${issue.file}: ${issue.message}`);
    console.error(`${issues.length} malformed changeset entr${issues.length === 1 ? 'y' : 'ies'}`);
    process.exit(1);
  }
  console.log(`✓ ${files.length} changesets are valid.`);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
