import type {
  DataBinding,
  ThresholdTone,
  WidgetFormat,
  WidgetTone,
} from '@checkstack/backstage-plugin-common';

/**
 * Pure resolution of the widget layout vocabulary against a widget DTO.
 *
 * The server resolves the data and bounds it; the host still has to walk a
 * binding path, format the value and pick a tone from the threshold rules. All
 * of that lives here as pure functions so it can be tested without a DOM, and
 * so the renderer components stay presentational.
 */

/** One resolved chart point. */
export interface ResolvedPoint {
  at: string;
  value: number;
}

/** One resolved bar. */
export interface ResolvedBar {
  label: string;
  value: number;
  tone?: WidgetTone;
}

/** One resolved heat-strip cell. */
export interface ResolvedCell {
  label: string;
  value: number;
}

/** One resolved list row. */
export interface ResolvedListItem {
  title: string;
  subtitle?: string;
  badge?: string;
  tone?: WidgetTone;
  href?: string;
}

const PATH_TOKEN = /([^.[\]]+)|\[(\d+)\]/g;

/** Split a binding path into accessor tokens (`a.b[0].c`). */
export function parseBindingPath({ path }: { path: string }): Array<string | number> {
  const tokens: Array<string | number> = [];
  for (const match of path.matchAll(PATH_TOKEN)) {
    if (match[1] !== undefined) {
      tokens.push(match[1]);
    } else if (match[2] !== undefined) {
      tokens.push(Number(match[2]));
    }
  }
  return tokens;
}

/** Walk a binding path into the widget DTO. Returns `undefined` when absent. */
export function resolvePath({
  path,
  data,
}: {
  path: string;
  data: Record<string, unknown>;
}): unknown {
  let current: unknown = data;
  for (const token of parseBindingPath({ path })) {
    if (current === null || current === undefined) return undefined;
    if (typeof token === 'number') {
      if (!Array.isArray(current)) return undefined;
      current = current[token];
    } else {
      if (typeof current !== 'object') return undefined;
      current = (current as Record<string, unknown>)[token];
    }
  }
  return current;
}

/** Coerce a value to a finite number, or `undefined`. */
export function toNumber({ value }: { value: unknown }): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

/** Coerce a value to an array, or an empty array. */
export function toArray({ value }: { value: unknown }): unknown[] {
  return Array.isArray(value) ? value : [];
}

const DURATION_UNITS: Array<{ seconds: number; suffix: string }> = [
  { seconds: 86400, suffix: 'd' },
  { seconds: 3600, suffix: 'h' },
  { seconds: 60, suffix: 'm' },
  { seconds: 1, suffix: 's' },
];

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];

const roundTo = ({ value, digits }: { value: number; digits: number }): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/** Render a byte count in a compact, human-readable form. */
export function formatBytes({ value }: { value: number }): string {
  let remaining = Math.abs(value);
  let unit = 0;
  while (remaining >= 1024 && unit < BYTE_UNITS.length - 1) {
    remaining /= 1024;
    unit += 1;
  }
  const sign = value < 0 ? '-' : '';
  return `${sign}${roundTo({ value: remaining, digits: 1 })} ${BYTE_UNITS[unit]}`;
}

/** Render a duration given in seconds, e.g. `1 h`, `30 s`, `2 d`. */
export function formatDuration({ seconds }: { seconds: number }): string {
  const sign = seconds < 0 ? '-' : '';
  const absolute = Math.abs(seconds);
  if (absolute < 1) return `${sign}${roundTo({ value: absolute * 1000, digits: 0 })} ms`;
  for (const unit of DURATION_UNITS) {
    if (absolute >= unit.seconds) {
      return `${sign}${roundTo({ value: absolute / unit.seconds, digits: 1 })} ${unit.suffix}`;
    }
  }
  return `${sign}0 s`;
}

const parseInstant = ({ value }: { value: unknown }): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
};

/**
 * Render a timestamp relative to `now` (`30 s ago`, `12 min ago`, `in 5 min`).
 * The single time format of every Checkstack surface: never a locale-dependent
 * format for freshness.
 */
export function formatRelativeTime({
  value,
  now,
}: {
  value: unknown;
  now: number;
}): string | undefined {
  const instant = parseInstant({ value });
  if (instant === undefined) return undefined;
  const deltaSeconds = Math.round((now - instant) / 1000);
  const magnitude = formatDuration({ seconds: Math.abs(deltaSeconds) });
  return deltaSeconds >= 0 ? `${magnitude} ago` : `in ${magnitude}`;
}

