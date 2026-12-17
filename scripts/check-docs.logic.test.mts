import { deepStrictEqual, ok } from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DOCS_BASE, findDocsFileIssues, findDocsIssues } from './check-docs.logic.mts';

const slugs = new Set(['', 'installation']);
const page = (body: string, head = 'title: T\ndescription: One sentence.') =>
  `---\n${head}\n---\n\n${body}\n`;
const check = (content: string) => findDocsFileIssues({ file: 'x.md', content, slugs });
const messages = (content: string) => check(content).map(issue => issue.message);
const hasIssue = (content: string, part: string) =>
  ok(
    messages(content).some(message => message.includes(part)),
    `expected an issue containing "${part}", got ${JSON.stringify(messages(content))}`,
  );

describe('findDocsFileIssues', () => {
  test('flags frontmatter that is not valid YAML', () => {
    hasIssue(page('Intro.', 'title: T\ndescription: The tab: what is installed.'), 'not valid YAML');
  });

  test('accepts a quoted description containing a colon', () => {
    deepStrictEqual(messages(page('Intro.', 'title: T\ndescription: "The tab: what is installed."')), []);
  });

  test('accepts a valid page', () => {
    deepStrictEqual(
      check(
        page(
          `Intro.\n\n## Section\n\n\`\`\`yaml\n# a comment, not an H1\nkey: value\n\`\`\`\n\nSee [install](${DOCS_BASE}/installation/#x) and [home](${DOCS_BASE}/).`,
        ),
      ),
      [],
    );
  });

  describe('frontmatter', () => {
    test('flags missing frontmatter', () => hasIssue('Just text.\n', 'missing frontmatter'));
    test('flags a missing title', () =>
      hasIssue(page('Intro.', 'description: One sentence.'), 'no `title`'));
    test('flags a missing description', () =>
      hasIssue(page('Intro.', 'title: T'), 'no `description`'));
    test('flags a description of 160 characters or more', () =>
      hasIssue(page('Intro.', `title: T\ndescription: ${'a'.repeat(160)}`), '160 characters'));
    test('accepts a description of 159 characters, quoted or not', () => {
      deepStrictEqual(check(page('Intro.', `title: T\ndescription: "${'a'.repeat(159)}"`)), []);
    });
  });

  describe('in-body H1', () => {
    test('flags an H1', () => hasIssue(page('# Title\n\nIntro.'), 'H1'));
    test('accepts # inside a code fence and ## headings', () => {
      deepStrictEqual(check(page('Intro.\n\n## Two\n\n```bash\n# comment\n```')), []);
    });
  });

  describe('dashes', () => {
    test('flags an em-dash', () => hasIssue(page('A — B.'), 'em-dash'));
    test('flags an en-dash', () => hasIssue(page('1–2.'), 'en-dash'));
    test('accepts a hyphen', () => {
      deepStrictEqual(check(page('A - B, 1-2.')), []);
    });
  });

  describe('code fences', () => {
    test('flags a fence without a language', () =>
      hasIssue(page('Intro.\n\n```\ncode\n```'), 'without a language'));
    test('accepts fences with a language', () => {
      deepStrictEqual(check(page('Intro.\n\n```ts\ncode\n```\n\n```bash\nls\n```')), []);
    });
  });

  describe('relative links', () => {
    test('flags ./ links', () => hasIssue(page('[a](./foo.md)'), 'relative link'));
    test('flags ../ links', () => hasIssue(page('[a](../foo/)'), 'relative link'));
    test('flags a bare .md link', () => hasIssue(page('[a](foo.md#x)'), 'relative link'));
    test('accepts absolute, anchor and external links', () => {
      deepStrictEqual(
        check(page('[a](/checkstack/user-guide/) [b](#x) [c](https://example.com/a.md)')),
        [],
      );
    });
    test('ignores link-like text inside a code fence', () => {
      deepStrictEqual(check(page('```md\n[a](./foo.md)\n```')), []);
    });
  });

  describe('links into this section', () => {
    test('flags a slug that is not a file in docs/', () =>
      hasIssue(page(`[a](${DOCS_BASE}/missing/)`), 'does not exist'));
    test('flags a missing slug even with an anchor', () =>
      hasIssue(page(`[a](${DOCS_BASE}/missing/#section)`), 'does not exist'));
    test('accepts an existing slug and the section root', () => {
      deepStrictEqual(check(page(`[a](${DOCS_BASE}/installation/) [b](${DOCS_BASE}/#x)`)), []);
    });
    test('ignores other Checkstack pages', () => {
      deepStrictEqual(
        check(page('[a](/checkstack/developer-guide/integrations/backstage/)')),
        [],
      );
    });
  });
});

describe('findDocsIssues', () => {
  const valid = page('Intro.');

  test('accepts a flat folder with an index', () => {
    deepStrictEqual(findDocsIssues({ files: { 'index.md': valid, 'installation.md': valid } }), []);
  });

  test('requires index.md', () => {
    const issues = findDocsIssues({ files: { 'installation.md': valid } });
    ok(issues.some(issue => issue.message.includes('index.md is required')));
  });

  test('flags subfolders and non-markdown files', () => {
    const issues = findDocsIssues({
      files: { 'index.md': valid, 'sub/page.md': valid, 'image.png': '' },
    });
    ok(issues.some(issue => issue.message.includes('flat')));
    ok(issues.some(issue => issue.message.includes('only .md or .mdx')));
  });

  test('resolves slugs against the files of the folder', () => {
    const issues = findDocsIssues({
      files: { 'index.md': page(`[a](${DOCS_BASE}/other/)`), 'other.mdx': valid },
    });
    deepStrictEqual(issues, []);
    const broken = findDocsIssues({ files: { 'index.md': page(`[a](${DOCS_BASE}/other/)`) } });
    ok(broken.some(issue => issue.message.includes('does not exist')));
  });
});
