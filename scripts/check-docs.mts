/**
 * CI guard: the pages in `docs/` are valid Starlight content for the Checkstack
 * documentation site (frontmatter, no H1, no dashes, fenced code with a
 * language, absolute slug links to pages that exist).
 * Usage: yarn docs:check
 */
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { findDocsIssues } from './check-docs.logic.mts';

const DOCS = path.join(import.meta.dirname, '..', 'docs');

async function readDocs(): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  const entries = await readdir(DOCS, { withFileTypes: true });
  for (const entry of entries) {
    files[entry.name] = entry.isFile() ? await readFile(path.join(DOCS, entry.name), 'utf8') : '';
  }
  return files;
}

async function main(): Promise<void> {
  const issues = findDocsIssues({ files: await readDocs() });
  if (issues.length > 0) {
    for (const issue of issues) console.error(`docs/${issue.file}: ${issue.message}`);
    console.error(`\n${issues.length} problem(s) in docs/.`);
    process.exit(1);
  }
  console.log('docs/ is valid.');
}

void main();
