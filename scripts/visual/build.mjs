import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { build } from 'esbuild';

/**
 * Build the visual gallery: one self-contained HTML page that renders every
 * widget element and every plugin surface in light and dark. `visual/` is a
 * dev-only harness; it is never published.
 */
const outDir = join(process.cwd(), 'visual', 'out');
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

await build({
  entryPoints: [join(process.cwd(), 'visual', 'entry.tsx')],
  bundle: true,
  outdir: outDir,
  entryNames: 'entry',
  format: 'iife',
  platform: 'browser',
  target: ['chrome120'],
  jsx: 'automatic',
  sourcemap: false,
  logLevel: 'info',
  define: { 'process.env.NODE_ENV': '"development"' },
  loader: {
    '.woff': 'file',
    '.woff2': 'file',
    '.ttf': 'file',
    '.eot': 'file',
    '.svg': 'file',
    '.png': 'file',
    '.gif': 'file',
  },
});

cpSync(join(process.cwd(), 'visual', 'index.html'), join(outDir, 'index.html'));
console.log(`Visual gallery written to ${outDir}`);
