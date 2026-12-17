/**
 * Pick the Checkstack image tag the drift suite runs against.
 *
 * Checkstack publishes `ghcr.io/enyineer/checkstack:<version>` for every
 * release, release candidates included (`1.0.0-rc.11`). The suite wants the
 * NEWEST one: the highest `major.minor.patch`, where a stable release outranks
 * its own release candidates and `rc.N` outranks `rc.M` for N > M. Other tags
 * (`latest`, `main`, sha tags, `-beta`) are ignored so a moving tag cannot hide
 * a regression.
 */

const TAG = /^(\d+)\.(\d+)\.(\d+)(?:-rc\.(\d+))?$/;

interface ParsedTag {
  tag: string;
  numbers: [number, number, number];
  /** Release candidate number, or `Infinity` for a stable release. */
  rc: number;
}

function parseTag({ tag }: { tag: string }): ParsedTag | undefined {
  const match = TAG.exec(tag);
  if (!match) return undefined;
  return {
    tag,
    numbers: [Number(match[1]), Number(match[2]), Number(match[3])],
    rc: match[4] === undefined ? Number.POSITIVE_INFINITY : Number(match[4]),
  };
}

function compare({ a, b }: { a: ParsedTag; b: ParsedTag }): number {
  for (let index = 0; index < 3; index += 1) {
    const difference = a.numbers[index]! - b.numbers[index]!;
    if (difference !== 0) return difference;
  }
  if (a.rc === b.rc) return 0;
  return a.rc > b.rc ? 1 : -1;
}

/** The newest release or release-candidate tag, or undefined when there is none. */
export function newestReleaseTag({ tags }: { tags: readonly string[] }): string | undefined {
  const parsed = tags
    .map(tag => parseTag({ tag }))
    .filter((tag): tag is ParsedTag => tag !== undefined);
  if (parsed.length === 0) return undefined;
  return parsed.reduce((best, next) => (compare({ a: next, b: best }) > 0 ? next : best)).tag;
}
