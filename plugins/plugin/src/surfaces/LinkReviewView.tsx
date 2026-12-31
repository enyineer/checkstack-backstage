import type {
  BackstageLinkProvenance,
  EntityLinkClaim,
  LinkReview,
  SuggestedEntityLink,
} from '@checkstack/backstage-plugin-common';
import { Card, CardBody, CardHeader, Skeleton, Text } from '@backstage/ui';
import { useApi } from '@backstage/frontend-plugin-api';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { checkstackApiRef } from '../api/client';
import styles from './surfaces.module.css';

type TabId = 'suggestion' | 'all' | 'annotation' | 'imported' | 'ignored';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'suggestion', label: 'Suggested' },
  { id: 'all', label: 'Linked' },
  { id: 'annotation', label: 'Claimed by annotation' },
  { id: 'imported', label: 'Importing' },
  { id: 'ignored', label: 'Ignored' },
];

const why = ({ provenance }: { provenance: BackstageLinkProvenance }): string => {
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

/** One review row, whether a claim or a suggestion. */
interface Row {
  key: string;
  entityRef: string;
  systemId: string;
  systemName: string;
  provenance: BackstageLinkProvenance;
  location: string;
  /** A browsable URL for the readable source, when it is a URL. */
  sourceUrl?: string;
  ignored: boolean;
  /** The suggestion's own reason label, when it is a suggestion. */
  reason?: SuggestedEntityLink['reason'];
}

const EMPTY: LinkReview = { claims: [], suggestions: [], ignored: [] };

/** The "Why" cell: a readable source, linked when it is a URL, else the reason. */
function SourceCell({ row }: { row: Row }) {
  if (row.location === '') {
    return <span>{why({ provenance: row.provenance })}</span>;
  }
  if (row.sourceUrl) {
    return (
      <a
        className={styles.footerLink}
        href={row.sourceUrl}
        target="_blank"
        rel="noreferrer"
      >
        {row.location}
      </a>
    );
  }
  return <span>{row.location}</span>;
}

/**
 * The link review view (v5).
 *
 * Suggestions are never applied automatically. The view lists what Checkstack
 * resolved for the catalog, grouped by provenance, and offers the Link / Reject
 * / Restore actions. Each action is a Checkstack procedure proxied AS the viewer,
 * so it only succeeds when the viewer may manage the named system; the button
 * reports a denied action instead of widening access.
 */
export function LinkReviewView() {
  const api = useApi(checkstackApiRef);
  const [review, setReview] = useState<LinkReview>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState<string | undefined>();
  const [tab, setTab] = useState<TabId>('suggestion');
  const [search, setSearch] = useState('');
  const [canManage, setCanManage] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const [next, connection] = await Promise.all([
        api.listLinkReview(),
        api.getConnection(),
      ]);
      setReview(next);
      // Writes need the rule and a level that allows changes; otherwise they are hidden.
      setCanManage(connection.canManage === true);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Checkstack is unreachable.',
      );
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = useCallback(
    async ({ key, action }: { key: string; action: () => Promise<unknown> }) => {
      setBusy(key);
      setError(undefined);
      try {
        await action();
        await load();
      } catch (caught) {
        setError(
          caught instanceof Error
            ? caught.message
            : 'Checkstack is unreachable.',
        );
      } finally {
        setBusy(undefined);
      }
    },
    [load],
  );

  const claimRows: Row[] = useMemo(
    () =>
      review.claims.map((claim: EntityLinkClaim) => ({
        key: `${claim.entityRef}-${claim.systemId}`,
        entityRef: claim.entityRef,
        systemId: claim.systemId,
        systemName: claim.systemName,
        provenance: claim.provenance,
        location: claim.location,
        ...(claim.sourceUrl ? { sourceUrl: claim.sourceUrl } : {}),
        ignored: false,
      })),
    [review.claims],
  );

  const suggestionRows: Row[] = useMemo(
    () =>
      review.suggestions.map((suggestion: SuggestedEntityLink) => ({
        key: `${suggestion.entityRef}-${suggestion.systemId}`,
        entityRef: suggestion.entityRef,
        systemId: suggestion.systemId,
        systemName: suggestion.systemName,
        provenance: 'suggestion',
        location: '',
        ignored: false,
        reason: suggestion.reason,
      })),
    [review.suggestions],
  );

  const ignoredRows: Row[] = useMemo(
    () =>
      review.ignored.map((claim: EntityLinkClaim) => ({
        key: `${claim.entityRef}-${claim.systemId}`,
        entityRef: claim.entityRef,
        systemId: claim.systemId,
        systemName: claim.systemName,
        provenance: claim.provenance,
        location: claim.location,
        ...(claim.sourceUrl ? { sourceUrl: claim.sourceUrl } : {}),
        ignored: true,
      })),
    [review.ignored],
  );

  const allRows = useMemo(
    () => [...claimRows, ...suggestionRows],
    [claimRows, suggestionRows],
  );

  const counts = useMemo(
    () => ({
      suggestion: suggestionRows.length,
      all: allRows.length,
      annotation: claimRows.filter(row => row.provenance === 'annotation').length,
      imported: claimRows.filter(row => row.provenance === 'imported').length,
      ignored: ignoredRows.length,
    }),
    [allRows, claimRows, ignoredRows, suggestionRows],
  );

  const rows = useMemo(() => {
    let base: Row[];
    switch (tab) {
      case 'ignored':
        base = ignoredRows;
        break;
      case 'all':
        base = allRows;
        break;
      case 'suggestion':
        base = suggestionRows;
        break;
      default:
        base = claimRows.filter(row => row.provenance === tab);
        break;
    }
    const needle = search.trim().toLowerCase();
    if (needle === '') return base;
    return base.filter(
      row =>
        row.entityRef.toLowerCase().includes(needle) ||
        row.systemName.toLowerCase().includes(needle),
    );
  }, [tab, ignoredRows, allRows, suggestionRows, claimRows, search]);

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
                {entry.label} {counts[entry.id]}
              </button>
            );
          })}
        </div>

        {loading ? <Skeleton height={120} rounded /> : null}
        {error ? (
          <Text className={styles.stateText} data-testid="cs-link-error">
            {error}
          </Text>
        ) : null}

        {!loading ? (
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
              {rows.map(row => (
                <tr key={row.key}>
                  <td>{row.entityRef}</td>
                  <td>{row.systemName}</td>
                  <td>
                    <SourceCell row={row} />
                  </td>
                  <td className={styles.linksActions}>
                    {canManage && row.provenance === 'suggestion' ? (
                      <button
                        type="button"
                        disabled={busy === row.key}
                        title="Link this component to the Checkstack system"
                        onClick={() =>
                          void run({
                            key: row.key,
                            action: () =>
                              api.acceptSuggestedLink({
                                entityRef: row.entityRef,
                                systemId: row.systemId,
                                location: `accepted in Backstage for ${row.entityRef}`,
                              }),
                          })
                        }
                      >
                        Link
                      </button>
                    ) : null}
                    {canManage && row.ignored ? (
                      <button
                        type="button"
                        disabled={busy === row.key}
                        title="Restore this rejected link"
                        onClick={() =>
                          void run({
                            key: row.key,
                            action: () =>
                              api.restoreEntityLink({
                                entityRef: row.entityRef,
                                systemId: row.systemId,
                              }),
                          })
                        }
                      >
                        Restore
                      </button>
                    ) : null}
                    {canManage && !row.ignored && row.provenance !== 'suggestion' ? (
                      <button
                        type="button"
                        disabled={busy === row.key}
                        title="Reject this link (needs manage rights on the system)"
                        onClick={() =>
                          void run({
                            key: row.key,
                            action: () =>
                              api.rejectEntityLink({
                                entityRef: row.entityRef,
                                systemId: row.systemId,
                              }),
                          })
                        }
                      >
                        Reject
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={4}>
                    <Text className={styles.stateText}>
                      No matches you can see
                    </Text>
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        ) : null}

        <div className={styles.linksFooter}>
          <span>{rows.length} shown</span>
          <span>
            Linking needs manage rights on the system in Checkstack, and every
            change is logged with who made it.
          </span>
        </div>
      </CardBody>
    </Card>
  );
}
