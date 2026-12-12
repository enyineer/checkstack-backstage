import type {
  WidgetLayout,
  WidgetLayoutNode,
} from '@checkstack/backstage-plugin-common';
import { isAllowedWidgetLink } from '@checkstack/backstage-plugin-common';
import { Link, Text } from '@backstage/ui';
import type { ReactNode } from 'react';

import { hasIcon, resolveIcon } from './icons';
import { renderMarkdown } from './markdown';
import {
  BarChart,
  Divider,
  Gauge,
  HeatStrip,
  KeyValueList,
  Sparkline,
  StatusDot,
  TimeSeries,
  ToneBadge,
  WidgetList,
  WidgetTable,
} from './primitives';
import styles from './renderer.module.css';
import {
  isWidgetDataEmpty,
  normalizeBars,
  normalizeHeatCells,
  normalizeListItems,
  normalizeSparkline,
  normalizeTableRows,
  normalizeTimeSeries,
  resolveBinding,
  resolvePath,
  resolveThresholdTone,
  toNumber,
} from './resolve';

/**
 * The BUI-only renderer of the widget layout vocabulary.
 *
 * It walks a validated {@link WidgetLayout} against a widget DTO and renders
 * each node with BUI components (where the vocabulary maps onto one) and the
 * primitives built from BUI tokens (where it does not). There is no
 * `@material-ui/*` or `@mui/*` anywhere: the `no-mui` guard test and the
 * `no-restricted-imports` lint rule enforce it.
 */

export interface WidgetRendererProps {
  layout: WidgetLayout;
  data: Record<string, unknown>;
  /** The reference instant for relative/absolute time formatting. */
  now?: number;
}

const sizeClass = ({ size }: { size?: string }): string | undefined => {
  switch (size) {
    case 'sm':
      return styles.sizeSm;
    case 'md':
      return styles.sizeMd;
    case 'lg':
      return styles.sizeLg;
    case 'xl':
      return styles.sizeXl;
    default:
      return undefined;
  }
};

const alignClass = ({ alignment }: { alignment?: string }): string | undefined => {
  switch (alignment) {
    case 'start':
      return styles.alignStart;
    case 'center':
      return styles.alignCenter;
    case 'end':
      return styles.alignEnd;
    default:
      return undefined;
  }
};

const emphasisClass = ({ emphasis }: { emphasis?: string }): string | undefined => {
  switch (emphasis) {
    case 'subtle':
      return styles.emphasisSubtle;
    case 'strong':
      return styles.emphasisStrong;
    default:
      return undefined;
  }
};

const elementClassName = ({ node }: { node: WidgetLayoutNode }): string => {
  const withProps = node as {
    size?: string;
    alignment?: string;
    emphasis?: string;
  };
  return [
    styles.element,
    sizeClass({ size: withProps.size }),
    alignClass({ alignment: withProps.alignment }),
    emphasisClass({ emphasis: withProps.emphasis }),
  ]
    .filter(Boolean)
    .join(' ');
};

