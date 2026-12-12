import { z } from 'zod';

import { WIDGET_DATA_LIMITS } from './limits';

/**
 * Link safety for the widget vocabulary, mirroring the frozen Checkstack
 * contract (`core/embed-common/src/links.ts`).
 *
 * A widget's link and its DTO `openUrl` are rendered by a host frontend the
 * server does not control, so the server enforces a scheme allow-list. The host
 * re-checks the same allow-list as defence in depth before rendering a link.
 */

/** The URL schemes a widget link may use. */
export const WIDGET_LINK_SCHEMES = ['https:', 'http:', 'mailto:'] as const;
export type WidgetLinkScheme = (typeof WIDGET_LINK_SCHEMES)[number];

/** Parse a URL, returning `undefined` instead of throwing on a malformed one. */
export function parseWidgetUrl({ url }: { url: string }): URL | undefined {
  try {
    return new URL(url);
  } catch {
    return undefined;
  }
}

/** Whether a URL uses an allowed absolute scheme (`https:`, `http:`, `mailto:`). */
export function isAllowedWidgetLink({ url }: { url: string }): boolean {
  const parsed = parseWidgetUrl({ url });
  if (parsed === undefined) return false;
  return (WIDGET_LINK_SCHEMES as readonly string[]).includes(parsed.protocol);
}

/**
 * Whether a value is a safe `openUrl` deep link: an allowed absolute URL or a
 * root-relative path. A protocol-relative URL (`//...`) is rejected, and so is a
 * backslash protocol-relative URL (`/\...`), which browsers normalise to `//`.
 */
export function isAllowedWidgetOpenUrl({ url }: { url: string }): boolean {
  if (url.startsWith('//') || url.startsWith('/\\')) return false;
  if (url.startsWith('/')) return true;
  return isAllowedWidgetLink({ url });
}

/** A widget link (`href`): an absolute URL with an allowed scheme. */
export const widgetLinkUrlSchema = z
  .string()
  .min(1)
  .max(WIDGET_DATA_LIMITS.maxUrlLength)
  .refine(url => isAllowedWidgetLink({ url }), {
    message: 'Link must be an http(s) or mailto URL.',
  });

/** A widget `openUrl` deep link: an allowed absolute URL or a root-relative path. */
export const widgetOpenUrlSchema = z
  .string()
  .min(1)
  .max(WIDGET_DATA_LIMITS.maxUrlLength)
  .refine(url => isAllowedWidgetOpenUrl({ url }), {
    message: 'openUrl must be an http(s)/mailto URL or a root-relative path.',
  });
