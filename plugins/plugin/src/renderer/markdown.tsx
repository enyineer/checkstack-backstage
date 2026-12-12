import { isAllowedWidgetLink } from '@checkstack/backstage-plugin-common';
import { Link } from '@backstage/ui';
import type { ReactNode } from 'react';

/**
 * A tiny, safe markdown renderer for the `text` element.
 *
 * The vocabulary says a `text` element carries "sanitised markdown (no raw
 * HTML)". This renderer never interprets HTML: it only recognises a small,
 * fixed inline subset (bold, italic, inline code and links with an allowed URL
 * scheme) and renders everything else as text nodes, so a malicious payload
 * cannot inject markup or a `javascript:` link.
 */

const INLINE =
  /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|__([^_]+)__|`([^`]+)`|\*([^*]+)\*|_([^_]+)_/g;

const renderInline = ({ text }: { text: string }): ReactNode[] => {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;
  for (const match of text.matchAll(INLINE)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      nodes.push(text.slice(lastIndex, index));
    }
    const [full, linkText, linkHref, bold, boldAlt, code, italic, italicAlt] = match;
    if (linkText !== undefined && linkHref !== undefined) {
      nodes.push(
        isAllowedWidgetLink({ url: linkHref }) ? (
          <Link key={key} href={linkHref}>
            {linkText}
          </Link>
        ) : (
          <span key={key}>{linkText}</span>
        ),
      );
    } else if (bold !== undefined || boldAlt !== undefined) {
      nodes.push(<strong key={key}>{bold ?? boldAlt}</strong>);
    } else if (code !== undefined) {
      nodes.push(<code key={key}>{code}</code>);
    } else if (italic !== undefined || italicAlt !== undefined) {
      nodes.push(<em key={key}>{italic ?? italicAlt}</em>);
    } else {
      nodes.push(full);
    }
    lastIndex = index + full.length;
    key += 1;
  }
  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
};

/** Render sanitised markdown as React nodes. */
export function renderMarkdown({ markdown }: { markdown: string }): ReactNode {
  const lines = markdown.split('\n');
  const blocks: ReactNode[] = [];
  lines.forEach((line, index) => {
    if (index > 0) blocks.push(<br key={`br-${index}`} />);
    blocks.push(...renderInline({ text: line }));
  });
  return blocks;
}
