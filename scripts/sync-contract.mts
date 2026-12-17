/**
 * Refresh the vendored Checkstack widget layout schema and its pinned hash.
 *
 *   yarn sync:contract --repo ../checkstack          # from a Checkstack checkout
 *   yarn sync:contract --url https://checkstack.example.com   # from a running instance
 *
 * Copies `widget-layout.v1.schema.json` byte for byte into
 * `plugins/common/src/generated/`, writes its sha256 next to it and updates
 * `WIDGET_LAYOUT_SCHEMA_SHA256` in `schema-hash.ts`. A changed schema is a
 * vocabulary change: after syncing, update the zod mirror in
 * `plugins/common/src/layout.ts` and the renderer, then run `yarn test` (the
 * schema parity test fails until they agree) and `yarn test:live:docker`.
 */
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { replaceHashConstant } from './sync-contract.logic.mts';

const ROOT = path.join(import.meta.dirname, '..');
const GENERATED = path.join(ROOT, 'plugins/common/src/generated');
const SCHEMA_FILE = 'widget-layout.v1.schema.json';
const CHECKSTACK_RELATIVE = 'core/embed-common/generated/widget-layout.v1.schema.json';
const SERVED_PATH = '/api/embed/v1/schemas/widget-layout.v1.json';

function option({ name }: { name: string }): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function readSchema(): Promise<Buffer> {
  const repo = option({ name: 'repo' });
  const url = option({ name: 'url' });
  if (repo) return readFile(path.join(path.resolve(repo), CHECKSTACK_RELATIVE));
  if (url) {
    const response = await fetch(`${url.replace(/\/$/, '')}${SERVED_PATH}`);
    if (!response.ok) throw new Error(`GET ${SERVED_PATH} failed: HTTP ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  }
  throw new Error('Pass --repo <Checkstack checkout> or --url <Checkstack base URL>.');
}

async function main(): Promise<void> {
  const bytes = await readSchema();
  JSON.parse(bytes.toString('utf8')); // refuse anything that is not JSON
  const sha256 = createHash('sha256').update(bytes).digest('hex');

  await writeFile(path.join(GENERATED, SCHEMA_FILE), bytes);
  await writeFile(path.join(GENERATED, 'widget-layout.v1.schema.sha256'), `${sha256}\n`);
  const hashFile = path.join(ROOT, 'plugins/common/src/schema-hash.ts');
  const source = await readFile(hashFile, 'utf8');
  await writeFile(hashFile, replaceHashConstant({ source, sha256 }));
  console.log(`Synced ${SCHEMA_FILE} (sha256 ${sha256}).`);
}

main().catch(error => {
  console.error(String(error));
  process.exit(1);
});
