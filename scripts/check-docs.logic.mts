import { parse as parseYaml } from 'yaml';
/**
 * Validates the Starlight pages in `docs/`, which the Checkstack documentation
 * site downloads at a pinned commit and publishes. The rules mirror what that
 * build and Checkstack's docs style enforce:
 *
 * - frontmatter has a `title` and a `description` (under 160 characters);
 * - no in-body H1 (Starlight renders the title);
 * - no em-dash or en-dash;
 * - every code fence names a language;
 * - no relative markdown links (use absolute slug links);
 * - a link into this plugin's published section names a page that exists;
 * - the folder is flat, holds only `.md` / `.mdx` files and has an `index.md`.
 */

export const DOCS_BASE = '/checkstack/developer-guide/integrations/backstage-plugin';
export const MAX_DESCRIPTION_LENGTH = 160;

export interface DocsIssue {
  file: string;
  message: string;
}

const EM_DASH = '—';
const EN_DASH = '–';
const PAGE_EXTENSION = /\.mdx?$/;

/** The slug a docs file is published at (`index` is the section root). */
function slugOf(file: string): string {
  const name = file.replace(PAGE_EXTENSION, '');
  return name === 'index' ? '' : name;
}

function readFrontmatter(lines: string[]): {
  fields: Map<string, string>;
  bodyStart: number;
  yamlError?: string;
} | undefined {
  if (lines[0]?.trim() !== '---') return undefined;
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === '---');
  if (end === -1) return undefined;
  const fields = new Map<string, string>();
  // Parse with a real YAML parser, as Astro does: an unquoted
  // `description: a: b` is invalid YAML and breaks the Checkstack docs build.
  let data: unknown;
  try {
    data = parseYaml(lines.slice(1, end).join('\n'));
  } catch (error) {
    return { fields, bodyStart: end + 1, yamlError: String((error as Error).message).split('\n')[0] };
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return { fields, bodyStart: end + 1, yamlError: 'frontmatter is not a YAML mapping' };
  }
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === 'string' || typeof value === 'number') fields.set(key, String(value));
  }
  return { fields, bodyStart: end + 1 };
}

/** Targets of inline markdown links `[text](target)` on one line. */
function linkTargets(line: string): string[] {
  const targets: string[] = [];
  for (const match of line.matchAll(/\]\(([^)\s]+)[^)]*\)/g)) {
    targets.push(match[1]!);
  }
  return targets;
}

function isRelativeMarkdownLink(target: string): boolean {
  if (target.startsWith('./') || target.startsWith('../')) return true;
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return false;
  if (target.startsWith('/') || target.startsWith('#')) return false;
  return PAGE_EXTENSION.test(target.split('#')[0]!);
}

/** The page slug a link into this section points at, or undefined. */
function pluginSlug(target: string): string | undefined {
  const path = target.split('#')[0]!.split('?')[0]!;
  if (path !== DOCS_BASE && !path.startsWith(`${DOCS_BASE}/`)) return undefined;
  const rest = path.slice(DOCS_BASE.length).replace(/^\//, '').replace(/\/$/, '');
  return rest;
}

export function findDocsFileIssues({
  file,
  content,
  slugs,
}: {
  file: string;
  content: string;
  slugs: ReadonlySet<string>;
}): DocsIssue[] {
  const issues: DocsIssue[] = [];
  const add = (message: string) => issues.push({ file, message });
  const lines = content.split('\n');

  const frontmatter = readFrontmatter(lines);
  if (!frontmatter) {
    add('missing frontmatter (a `---` block with `title` and `description`)');
  } else if (frontmatter.yamlError !== undefined) {
    add(`frontmatter is not valid YAML: ${frontmatter.yamlError}`);
  } else {
    const title = frontmatter.fields.get('title');
    const description = frontmatter.fields.get('description');
    if (!title) add('frontmatter has no `title`');
    if (!description) {
      add('frontmatter has no `description`');
    } else if (description.length >= MAX_DESCRIPTION_LENGTH) {
      add(
        `description is ${description.length} characters; keep it under ${MAX_DESCRIPTION_LENGTH}`,
      );
    }
  }

  const bodyStart = frontmatter?.bodyStart ?? 0;
  let inFence = false;
  lines.forEach((line, index) => {
    const where = `line ${index + 1}`;
    if (line.includes(EM_DASH)) add(`${where}: contains an em-dash`);
    if (line.includes(EN_DASH)) add(`${where}: contains an en-dash`);
    if (index < bodyStart) return;

    const fence = /^\s*(```+|~~~+)(.*)$/.exec(line);
    if (fence) {
      if (!inFence && fence[2]!.trim() === '') {
        add(`${where}: code fence without a language`);
      }
      inFence = !inFence;
      return;
    }
    if (inFence) return;

    if (/^# /.test(line)) add(`${where}: in-body H1 (Starlight renders the title)`);

    for (const target of linkTargets(line)) {
      if (isRelativeMarkdownLink(target)) {
        add(`${where}: relative link "${target}"; use an absolute /checkstack/... slug link`);
        continue;
      }
      const slug = pluginSlug(target);
      if (slug !== undefined && !slugs.has(slug)) {
        add(
          `${where}: link "${target}" points at a page that does not exist in docs/ (slug "${slug}")`,
        );
      }
    }
  });

  return issues;
}

/** Checks every file of `docs/`; `files` maps a path relative to `docs/` to its content. */
export function findDocsIssues({
  files,
}: {
  files: Readonly<Record<string, string>>;
}): DocsIssue[] {
  const issues: DocsIssue[] = [];
  const pages = Object.keys(files).filter(name => !name.includes('/') && PAGE_EXTENSION.test(name));

  for (const name of Object.keys(files)) {
    if (name.includes('/')) {
      issues.push({ file: name, message: 'docs/ must be flat: no subfolders' });
    } else if (!PAGE_EXTENSION.test(name)) {
      issues.push({ file: name, message: 'docs/ holds only .md or .mdx files' });
    }
  }
  if (!pages.some(name => slugOf(name) === '')) {
    issues.push({ file: 'index.md', message: 'docs/index.md is required (the landing page)' });
  }

  const slugs = new Set(pages.map(slugOf));
  for (const name of pages) {
    issues.push(...findDocsFileIssues({ file: name, content: files[name]!, slugs }));
  }
  return issues;
}
