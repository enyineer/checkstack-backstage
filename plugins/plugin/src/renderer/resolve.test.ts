import {
  formatAbsoluteTime,
  formatBytes,
  formatDuration,
  formatRelativeTime,
  formatValue,
  isWidgetDataEmpty,
  normalizeBars,
  normalizeHeatCells,
  normalizeListItems,
  normalizeSparkline,
  normalizeTableRows,
  normalizeTimeSeries,
  parseBindingPath,
  resolveBinding,
  resolvePath,
  resolveThresholdTone,
  toArray,
  toNumber,
} from './resolve';

const NOW = Date.parse('2026-12-11T22:00:00.000Z');

describe('binding paths', () => {
  it('parses dotted and indexed paths', () => {
    expect(parseBindingPath({ path: 'a.b' })).toEqual(['a', 'b']);
    expect(parseBindingPath({ path: 'problems[0].severity' })).toEqual([
      'problems',
      0,
      'severity',
    ]);
    expect(parseBindingPath({ path: 'a[0][1].b' })).toEqual(['a', 0, 1, 'b']);
  });

  it('walks a path and returns undefined for a miss', () => {
    const data = { problems: [{ severity: 'critical' }], health: { ok: 3 } };
    expect(resolvePath({ path: 'problems[0].severity', data })).toBe('critical');
    expect(resolvePath({ path: 'health.ok', data })).toBe(3);
    expect(resolvePath({ path: 'problems[9].severity', data })).toBeUndefined();
    expect(resolvePath({ path: 'health.missing.deep', data })).toBeUndefined();
  });
});

describe('formatting', () => {
  it('formats numbers and raw values', () => {
    expect(formatValue({ value: 1234.567, format: 'number', now: NOW })).toBe('1,234.57');
    expect(formatValue({ value: 'Degraded', format: 'raw', now: NOW })).toBe('Degraded');
    expect(formatValue({ value: undefined, format: 'raw', now: NOW })).toBeUndefined();
    expect(formatValue({ value: { a: 1 }, format: 'raw', now: NOW })).toBeUndefined();
  });

  it('accepts both a fraction and an already-percent value', () => {
    expect(formatValue({ value: 0.9982, format: 'percent', now: NOW })).toBe('99.82%');
    expect(formatValue({ value: 41, format: 'percent', now: NOW })).toBe('41%');
  });

  it('formats bytes and durations', () => {
    expect(formatBytes({ value: 2048 })).toBe('2 KB');
    expect(formatBytes({ value: 1536 })).toBe('1.5 KB');
    expect(formatDuration({ seconds: 90 })).toBe('1.5 m');
    expect(formatDuration({ seconds: 0.5 })).toBe('500 ms');
  });

  it('formats the one relative time format', () => {
    expect(formatRelativeTime({ value: '2026-12-11T21:59:30.000Z', now: NOW })).toBe(
      '30 s ago',
    );
    expect(formatRelativeTime({ value: '2026-12-11T21:48:00.000Z', now: NOW })).toBe(
      '12 m ago',
    );
    expect(formatRelativeTime({ value: '2026-12-11T19:00:00.000Z', now: NOW })).toBe(
      '3 h ago',
    );
    expect(formatRelativeTime({ value: '2026-12-11T22:05:00.000Z', now: NOW })).toBe(
      'in 5 m',
    );
    expect(formatRelativeTime({ value: 'nonsense', now: NOW })).toBeUndefined();
  });

  it('formats absolute time as a weekday plus time', () => {
    expect(formatAbsoluteTime({ value: '2026-12-11T22:00:00.000Z', now: NOW })).toBe(
      'Fri 22:00',
    );
  });
});