/**
 * Render an absolute timestamp as `Thu 22:00` within a week, otherwise
 * `Dec 11, 22:00`. The single absolute time format of the surfaces.
 */
export function formatAbsoluteTime({
  value,
  now,
}: {
  value: unknown;
  now: number;
}): string | undefined {
  const instant = parseInstant({ value });
  if (instant === undefined) return undefined;
  const date = new Date(instant);
  const sameWeek = Math.abs(now - instant) < 7 * 86400 * 1000;
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    ...(sameWeek
      ? { weekday: 'short' }
      : { month: 'short', day: 'numeric' }),
  });
  const parts = formatter.formatToParts(date);
  const lookup = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find(part => part.type === type)?.value ?? '';
  const day = sameWeek
    ? lookup('weekday')
    : `${lookup('month')} ${lookup('day')}`;
  return `${day} ${lookup('hour')}:${lookup('minute')}`;
}

/**
 * Format a bound value.
 *
 * `percent` follows the frozen contract loosely: a value in `0..1` is a
 * fraction (rendered `99.82%`), a value above `1` is already a percentage
 * (rendered `41%`). Both shapes appear in the mockups, so the host accepts
 * both rather than guessing wrong.
 */
export function formatValue({
  value,
  format,
  now,
}: {
  value: unknown;
  format?: WidgetFormat;
  now: number;
}): string | undefined {
  const effective = format ?? 'raw';
  switch (effective) {
    case 'raw': {
      if (value === null || value === undefined) return undefined;
      if (typeof value === 'object') return undefined;
      return String(value);
    }
    case 'number': {
      const numeric = toNumber({ value });
      if (numeric === undefined) return undefined;
      return new Intl.NumberFormat('en-US', {
        maximumFractionDigits: 2,
      }).format(numeric);
    }
    case 'percent': {
      const numeric = toNumber({ value });
      if (numeric === undefined) return undefined;
      if (Math.abs(numeric) <= 1) {
        return new Intl.NumberFormat('en-US', {
          style: 'percent',
          maximumFractionDigits: 2,
        }).format(numeric);
      }
      return `${new Intl.NumberFormat('en-US', {
        maximumFractionDigits: 2,
      }).format(numeric)}%`;
    }
    case 'bytes': {
      const numeric = toNumber({ value });
      if (numeric === undefined) return undefined;
      return formatBytes({ value: numeric });
    }
    case 'duration': {
      const numeric = toNumber({ value });
      if (numeric === undefined) return undefined;
      return formatDuration({ seconds: numeric });
    }
    case 'relative-time':
      return formatRelativeTime({ value, now });
    case 'absolute-time':
      return formatAbsoluteTime({ value, now });
    default:
      return undefined;
  }
}

/** Resolve a binding to its rendered string, honouring the fallback text. */
export function resolveBinding({
  binding,
  data,
  now,
}: {
  binding: DataBinding;
  data: Record<string, unknown>;
  now: number;
}): string {
  const raw = resolvePath({ path: binding.path, data });
  const formatted = formatValue({ value: raw, format: binding.format, now });
  if (formatted === undefined || formatted === '') {
    return binding.fallback ?? '';
  }
  return formatted;
}

const compare = ({
  value,
  op,
  target,
}: {
  value: number;
  op: ThresholdTone[number]['op'];
  target: number;
}): boolean => {
  switch (op) {
    case 'lt':
      return value < target;
    case 'lte':
      return value <= target;
    case 'gt':
      return value > target;
    case 'gte':
      return value >= target;
    case 'eq':
      return value === target;
    case 'neq':
      return value !== target;
    default:
      return false;
  }
};

/**
 * Pick the tone from the first matching threshold rule, else the element's own
 * tone. An empty or non-numeric binding leaves the fallback in effect.
 */
export function resolveThresholdTone({
  value,
  thresholds,
  fallback,
}: {
  value: unknown;
  thresholds?: ThresholdTone;
  fallback?: WidgetTone;
}): WidgetTone | undefined {
  if (!thresholds || thresholds.length === 0) return fallback;
  const numeric = toNumber({ value });
  if (numeric === undefined) return fallback;
  for (const rule of thresholds) {
    if (compare({ value: numeric, op: rule.op, target: rule.value })) {
      return rule.tone;
    }
  }
  return fallback;
}

