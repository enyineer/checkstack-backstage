import type {
  EntityLink,
  EntityLinkProvenance,
} from '@checkstack/backstage-plugin-common';
import { Card, CardBody, CardHeader, Skeleton, Text } from '@backstage/ui';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { useApi } from '@backstage/frontend-plugin-api';
import { useEffect, useMemo, useState } from 'react';

import { checkstackApiRef } from '../api/client';
import styles from './surfaces.module.css';
import { entityRefFrom } from './useEntityLinks';

const TABS: Array<{ id: EntityLinkProvenance | 'all'; label: string }> = [
  { id: 'suggestion', label: 'Suggested' },
  { id: 'all', label: 'Linked' },
  { id: 'annotation', label: 'Claimed by annotation' },
  { id: 'imported', label: 'Importing' },
];

const why = ({ provenance }: { provenance: EntityLinkProvenance }): string => {
  switch (provenance) {
    case 'annotation':
      return 'Linked by annotation';
    case 'imported':
      return 'Imported by Checkstack';
    case 'suggestion':
      return 'Similar name or repository URL';
    default:
      return '';
  }
};

/**
 * The link review view (v5).
 *
 * Suggestions are never applied automatically: this view lists what Checkstack
 * resolved for the catalog, grouped by provenance, and only offers the
 * copyable import annotation. Applying a link needs edit rights on the system
 * in Checkstack, which is why the Link / Ignore actions are disabled here in the
 * preview (the write path is the Checkstack side).
 */
export function LinkReviewView() {
  const api = useApi(checkstackApiRef);
  const catalogApi = useApi(catalogApiRef);
  const [links, setLinks] = useState<EntityLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | undefined>();
  const [tab, setTab] = useState<EntityLinkProvenance | 'all'>('suggestion');
  const [search, setSearch] = useState('');

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setError(undefined);
      try {
        const { items } = await catalogApi.getEntities({ limit: 200 });
        const entityRefs = items.map(entity =>
          entityRefFrom({
            kind: entity.kind,
            namespace: entity.metadata.namespace,
            name: entity.metadata.name,
          }),
        );
        const resolved = entityRefs.length
          ? await api.resolveEntityLinks({ entityRefs, environment: 'production' })
          : [];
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
  }, [api, catalogApi]);

  const counts = useMemo(() => {
    const map = new Map<EntityLinkProvenance, number>();
    for (const link of links) {
      map.set(link.provenance, (map.get(link.provenance) ?? 0) + 1);
    }
    return map;
  }, [links]);

  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return links.filter(link => {
      const matchesTab = tab === 'all' || link.provenance === tab;
      const matchesSearch =
        needle === '' ||
        link.entityRef.toLowerCase().includes(needle) ||
        link.systemName.toLowerCase().includes(needle);
      return matchesTab && matchesSearch;
    });
  }, [links, tab, search]);

  return (
    <Card data-testid="cs-link-review">
      <CardHeader>
        <Text variant="title-small" weight="bold">
          Links
        </Text>
      </CardHeader>
      <CardBody>
        <div className={styles.linksToolbar}>
          <input
            className={styles.envSelect}
            placeholder="Search components or systems"
            value={search}
            onChange={event => setSearch(event.target.value)}
            aria-label="Search components or systems"
            data-testid="cs-link-search"
          />
        </div>

        <div className={styles.linksTabs} role="tablist">
          {TABS.map(entry => {
            const count =
              entry.id === 'all'
                ? links.length
                : counts.get(entry.id as EntityLinkProvenance) ?? 0;
            const active = tab === entry.id;
            return (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`${styles.linksTab} ${active ? styles.linksTabActive : ''}`}
                onClick={() => setTab(entry.id)}
              >
                {entry.label} {count}
              </button>
            );
          })}
        </div>

        {loading ? <Skeleton height={120} rounded /> : null}
        {error ? <Text className={styles.stateText}>{error}</Text> : null}

        {!loading && !error ? (
          <table className={styles.linksTable}>
            <thead>
              <tr>
                <th>Component</th>
                <th>Checkstack system</th>
                <th>Why</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map(link => (
                <tr key={`${link.entityRef}-${link.systemId}`}>
                  <td>{link.entityRef}</td>
                  <td>{link.systemName}</td>
                  <td>
                    <span className={styles.chip} data-tone={link.verified ? 'success' : 'neutral'}>
                      {why({ provenance: link.provenance })}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      disabled
                      title="Linking needs edit rights on the system in Checkstack"
                    >
                      Link
                    </button>
                    <button type="button" disabled title="Ignoring is done in Checkstack">
                      Ignore
                    </button>
                  </td>
                </tr>
              ))}
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={4}>
                    <Text className={styles.stateText}>No matches you can see</Text>
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        ) : null}

        <div className={styles.linksFooter}>
          <span>{rows.length} shown</span>
          <span>
            Linking needs edit rights on the system in Checkstack, and every
            change is logged with who made it.
          </span>
        </div>
      </CardBody>
    </Card>
  );
}
