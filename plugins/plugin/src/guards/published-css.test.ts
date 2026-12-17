import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The published build keeps CSS only as CSS MODULES.
 *
 * `backstage-cli package build` drops a plain side-effect stylesheet import
 * (`import './tokens.css'`): the file is not emitted, so an app that installs
 * the package gets no tone colours at all (status dots, badges and meters all
 * render grey) while every test and the visual gallery, which import the
 * source, look right. A `*.module.css` import is emitted and injected, and the
 * package lists the stylesheets (the build reads source ids) and their outputs
 * (a bundler reads the emitted files) in `sideEffects` so both keep them.
 */
const SRC = join(__dirname, '..');

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !name.endsWith('.test.ts') && !name.endsWith('.test.tsx')
      ? [path]
      : [];
  });

describe('published CSS', () => {
  it('has no plain stylesheet import in the source', () => {
    const offenders = sourceFiles(SRC).filter(file =>
      /^\s*import\s+['"][^'"]+(?<!\.module)\.css['"]/m.test(readFileSync(file, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });

  it('declares the CSS module outputs as side effects', () => {
    const manifest = JSON.parse(readFileSync(join(SRC, '..', 'package.json'), 'utf8')) as {
      sideEffects: unknown;
    };
    expect(manifest.sideEffects).toEqual(['**/*.css', '**/*.module.css.esm.js']);
  });
});
