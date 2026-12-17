/** The pure parts of `yarn sync:contract`. */

const HASH_CONSTANT =
  /(export const WIDGET_LAYOUT_SCHEMA_SHA256 =\s*\n?\s*')[0-9a-f]{64}(')/;

/** Point `WIDGET_LAYOUT_SCHEMA_SHA256` in `schema-hash.ts` at a new hash. */
export function replaceHashConstant({
  source,
  sha256,
}: {
  source: string;
  sha256: string;
}): string {
  if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error(`Not a sha256: ${sha256}`);
  if (!HASH_CONSTANT.test(source)) {
    throw new Error('WIDGET_LAYOUT_SCHEMA_SHA256 was not found in schema-hash.ts');
  }
  return source.replace(HASH_CONSTANT, `$1${sha256}$2`);
}
