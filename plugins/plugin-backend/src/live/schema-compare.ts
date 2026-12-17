import { z } from 'zod';

/**
 * Compare a zod schema of this plugin with the JSON Schema Checkstack publishes
 * for the same procedure (`api-docs.getEndpoint`).
 *
 * Both sides are JSON Schema (draft 2020-12) generated from zod, so they are
 * equal up to presentation: annotations (`description`, `title`, `$schema`,
 * `examples`) and the NAMES of `$defs` entries differ without meaning. The
 * comparison strips the annotations and replaces every `$ref` with a marker, then
 * requires the root and the multiset of `$defs` bodies to be identical. A
 * changed field, bound, enum value or required flag on either side is a
 * difference, which is exactly the drift this guards.
 */

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

const ANNOTATIONS = new Set([
  '$schema',
  'description',
  'title',
  'examples',
  'example',
  'deprecated',
  'readOnly',
  'writeOnly',
  '$comment',
]);

const REF = '<ref>';

/** Strip annotations and neutralize `$ref` targets, keeping structure. */
export function normalizeSchema({ schema }: { schema: unknown }): Json {
  return normalize(schema as Json);
}

function normalize(node: Json): Json {
  if (Array.isArray(node)) return node.map(normalize);
  if (node === null || typeof node !== 'object') return node;
  const out: { [key: string]: Json } = {};
  for (const key of Object.keys(node).sort()) {
    if (ANNOTATIONS.has(key)) continue;
    const value = node[key];
    if (key === '$ref') {
      out[key] = REF;
    } else if (key === 'properties' && value && typeof value === 'object') {
      // Property NAMES are significant; only their schemas are normalized, so a
      // property called "description" or "title" is not mistaken for an annotation.
      const props: { [key: string]: Json } = {};
      for (const name of Object.keys(value as object).sort()) {
        props[name] = normalize((value as { [key: string]: Json })[name]);
      }
      out[key] = props;
    } else if (key === 'required' && Array.isArray(value)) {
      out[key] = [...value].sort() as Json;
    } else {
      out[key] = normalize(value);
    }
  }
  return out;
}

/** The comparable form of a root schema: its body and the sorted `$defs` bodies. */
function comparable({ schema }: { schema: unknown }): {
  root: Json;
  defs: string[];
} {
  const { $defs, ...rest } = schema as { $defs?: Record<string, Json> };
  return {
    root: normalize(rest as Json),
    defs: Object.values($defs ?? {})
      .map(def => JSON.stringify(normalize(def)))
      .sort(),
  };
}

export interface SchemaDifference {
  where: 'root' | 'defs';
  detail: string;
}

/** Differences between the plugin's zod schema and the live JSON Schema. */
export function diffAgainstLive({
  zodSchema,
  io,
  live,
}: {
  zodSchema: z.ZodType;
  io: 'input' | 'output';
  live: unknown;
}): SchemaDifference[] {
  const mine = comparable({
    schema: z.toJSONSchema(zodSchema, { io, unrepresentable: 'any' }),
  });
  const theirs = comparable({ schema: live });
  const differences: SchemaDifference[] = [];
  if (JSON.stringify(mine.root) !== JSON.stringify(theirs.root)) {
    differences.push({
      where: 'root',
      detail: `plugin: ${JSON.stringify(mine.root)}\n  checkstack: ${JSON.stringify(theirs.root)}`,
    });
  }
  const missing = theirs.defs.filter(def => !mine.defs.includes(def));
  const extra = mine.defs.filter(def => !theirs.defs.includes(def));
  if (missing.length > 0 || extra.length > 0) {
    differences.push({
      where: 'defs',
      detail:
        `only in Checkstack (${missing.length}): ${missing.map(d => d.slice(0, 240)).join(' | ')}\n` +
        `  only in the plugin (${extra.length}): ${extra.map(d => d.slice(0, 240)).join(' | ')}`,
    });
  }
  return differences;
}
