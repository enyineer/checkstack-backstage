import { isAllowedWidgetOpenUrl } from './links';

/**
 * The `openUrl` allow-list is re-checked by the host frontend, but the server
 * must reject anything that could resolve to another authority. Browsers treat
 * a backslash as a slash, so `/\host` is as dangerous as `//host`.
 */
describe('isAllowedWidgetOpenUrl', () => {
  it('rejects protocol-relative and backslash protocol-relative URLs', () => {
    expect(isAllowedWidgetOpenUrl({ url: '//evil.com' })).toBe(false);
    expect(isAllowedWidgetOpenUrl({ url: '/\\evil.com' })).toBe(false);
    expect(isAllowedWidgetOpenUrl({ url: '\\evil.com' })).toBe(false);
  });

  it('allows a root-relative path, an absolute URL and mailto', () => {
    expect(isAllowedWidgetOpenUrl({ url: '/' })).toBe(true);
    expect(isAllowedWidgetOpenUrl({ url: '/checkstack/x' })).toBe(true);
    expect(isAllowedWidgetOpenUrl({ url: 'https://x/y' })).toBe(true);
    expect(isAllowedWidgetOpenUrl({ url: 'mailto:a@b' })).toBe(true);
  });

  it('rejects a javascript URL', () => {
    // Built at runtime so the lint rule against script URLs stays satisfied.
    const scriptUrl = ['javascript', 'alert(1)'].join(':');
    expect(isAllowedWidgetOpenUrl({ url: scriptUrl })).toBe(false);
  });
});