/** Render one widget layout tree. */
export function WidgetRenderer({ layout, data, now }: WidgetRendererProps) {
  const instant = now ?? Date.now();
  const render = (node: WidgetLayoutNode): ReactNode => {
    switch (node.type) {
      case 'stack':
        return (
          <div
            className={styles.stack}
            data-density={node.density}
            data-accent={node.accent}
            data-testid="cs-stack"
          >
            {node.children.map((child, index) => (
              <div key={index}>{render(child)}</div>
            ))}
          </div>
        );
      case 'row':
        return (
          <div
            className={styles.row}
            data-density={node.density}
            data-accent={node.accent}
            data-wrap={String(Boolean(node.wrap))}
            data-testid="cs-row"
          >
            {node.children.map((child, index) => (
              <div key={index}>{render(child)}</div>
            ))}
          </div>
        );
      case 'columns':
        return (
          <div className={styles.columns} data-testid="cs-columns">
            {node.columns.map((column, index) => (
              <div
                className={styles.column}
                key={index}
                style={column.width ? { flexGrow: column.width } : undefined}
              >
                {column.children.map((child, childIndex) => (
                  <div key={childIndex}>{render(child)}</div>
                ))}
              </div>
            ))}
          </div>
        );
      case 'grid':
        return (
          <div
            className={styles.grid}
            data-density={node.density}
            data-accent={node.accent}
            style={{ gridTemplateColumns: `repeat(${node.columns}, minmax(0, 1fr))` }}
            data-testid="cs-grid"
          >
            {node.children.map((child, index) => (
              <div key={index}>{render(child)}</div>
            ))}
          </div>
        );
      case 'section':
        return (
          <section
            className={styles.section}
            data-accent={node.accent}
            data-testid="cs-section"
          >
            <h3 className={styles.sectionTitle}>{node.title}</h3>
            {node.description ? (
              <p className={styles.sectionDescription}>{node.description}</p>
            ) : null}
            {node.children.map((child, index) => (
              <div key={index}>{render(child)}</div>
            ))}
          </section>
        );
      case 'divider':
        return <Divider label={node.label} />;
      case 'stat': {
        const raw = resolvePath({ path: node.value.path, data });
        const tone = resolveThresholdTone({
          value: raw,
          thresholds: node.thresholds,
          fallback: node.tone,
        });
        return (
          <div className={elementClassName({ node })} data-tone={tone}>
            <div className={styles.stat}>
              <span className={styles.statLabel}>{node.label}</span>
              <span className={styles.statValue} data-testid="cs-stat-value">
                {resolveBinding({ binding: node.value, data, now: instant })}
                {node.unit ? <span className={styles.statUnit}>{node.unit}</span> : null}
              </span>
            </div>
          </div>
        );
      }
      case 'bigNumber': {
        const raw = resolvePath({ path: node.value.path, data });
        const tone = resolveThresholdTone({
          value: raw,
          thresholds: node.thresholds,
          fallback: node.tone,
        });
        return (
          <div className={elementClassName({ node })} data-tone={tone}>
            <div className={styles.bigNumber}>
              <span className={styles.bigNumberValue} data-testid="cs-big-number">
                {resolveBinding({ binding: node.value, data, now: instant })}
                {node.unit ? <span className={styles.statUnit}>{node.unit}</span> : null}
              </span>
              {node.label ? (
                <span className={styles.bigNumberLabel}>{node.label}</span>
              ) : null}
            </div>
          </div>
        );
      }
      case 'badge':
        return (
          <div className={elementClassName({ node })}>
            <ToneBadge text={node.text} tone={node.tone} />
          </div>
        );
      case 'statusDot':
        return (
          <div className={elementClassName({ node })}>
            <StatusDot tone={node.tone} label={node.label} />
          </div>
        );
      case 'icon': {
        const Icon = resolveIcon({ name: node.name });
        return (
          <div className={elementClassName({ node })}>
            <span className={styles.icon} data-tone={node.tone} data-testid="cs-icon">
              {Icon && hasIcon({ name: node.name }) ? (
                <Icon size={18} />
              ) : (
                <span className={styles.iconUnknown} aria-hidden="true" />
              )}
            </span>
          </div>
        );
      }
      case 'text':
        return (
          <div className={elementClassName({ node })} data-testid="cs-text">
            <Text className={styles.text}>{renderMarkdown({ markdown: node.markdown })}</Text>
          </div>
        );
      case 'keyValue':
        return (
          <div className={elementClassName({ node })}>
            <KeyValueList
              items={node.items.map(item => ({
                key: item.key,
                value: resolveBinding({ binding: item.value, data, now: instant }),
                tone: item.tone,
              }))}
            />
          </div>
        );
      case 'list': {
        const items = normalizeListItems({
          value: resolvePath({ path: node.items.path, data }),
        }).slice(0, node.maxItems ?? 50);
        return (
          <div className={elementClassName({ node })}>
            <WidgetList items={items} />
          </div>
        );
      }
      case 'table': {
        const rows = normalizeTableRows({
          value: resolvePath({ path: node.rows.path, data }),
        }).slice(0, node.maxRows ?? 50);
        return (
          <div className={elementClassName({ node })}>
            <WidgetTable columns={node.columns} rows={rows} now={instant} />
          </div>
        );
      }
      case 'progress': {
        const value = toNumber({ value: resolvePath({ path: node.value.path, data }) }) ?? 0;
        const max = node.max
          ? toNumber({ value: resolvePath({ path: node.max.path, data }) })
          : undefined;
        const tone = resolveThresholdTone({
          value,
          thresholds: node.thresholds,
          fallback: node.tone,
        });
        return (
          <div className={elementClassName({ node })}>
            <Gauge value={value} max={max} label={node.label} tone={tone} />
          </div>
        );
      }
      case 'sparkline':
        return (
          <div className={elementClassName({ node })}>
            <Sparkline
              values={normalizeSparkline({
                value: resolvePath({ path: node.data.path, data }),
              })}
              tone={node.tone}
            />
          </div>
        );
      case 'timeSeries':
        return (
          <div className={elementClassName({ node })}>
            <TimeSeries
              points={normalizeTimeSeries({
                value: resolvePath({ path: node.data.path, data }),
              })}
              tone={node.tone}
              {...(node.series === undefined ? {} : { series: node.series })}
            />
          </div>
        );
      case 'bar':
        return (
          <div className={elementClassName({ node })}>
            <BarChart
              bars={normalizeBars({ value: resolvePath({ path: node.data.path, data }) })}
            />
          </div>
        );
      case 'heatStrip':
        return (
          <div className={elementClassName({ node })}>
            <HeatStrip
              cells={normalizeHeatCells({
                value: resolvePath({ path: node.data.path, data }),
              })}
              scale={node.scale}
            />
          </div>
        );
      case 'link':
        return (
          <div className={elementClassName({ node })}>
            {isAllowedWidgetLink({ url: node.href }) ? (
              <Link href={node.href}>{node.text}</Link>
            ) : (
              <span>{node.text}</span>
            )}
          </div>
        );
      default:
        return null;
    }
  };

  return <div data-testid="cs-widget">{render(layout.root)}</div>;
}

/** Whether a resolved payload would render an empty widget. */
export function isWidgetEmpty({
  data,
}: {
  data: Record<string, unknown>;
}): boolean {
  return isWidgetDataEmpty({ data });
}
