/**
 * Resolve a Checkstack deep link against the configured Checkstack base URL.
 *
 * Checkstack serves a widget's `openUrl` as an absolute URL or as a path
 * (`/systems/<id>`). A path is meaningless in Backstage (it would open a
 * Backstage page), so it is joined to `checkstack.baseUrl`.
 */
export function resolveCheckstackUrl({
  baseUrl,
  url,
}: {
  baseUrl: string;
  url: string;
}): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return url;
  const base = baseUrl.replace(/\/+$/, '');
  return `${base}${url.startsWith('/') ? '' : '/'}${url}`;
}