/** Normalise a binding result into a list of finite numbers (sparkline). */
export function normalizeSparkline({ value }: { value: unknown }): number[] {
  return toArray({ value })
    .map(entry => toNumber({ value: entry }))
    .filter((entry): entry is number => entry !== undefined);
}

/** Normalise a binding result into time-series points. */
export function normalizeTimeSeries({ value }: { value: unknown }): ResolvedPoint[] {
  const points: ResolvedPoint[] = [];
  for (const entry of toArray({ value })) {
    if (typeof entry === 'number' && Number.isFinite(entry)) {
      points.push({ at: String(points.length), value: entry });
      continue;
    }
    if (typeof entry === 'object' && entry !== null) {
      const record = entry as Record<string, unknown>;
      const numeric = toNumber({ value: record.value });
      const at = record.at ?? record.time ?? record.timestamp;
      if (numeric !== undefined && at !== undefined) {
        points.push({ at: String(at), value: numeric });
      }
    }
  }
  return points;
}

/** Normalise a binding result into bars. */
export function normalizeBars({ value }: { value: unknown }): ResolvedBar[] {
  const bars: ResolvedBar[] = [];
  for (const entry of toArray({ value })) {
    if (typeof entry === 'object' && entry !== null) {
      const record = entry as Record<string, unknown>;
      const numeric = toNumber({ value: record.value });
      const label = record.label ?? record.name ?? record.key;
      if (numeric !== undefined && label !== undefined) {
        const tone = typeof record.tone === 'string' ? (record.tone as WidgetTone) : undefined;
        bars.push({ label: String(label), value: numeric, tone });
      }
    }
  }
  return bars;
}

/** Normalise a binding result into heat-strip cells. */
export function normalizeHeatCells({ value }: { value: unknown }): ResolvedCell[] {
  const cells: ResolvedCell[] = [];
  for (const entry of toArray({ value })) {
    if (typeof entry === 'number' && Number.isFinite(entry)) {
      cells.push({ label: String(cells.length), value: entry });
      continue;
    }
    if (typeof entry === 'object' && entry !== null) {
      const record = entry as Record<string, unknown>;
      const numeric = toNumber({ value: record.value });
      const label = record.label ?? record.name ?? record.key;
      if (numeric !== undefined && label !== undefined) {
        cells.push({ label: String(label), value: numeric });
      }
    }
  }
  return cells;
}

/** Normalise a binding result into list rows. */
export function normalizeListItems({ value }: { value: unknown }): ResolvedListItem[] {
  const items: ResolvedListItem[] = [];
  for (const entry of toArray({ value })) {
    if (typeof entry === 'object' && entry !== null) {
      const record = entry as Record<string, unknown>;
      const title = record.title ?? record.label ?? record.name;
      if (title === undefined) continue;
      const tone = typeof record.tone === 'string' ? (record.tone as WidgetTone) : undefined;
      const subtitle =
        record.subtitle === undefined ? undefined : String(record.subtitle);
      const badge =
        typeof record.badge === 'string' && record.badge !== ''
          ? record.badge
          : undefined;
      const href = typeof record.href === 'string' ? record.href : undefined;
      items.push({ title: String(title), subtitle, badge, tone, href });
    }
  }
  return items;
}

/** Normalise a binding result into table rows. */
export function normalizeTableRows({
  value,
}: {
  value: unknown;
}): Array<Record<string, unknown>> {
  return toArray({ value }).filter(
    (entry): entry is Record<string, unknown> =>
      typeof entry === 'object' && entry !== null,
  );
}

/** Whether a resolved widget payload has nothing to show. */
export function isWidgetDataEmpty({
  data,
  keys,
}: {
  data: Record<string, unknown>;
  keys?: string[];
}): boolean {
  const values = keys ? keys.map(key => data[key]) : Object.values(data);
  // A widget that carries no data fields at all (a purely static layout) is not
  // "empty": there is nothing missing, so it renders.
  if (values.length === 0) return false;
  return values.every(value => {
    if (value === undefined || value === null) return true;
    if (Array.isArray(value)) return value.length === 0;
    if (typeof value === 'string') return value.trim() === '';
    return false;
  });
}