describe('bindings and thresholds', () => {
  it('resolves a binding and falls back', () => {
    const data = { slo: { availability: 0.9982 } };
    expect(
      resolveBinding({
        binding: { path: 'slo.availability', format: 'percent' },
        data,
        now: NOW,
      }),
    ).toBe('99.82%');
    expect(
      resolveBinding({
        binding: { path: 'slo.missing', fallback: 'Unknown' },
        data,
        now: NOW,
      }),
    ).toBe('Unknown');
  });

  it('picks the first matching threshold rule', () => {
    expect(
      resolveThresholdTone({
        value: 2,
        thresholds: [
          { op: 'lt', value: 3, tone: 'danger' },
          { op: 'lt', value: 5, tone: 'warning' },
        ],
        fallback: 'success',
      }),
    ).toBe('danger');
    expect(
      resolveThresholdTone({
        value: 4,
        thresholds: [{ op: 'lt', value: 3, tone: 'danger' }],
        fallback: 'success',
      }),
    ).toBe('success');
    expect(resolveThresholdTone({ value: 'x', thresholds: [], fallback: 'info' })).toBe(
      'info',
    );
  });
});

describe('normalisers', () => {
  it('normalises a sparkline', () => {
    expect(normalizeSparkline({ value: [1, '2', 'x', 3] })).toEqual([1, 2, 3]);
    expect(normalizeSparkline({ value: 'nope' })).toEqual([]);
  });

  it('normalises time series points', () => {
    expect(
      normalizeTimeSeries({
        value: [{ at: '2026-12-11T22:00:00Z', value: 5 }, { at: 'x', value: 'nope' }],
      }),
    ).toEqual([{ at: '2026-12-11T22:00:00Z', value: 5 }]);
  });

  it('normalises bars, heat cells, list items and table rows', () => {
    expect(normalizeBars({ value: [{ label: 'critical', value: 2, tone: 'danger' }] })).toEqual(
      [{ label: 'critical', value: 2, tone: 'danger' }],
    );
    expect(normalizeHeatCells({ value: [{ label: 'd1', value: 99 }] })).toEqual([
      { label: 'd1', value: 99 },
    ]);
    expect(
      normalizeListItems({ value: [{ title: 'p95 latency', subtitle: '12 min ago' }] }),
    ).toEqual([{ title: 'p95 latency', subtitle: '12 min ago' }]);
    expect(normalizeTableRows({ value: [{ a: 1 }, 'x'] })).toEqual([{ a: 1 }]);
  });

  it('coerces values and arrays defensively', () => {
    expect(toNumber({ value: '4.5' })).toBe(4.5);
    expect(toNumber({ value: 'x' })).toBeUndefined();
    expect(toArray({ value: [1] })).toEqual([1]);
    expect(toArray({ value: 1 })).toEqual([]);
  });

  it('reads a non-empty list item badge, ignoring an empty one', () => {
    expect(
      normalizeListItems({
        value: [
          {
            title: 'Checkout flow',
            badge: 'Down',
            subtitle: 'HTTP 500',
            tone: 'danger',
          },
        ],
      }),
    ).toEqual([
      {
        title: 'Checkout flow',
        badge: 'Down',
        subtitle: 'HTTP 500',
        tone: 'danger',
      },
    ]);
    expect(normalizeListItems({ value: [{ title: 'Search', badge: '' }] })).toEqual([
      { title: 'Search' },
    ]);
  });
});

describe('empty detection', () => {
  it('treats empty strings, empty arrays and nulls as empty', () => {
    expect(isWidgetDataEmpty({ data: { problems: [], checks: [] } })).toBe(true);
    expect(isWidgetDataEmpty({ data: { text: '  ' } })).toBe(true);
    expect(isWidgetDataEmpty({ data: { count: 0 } })).toBe(false);
    expect(isWidgetDataEmpty({ data: { problems: [{ id: 1 }] } })).toBe(false);
  });

  it('checks only the named keys when given', () => {
    expect(
      isWidgetDataEmpty({ data: { problems: [], unrelated: 'x' }, keys: ['problems'] }),
    ).toBe(true);
  });

  it('treats a payload with no fields at all as non-empty (a static widget renders)', () => {
    expect(isWidgetDataEmpty({ data: {} })).toBe(false);
  });
});
