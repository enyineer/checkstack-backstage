/**
 * Hard bounds of the widget contracts, mirroring the frozen Checkstack
 * contract (`core/embed-common/src/limits.ts`).
 *
 * A widget layout and its resolved DTO cross a HOST boundary (they are served
 * as JSON to a non-Checkstack frontend such as Backstage), so every string,
 * array and nesting depth has a ceiling, checked by the schema and by
 * {@link measureWidgetLayout}. Kept in its own module so `layout.ts` and
 * `links.ts` do not import each other (which would be a cycle).
 */

/** The version of the widget layout vocabulary this package understands. */
export const WIDGET_LAYOUT_VERSION = 1;

/** Size ceilings of the widget DTO envelope and the data it carries. */
export const WIDGET_DATA_LIMITS = {
  maxIdLength: 128,
  maxTextLength: 2000,
  maxMarkdownLength: 8000,
  maxUrlLength: 2048,
  maxLabelLength: 200,
  maxArrayItems: 100,
  maxPathLength: 256,
} as const;

/** Structural ceilings of a widget layout tree. */
export const WIDGET_LAYOUT_LIMITS = {
  maxDepth: 8,
  maxNodes: 250,
  maxChildren: 50,
  maxColumns: 12,
} as const;

/** One layout node, in the loose shape {@link measureWidgetLayout} walks. */
export interface MeasurableLayoutNode {
  readonly type?: string;
  readonly children?: unknown;
  readonly columns?: unknown;
}

/** The measured size of a layout tree. */
export interface WidgetLayoutSize {
  nodes: number;
  depth: number;
}

/**
 * Count the nodes and the depth of a layout tree. Pure and defensive: it never
 * trusts the input shape, so it is safe to call on unvalidated host input.
 */
export function measureWidgetLayout({
  node,
}: {
  node: MeasurableLayoutNode;
}): WidgetLayoutSize {
  let nodes = 0;
  let maxDepth = 0;
  const asNode = (value: unknown): MeasurableLayoutNode | undefined =>
    typeof value === 'object' && value !== null
      ? (value as MeasurableLayoutNode)
      : undefined;
  const asNodes = (value: unknown): MeasurableLayoutNode[] =>
    Array.isArray(value)
      ? value
          .map(child => asNode(child))
          .filter((child): child is MeasurableLayoutNode => child !== undefined)
      : [];
  const visit = (current: MeasurableLayoutNode, depth: number): void => {
    nodes += 1;
    if (depth > maxDepth) maxDepth = depth;
    const children: MeasurableLayoutNode[] = [
      ...asNodes(current.children),
      ...asNodes(current.columns).flatMap(column => asNodes(column.children)),
    ];
    for (const child of children) visit(child, depth + 1);
  };
  visit(node, 1);
  return { nodes, depth: maxDepth };
}
