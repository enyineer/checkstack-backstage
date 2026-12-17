import type {
  EntityLink,
  WidgetEnvironment,
} from '@checkstack/backstage-plugin-common';
import { useApi } from '@backstage/frontend-plugin-api';
import { useEffect, useState } from 'react';

import { checkstackApiRef } from '../api/client';
import { loadEntityLinks } from '../entity/sectionClient';

/**
 * The Checkstack systems a Backstage entity is linked to, with provenance. Used
 * by the entity surfaces to show "linked to <system> by <provenance>" and by the
 * link review view. Suggestions are never applied automatically.
 */
export interface EntityLinksResult {
  links: EntityLink[];
  loading: boolean;
  error?: string;
}

export function useEntityLinks({
  entityRef,
  environment = 'production',
  refreshKey = 0,
}: {
  entityRef?: string;
  environment?: WidgetEnvironment;
  /** Bump to re-resolve (e.g. after the viewer connects). */
  refreshKey?: number;
}): EntityLinksResult {
  const api = useApi(checkstackApiRef);
  const [links, setLinks] = useState<EntityLink[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (!entityRef) {
        setLinks([]);
        return;
      }
      setLoading(true);
      setError(undefined);
      try {
        const resolved = await loadEntityLinks({
          api,
          entityRef,
          environment,
          force: refreshKey > 0,
        });
        if (!cancelled) setLinks(resolved);
      } catch (caught) {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : 'Checkstack is unreachable.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [api, entityRef, environment, refreshKey]);

  return { links, loading, error };
}

/**
 * Build a CANONICAL Backstage entity ref from an entity's kind, namespace and
 * name.
 *
 * Backstage stores the kind capitalized (`Component`), but its own
 * `stringifyEntityRef` lowercases the kind and namespace, and Checkstack's
 * entity refs (and its widget `appliesTo.entityKinds`) are lowercase. Sending
 * the capitalized kind silently matches no widget, so normalize here.
 */
export function entityRefFrom({
  kind,
  namespace,
  name,
}: {
  kind: string;
  namespace?: string;
  name: string;
}): string {
  return `${kind.toLowerCase()}:${(namespace ?? 'default').toLowerCase()}/${name}`;
}
