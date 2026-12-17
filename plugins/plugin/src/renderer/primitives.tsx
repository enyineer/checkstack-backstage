import { isAllowedWidgetLink, type WidgetFormat, type WidgetTone } from '@checkstack/backstage-plugin-common';
import { Link } from '@backstage/ui';
import type { ReactNode } from 'react';

import './tokens.module.css';
import { formatValue } from './resolve';
import type {
  ResolvedBar,
  ResolvedCell,
  ResolvedListItem,
  ResolvedPoint,
} from './resolve';
import styles from './primitives.module.css';

/**
 * The primitives the widget vocabulary needs that BUI does not ship: a status
 * dot, a divider, a key/value list, a gauge, a sparkline, a time series, a bar
 * chart and a heat strip. Each is built from BUI tokens (never a colour
 * literal), so it follows the host theme in light and dark. Where BUI DOES ship
 * a primitive the renderer uses it directly (`Badge`, `Link`, `Text`, `Card`,
 * `Skeleton`, `Alert`).
 */

/** A tone-aware inline badge (BUI's Badge has no tone). */
export function ToneBadge({
  text,
  tone,
}: {
  text: string;
  tone?: WidgetTone;
}) {
  return (
    <span className={styles.badge} data-tone={tone ?? 'neutral'} data-testid="cs-badge">
      {text}
    </span>
  );
}

/** A status dot with an accessible label (never colour-only). */
export function StatusDot({
  tone,
  label,
}: {
  tone: WidgetTone;
  label?: string;
}) {
  return (
    <span
      className={styles.statusDot}
      data-tone={tone}
      data-testid="cs-status-dot"
      role="status"
      aria-label={label ?? tone}
    >
      <span className={styles.statusDotGlyph} aria-hidden="true" />
      {label ? <span>{label}</span> : null}
    </span>
  );
}

/** A horizontal divider with an optional label. */
export function Divider({ label }: { label?: string }) {
  return (
    <div className={styles.divider} data-testid="cs-divider">
      <span className={styles.dividerRule} aria-hidden="true" />
      {label ? <span className={styles.dividerLabel}>{label}</span> : null}
      {label ? <span className={styles.dividerRule} aria-hidden="true" /> : null}
    </div>
  );
}

