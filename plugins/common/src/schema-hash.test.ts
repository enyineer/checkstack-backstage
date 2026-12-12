import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  CHECKSTACK_WIDGET_LAYOUT_SCHEMA_RELATIVE_PATH,
  WIDGET_LAYOUT_SCHEMA_HASH_RELATIVE_PATH,
  WIDGET_LAYOUT_SCHEMA_RELATIVE_PATH,
  WIDGET_LAYOUT_SCHEMA_SHA256,
  WIDGET_LAYOUT_SCHEMA_VERSION,
} from './schema-hash';

const here = __dirname;

const sha256 = ({ bytes }: { bytes: Buffer }): string =>
  createHash('sha256').update(bytes).digest('hex');

describe('vendored widget layout schema', () => {
  it('hashes to the pinned sha256', () => {
    const schemaBytes = readFileSync(join(here, WIDGET_LAYOUT_SCHEMA_RELATIVE_PATH));
    expect(sha256({ bytes: schemaBytes })).toBe(WIDGET_LAYOUT_SCHEMA_SHA256);
  });

  it('agrees with the committed .sha256 file', () => {
    const pinned = readFileSync(
      join(here, WIDGET_LAYOUT_SCHEMA_HASH_RELATIVE_PATH),
      'utf8',
    ).trim();
    expect(pinned).toBe(WIDGET_LAYOUT_SCHEMA_SHA256);
  });

  it('is a draft 2020-12 schema for the pinned version', () => {
    const schema = JSON.parse(
      readFileSync(join(here, WIDGET_LAYOUT_SCHEMA_RELATIVE_PATH), 'utf8'),
    ) as { $schema: string; properties: { version: { const: number } } };
    expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(schema.properties.version.const).toBe(WIDGET_LAYOUT_SCHEMA_VERSION);
  });

  describe('cross-repo drift check', () => {
    const checkstackRepo = process.env.CHECKSTACK_REPO;

    it('matches the pinned hash, and the Checkstack copy when CHECKSTACK_REPO is set', () => {
      const vendoredSchema = readFileSync(
        join(here, WIDGET_LAYOUT_SCHEMA_RELATIVE_PATH),
      );
      expect(sha256({ bytes: vendoredSchema })).toBe(WIDGET_LAYOUT_SCHEMA_SHA256);

      if (!checkstackRepo) {
        // Pinned-hash mode: no monorepo checkout to compare against.
        return;
      }

      const upstreamSchema = readFileSync(
        join(checkstackRepo, CHECKSTACK_WIDGET_LAYOUT_SCHEMA_RELATIVE_PATH),
      );
      const upstreamHash = readFileSync(
        join(
          checkstackRepo,
          `${CHECKSTACK_WIDGET_LAYOUT_SCHEMA_RELATIVE_PATH}.sha256`,
        ),
        'utf8',
      ).trim();
      expect(sha256({ bytes: upstreamSchema })).toBe(upstreamHash);
      expect(upstreamHash).toBe(WIDGET_LAYOUT_SCHEMA_SHA256);
      expect(vendoredSchema.equals(upstreamSchema)).toBe(true);
    });
  });
});
