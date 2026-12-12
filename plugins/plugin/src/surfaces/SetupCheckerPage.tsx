import type {
  ConnectionState,
  SetupCheckResult,
} from '@checkstack/backstage-plugin-common';
import { Alert, Card, CardBody, CardHeader, Skeleton, Text } from '@backstage/ui';
import {
  RiAlertLine,
  RiCheckLine,
  RiErrorWarningLine,
  RiUserLine,
} from '@remixicon/react';
import { useApi } from '@backstage/frontend-plugin-api';
import { useEffect, useState } from 'react';

import { checkstackApiRef } from '../api/client';
import styles from './surfaces.module.css';

const StatusIcon = ({ status }: { status: 'ok' | 'warning' | 'error' }) => {
  if (status === 'ok') return <RiCheckLine size={18} aria-hidden="true" />;
  if (status === 'warning') return <RiAlertLine size={18} aria-hidden="true" />;
  return <RiErrorWarningLine size={18} aria-hidden="true" />;
};

const statusTone = ({ status }: { status: 'ok' | 'warning' | 'error' }) => {
  if (status === 'ok') return 'success';
  if (status === 'warning') return 'warning';
  return 'danger';
};

/**
 * The admin setup checker page (v6).
 *
 * It reports what is missing (reachability, the OAuth registration method, the
 * import allow-list, the owner-group mapping) and prints the exact install
 * snippet, so setup is `yarn add` plus one line per package and the config
 * `checkstack.baseUrl`.
 */
export function SetupCheckerPage() {
  const api = useApi(checkstackApiRef);
  const [result, setResult] = useState<SetupCheckResult | undefined>();
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    let cancelled = false;
    api
      .getSetupCheck()
      .then(value => {
        if (!cancelled) setResult(value);
      })
      .catch(caught => {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : 'Checkstack is unreachable.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  return (
    <div className={styles.setupGrid} data-testid="cs-setup-checker">
      <Card>
        <CardHeader>
          <Text variant="title-small" weight="bold">
            Checkstack setup
          </Text>
        </CardHeader>
        <CardBody>
          <div className={styles.setupPanel}>
            {error ? <Alert status="danger" title="Setup check failed" description={error} /> : null}
            {!result && !error ? <Skeleton height={120} rounded /> : null}
            {result
              ? result.items.map(item => (
                  <div
                    className={styles.setupRow}
                    key={item.id}
                    data-tone={statusTone({ status: item.status })}
                  >
                    <span className={styles.iconTone}>
                      <StatusIcon status={item.status} />
                    </span>
                    <div className={styles.setupRowBody}>
                      <span className={styles.setupRowLabel}>{item.label}</span>
                      <span className={styles.setupRowDetail}>{item.detail}</span>
                    </div>
                  </div>
                ))
              : null}
            {result ? (
              <>
                <Text className={styles.setupRowDetail}>Installed with:</Text>
                <pre className={styles.install} data-testid="cs-install">
                  {result.install.app}
                  {'\n'}
                  {result.install.backend}
                  {'\n'}
                  {result.install.config}
                </pre>
              </>
            ) : null}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <Text variant="title-small" weight="bold">
            <RiUserLine size={16} aria-hidden="true" /> Match Backstage users to Checkstack accounts
          </Text>
        </CardHeader>
        <CardBody>
          <IdentityMatchingPanel />
        </CardBody>
      </Card>
    </div>
  );
}

/**
 * The identity matching panel (v6). The connect button is always on; same-SSO
 * and the directory key are admin opt-ins. The dry run itself lives in
 * Checkstack (Settings > Organization > Backstage setup), which knows the real
 * directory; this page never shows invented counts, only the explanation and a
 * link to where an admin runs the mapping.
 */
export function IdentityMatchingPanel({
  connection,
}: {
  connection?: ConnectionState;
}) {
  const api = useApi(checkstackApiRef);
  const setupUrl = `${api.baseUrl.replace(/\/$/, '')}/settings/backstage-setup`;
  return (
    <div className={styles.setupPanel}>
      <div className={styles.matchCards}>
        <div className={styles.matchCard}>
          <span className={styles.matchCardTitle}>Connect button</span>
          <span className={styles.matchCardText}>
            Each person signs in once. Always on.
          </span>
        </div>
        <div className={styles.matchCard}>
          <span className={styles.matchCardTitle}>Same SSO</span>
          <span className={styles.matchCardText}>
            Matches by the sign-in provider&apos;s user id.
          </span>
        </div>
        <div className={styles.matchCard}>
          <span className={styles.matchCardTitle}>Directory key</span>
          <span className={styles.matchCardText}>
            For LDAP and other providers.
          </span>
        </div>
      </div>
      <Text className={styles.setupRowDetail}>
        Same SSO and the directory key are admin opt-ins, and the dry run that
        matches Backstage users to Checkstack accounts runs in Checkstack. Open{' '}
        <a
          className={styles.footerLink}
          href={setupUrl}
          target="_blank"
          rel="noreferrer"
          data-testid="cs-identity-setup-link"
        >
          Checkstack setup
        </a>{' '}
        to choose the keys, see the matched, unmatched and ambiguous users, and
        turn matching on.
      </Text>
      <Text className={styles.connectionNote}>
        Email is never used unless you mark it verified by the directory on both
        sides. Admin accounts still confirm once.
      </Text>
      {connection?.connected ? (
        <Text className={styles.connectionNote}>
          You are connected as {connection.checkstackUser?.name}.
        </Text>
      ) : null}
    </div>
  );
}