/** A key/value list. */
export function KeyValueList({
  items,
}: {
  items: Array<{ key: string; value: string; tone?: WidgetTone }>;
}) {
  return (
    <dl className={styles.keyValue} data-testid="cs-key-value">
      {items.map((item, index) => (
        <div className={styles.keyValueRow} key={`${item.key}-${index}`}>
          <dt className={styles.keyValueKey}>{item.key}</dt>
          <dd
            className={styles.keyValueValue}
            data-tone={item.tone}
            style={{ margin: 0 }}
          >
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A progress / gauge bar. */
export function Gauge({
  value,
  max,
  label,
  tone,
  valueText,
}: {
  value: number;
  max?: number;
  label?: string;
  tone?: WidgetTone;
  valueText?: string;
}) {
  const effectiveMax = max && max > 0 ? max : 100;
  const ratio = Math.max(0, Math.min(1, value / effectiveMax));
  return (
    <div className={styles.gauge} data-tone={tone} data-testid="cs-gauge">
      {label || valueText ? (
        <div className={styles.gaugeHeader}>
          {label ? <span>{label}</span> : <span />}
          {valueText ? <span>{valueText}</span> : null}
        </div>
      ) : null}
      <div
        className={styles.gaugeTrack}
        role="progressbar"
        aria-valuenow={Math.round(ratio * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label ?? 'progress'}
      >
        <div
          className={styles.gaugeFill}
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
    </div>
  );
}

const buildPolyline = ({ values, width, height }: { values: number[]; width: number; height: number }): string => {
  if (values.length === 0) return '';
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = values.length > 1 ? width / (values.length - 1) : width;
  return values
    .map((value, index) => {
      const x = values.length > 1 ? index * step : width / 2;
      const y = height - ((value - min) / span) * height;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');
};

/** An inline sparkline. */
export function Sparkline({
  values,
  tone,
  width = 160,
  height = 40,
}: {
  values: number[];
  tone?: WidgetTone;
  width?: number;
  height?: number;
}) {
  if (values.length === 0) {
    return <span className={styles.chartEmpty}>No data you can see</span>;
  }
  const points = buildPolyline({ values, width, height });
  return (
    <svg
      className={styles.chart}
      data-tone={tone ?? 'info'}
      data-testid="cs-sparkline"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label="sparkline"
    >
      <polyline className={styles.chartStroke} points={points} />
    </svg>
  );
}

/** A time-series line chart with min/max, a last value and an accessible summary. */
export function TimeSeries({
  points,
  tone,
  label,
  series,
  unit,
  width = 320,
  height = 80,
}: {
  points: ResolvedPoint[];
  tone?: WidgetTone;
  label?: string;
  series?: Array<{ key: string; label: string; tone?: WidgetTone }>;
  unit?: string;
  width?: number;
  height?: number;
}) {
  if (points.length === 0) {
    return <span className={styles.chartEmpty}>No data you can see</span>;
  }
  const values = points.map(point => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const last = values[values.length - 1];
  const withUnit = (value: number) => `${value}${unit ? ` ${unit}` : ''}`;
  const summary = `${label ?? 'Time series'}: ${points.length} points, min ${withUnit(
    min,
  )}, max ${withUnit(max)}, last ${withUnit(last)}`;
  const seriesNames = (series ?? []).map(entry => entry.label).join(', ');
  const line = buildPolyline({ values, width, height });
  return (
    <figure className={styles.chartFigure} data-testid="cs-time-series">
      <div className={styles.chartHead}>
        <span className={styles.chartCaption}>{label ?? 'Time series'}</span>
        {seriesNames ? (
          <span className={styles.chartSeries}>{seriesNames}</span>
        ) : null}
        <span className={styles.chartLast}>last {withUnit(last)}</span>
      </div>
      <div className={styles.chartFrame}>
        <span className={styles.chartTick} aria-hidden="true">
          {withUnit(max)}
        </span>
        <span className={styles.chartTick} aria-hidden="true">
          {withUnit(min)}
        </span>
        <svg
          className={styles.chart}
          data-tone={tone ?? 'info'}
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={summary}
        >
          <line
            className={styles.chartAxis}
            x1={0}
            y1={height}
            x2={width}
            y2={height}
          />
          <polyline className={styles.chartStroke} points={line} />
        </svg>
      </div>
    </figure>
  );
}

/** A horizontal bar chart. */
export function BarChart({ bars }: { bars: ResolvedBar[] }) {
  if (bars.length === 0) {
    return <span className={styles.chartEmpty}>No data you can see</span>;
  }
  const max = Math.max(...bars.map(bar => bar.value), 1);
  return (
    <div className={styles.bars} data-testid="cs-bar-chart">
      {bars.map((bar, index) => (
        <div className={styles.barRow} key={`${bar.label}-${index}`}>
          <span className={styles.barLabel}>{bar.label}</span>
          <span className={styles.barTrack} data-tone={bar.tone}>
            <span
              className={styles.barFill}
              style={{ width: `${Math.max(0, Math.min(1, bar.value / max)) * 100}%` }}
            />
          </span>
          <span className={styles.barValue}>{bar.value}</span>
        </div>
      ))}
    </div>
  );
}

const pickScaleTone = ({
  value,
  values,
  scale,
}: {
  value: number;
  values: number[];
  scale: WidgetTone[];
}): WidgetTone => {
  if (values.length === 0) return scale[0];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const ratio = span === 0 ? 0 : (value - min) / span;
  const index = Math.round(ratio * (scale.length - 1));
  return scale[Math.max(0, Math.min(scale.length - 1, index))];
};

/** A heat strip: one cell per value, coloured along the tone scale. */
export function HeatStrip({
  cells,
  scale,
}: {
  cells: ResolvedCell[];
  scale?: WidgetTone[];
}) {
  if (cells.length === 0) {
    return <span className={styles.chartEmpty}>No data you can see</span>;
  }
  const effectiveScale: WidgetTone[] = scale ?? ['success', 'warning', 'danger'];
  const values = cells.map(cell => cell.value);
  return (
    <div data-testid="cs-heat-strip">
      <div className={styles.heatStrip}>
        {cells.map((cell, index) => (
          <span
            key={`${cell.label}-${index}`}
            className={styles.heatCell}
            data-tone={pickScaleTone({ value: cell.value, values, scale: effectiveScale })}
            title={`${cell.label}: ${cell.value}`}
          />
        ))}
      </div>
      <div className={styles.heatLegend}>
        <span>{cells[0]?.label}</span>
        <span>{cells[cells.length - 1]?.label}</span>
      </div>
    </div>
  );
}

/** A list of rows, each optionally toned and linked. */
export function WidgetList({ items }: { items: ResolvedListItem[] }) {
  if (items.length === 0) {
    return <span className={styles.chartEmpty}>No items you can see</span>;
  }
  return (
    <ul className={styles.list} data-testid="cs-list">
      {items.map((item, index) => (
        <li className={styles.listRow} key={`${item.title}-${index}`} data-tone={item.tone}>
          {item.badge ? (
            <ToneBadge text={item.badge} tone={item.tone} />
          ) : (
            <span className={styles.listDot} aria-hidden="true" />
          )}
          <span className={styles.listBody}>
            <span className={styles.listTitle}>{item.title}</span>
            {item.subtitle ? (
              <span className={styles.listSubtitle}>{item.subtitle}</span>
            ) : null}
          </span>
          {item.href && isAllowedWidgetLink({ url: item.href }) ? (
            <Link href={item.href} className={styles.listLink}>
              Open
            </Link>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

const renderCell = ({ value }: { value: unknown }): ReactNode => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return '';
  return String(value);
};

/** A simple two-dimensional table driven by the widget's own column list. */
export function WidgetTable({
  columns,
  rows,
  now,
}: {
  columns: Array<{
    key: string;
    label: string;
    format?: string;
    alignment?: 'start' | 'center' | 'end';
  }>;
  rows: Array<Record<string, unknown>>;
  /** The reference instant for relative/absolute time columns. */
  now?: number;
}) {
  if (rows.length === 0) {
    return <span className={styles.chartEmpty}>No rows you can see</span>;
  }
  const instant = now ?? Date.now();
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table} data-testid="cs-table">
        <thead>
          <tr>
            {columns.map(column => (
              <th key={column.key} style={{ textAlign: column.alignment ?? 'start' }}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {columns.map(column => {
                const cell = row[column.key];
                const text = column.format
                  ? formatValue({
                      value: cell,
                      format: column.format as WidgetFormat,
                      now: instant,
                    }) ?? renderCell({ value: cell })
                  : renderCell({ value: cell });
                return (
                  <td key={column.key} style={{ textAlign: column.alignment ?? 'start' }}>
                    {text}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
