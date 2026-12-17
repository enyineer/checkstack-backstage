import type {
  EntityLink,
  WidgetDataEnvelope,
  WidgetDescriptor,
  WidgetEnvironment,
  WidgetFilter,
} from '@checkstack/backstage-plugin-common';

import type { CheckstackApi } from '../api/client';

/**
 * A short-lived, per-API-instance memo of the entity reads.
 *
 * Several Checkstack cards (and the tab around them) mount on one entity page,
 * and each needs the same connection, link and widget list. Without this every
 * card would repeat those calls. In-flight calls are shared and a result is
 * reused for {@link SECTION_CACHE_TTL_MS}; `force` (Retry, after Connect) always
 * re-reads. The memo is keyed by the API instance, so it never crosses viewers
 * or tests, and a rejected call is never cached.
 */
export const SECTION_CACHE_TTL_MS = 15_000;
const FORCE_JOIN_WINDOW_MS = 500;

interface Entry {
  at: number;
  promise: Promise<unknown>;
}

const memos = new WeakMap<CheckstackApi, Map<string, Entry>>();

const memo = <T>({
  api,
  key,
  force,
  load,
}: {
  api: CheckstackApi;
  key: string;
  force?: boolean;
  load: () => Promise<T>;
}): Promise<T> => {
  let entries = memos.get(api);
  if (!entries) {
    entries = new Map();
    memos.set(api, entries);
  }
  const existing = entries.get(key);
  // `force` still joins a load started a moment ago: several cards retrying at
  // once share one re-read instead of each repeating it.
  const maxAge = force ? FORCE_JOIN_WINDOW_MS : SECTION_CACHE_TTL_MS;
  if (existing && Date.now() - existing.at < maxAge) {
    return existing.promise as Promise<T>;
  }
  const promise = load();
  const entry: Entry = { at: Date.now(), promise };
  entries.set(key, entry);
  promise.catch(() => {
    if (entries?.get(key) === entry) entries.delete(key);
  });
  return promise;
};

/** Forget everything memoised for an API (after the viewer connects). */
export function clearSectionCache({ api }: { api: CheckstackApi }): void {
  memos.delete(api);
}

export const loadConnection = ({
  api,
  force,
}: {
  api: CheckstackApi;
  force?: boolean;
}) => memo({ api, key: 'connection', force, load: () => api.getConnection() });

export const loadEntityLinks = ({
  api,
  entityRef,
  environment,
  force,
}: {
  api: CheckstackApi;
  entityRef: string;
  environment: WidgetEnvironment;
  force?: boolean;
}): Promise<EntityLink[]> =>
  memo({
    api,
    key: `links|${entityRef}|${environment}`,
    force,
    load: () => api.resolveEntityLinks({ entityRefs: [entityRef], environment }),
  });

export const loadWidgetList = ({
  api,
  entityRef,
  environment,
  force,
}: {
  api: CheckstackApi;
  entityRef: string;
  environment: WidgetEnvironment;
  force?: boolean;
}): Promise<WidgetDescriptor[]> =>
  memo({
    api,
    key: `list|${entityRef}|${environment}`,
    force,
    load: () => api.listWidgets({ surface: 'entity-section', entityRef, environment }),
  });

export const loadWidgetData = ({
  api,
  widgetId,
  entityRef,
  environment,
  force,
}: {
  api: CheckstackApi;
  widgetId: string;
  entityRef: string;
  environment: WidgetEnvironment;
  force?: boolean;
}): Promise<WidgetDataEnvelope> =>
  memo({
    api,
    key: `data|${widgetId}|${entityRef}|${environment}`,
    force,
    load: () => api.resolveWidgetData({ widgetId, entityRef, environment }),
  });

/**
 * The widgets the `home` surface serves the viewer. The overview sections read
 * their instance-scope widgets from this one list, so a page with seven
 * sections lists once. A home widget is not entity-scoped, so the contract's
 * required entity ref is the viewer's own user ref.
 */
export const loadHomeWidgetList = ({
  api,
  userRef,
  environment = 'production',
  force,
}: {
  api: CheckstackApi;
  userRef: string;
  environment?: WidgetEnvironment;
  force?: boolean;
}): Promise<WidgetDescriptor[]> =>
  memo({
    api,
    key: `home-list|${userRef}|${environment}`,
    force,
    load: () => api.listWidgets({ surface: 'home', entityRef: userRef, environment }),
  });

/** One instance-scope widget's payload for the viewer, with its filter. */
export const loadInstanceWidgetData = ({
  api,
  widgetId,
  userRef,
  filter,
  environment = 'production',
  force,
}: {
  api: CheckstackApi;
  widgetId: string;
  userRef: string;
  filter?: WidgetFilter;
  environment?: WidgetEnvironment;
  force?: boolean;
}): Promise<WidgetDataEnvelope> =>
  memo({
    api,
    key: `instance|${widgetId}|${userRef}|${environment}|${filter?.groupId ?? ''}|${filter?.mineOnly ? 'mine' : ''}`,
    force,
    load: () =>
      api.resolveWidgetData({
        widgetId,
        entityRef: userRef,
        environment,
        ...(filter && (filter.groupId || filter.mineOnly) ? { filter } : {}),
      }),
  });
