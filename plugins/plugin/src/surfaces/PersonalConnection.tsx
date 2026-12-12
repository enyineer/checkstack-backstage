import type { ConnectionState } from '@checkstack/backstage-plugin-common';
import { Button, Card, CardBody, CardHeader, Skeleton, Text } from '@backstage/ui';
import { RiCheckLine, RiPlugLine } from '@remixicon/react';
import { useApi } from '@backstage/frontend-plugin-api';
import { useCallback, useEffect, useState } from 'react';

import { checkstackApiRef } from '../api/client';
import { formatAbsoluteTime } from '../renderer/resolve';
import { ConnectCheckstack } from './ConnectCheckstack';
import { openConnectPopup } from './connectPopup';
import styles from './surfaces.module.css';

const methodLabel = ({ method }: { method: ConnectionState['method'] }): string => {
  switch (method) {
    case 'connect':
      return 'Connected through Checkstack sign-in';
    case 'same-sso':
      return 'Linked by admin mapping (same SSO)';
    case 'directory-key':
      return 'Linked by admin mapping (directory key)';
    default:
      return 'Connected';
  }
};

/**
 * The personal settings panel (v7): how the connection was made and the
 * Disconnect action. Disconnect revokes the grant on both sides.
 */
export function PersonalConnection() {
  const api = useApi(checkstackApiRef);
  const [connection, setConnection] = useState<ConnectionState | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const load = useCallback(async () => {
    try {
      setConnection(await api.getConnection());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Checkstack is unreachable.');
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const disconnect = useCallback(async () => {
    setBusy(true);
    try {
      await api.disconnect();
      await load();
    } finally {
      setBusy(false);
    }
  }, [api, load]);

  if (error) {
    return (
      <Card>
        <CardBody>
          <Text className={styles.stateText}>{error}</Text>
        </CardBody>
      </Card>
    );
  }

  if (!connection) {
    return (
      <Card>
        <CardBody>
          <Skeleton height={80} rounded />
        </CardBody>
      </Card>
    );
  }

  if (!connection.connected) {
    return (
      <ConnectCheckstack
        onConnect={() => {
          void api.startConnect().then(({ authorizationUrl }) => {
            openConnectPopup({
              authorizationUrl,
              onConnected: () => void load(),
              checkConnected: async () => (await api.getConnection()).connected,
            });
          });
        }}
        connecting={busy}
      />
    );
  }

  return (
    <Card data-testid="cs-personal-connection">
      <CardHeader>
        <Text variant="title-small" weight="bold">
          <RiPlugLine size={16} aria-hidden="true" /> Checkstack
        </Text>
      </CardHeader>
      <CardBody>
        <div className={styles.connection}>
          <div className={styles.connectionRow}>
            <span className={styles.iconTone} data-tone="success">
              <RiCheckLine size={18} aria-hidden="true" />
            </span>
            <div className={styles.connectionBody}>
              <span data-testid="cs-connection-summary">
                Connected as {connection.checkstackUser?.name ?? connection.userRef}
              </span>
              <span className={styles.connectionNote}>
                {methodLabel({ method: connection.method })}
                {connection.connectedAt
                  ? ` on ${formatAbsoluteTime({ value: connection.connectedAt, now: Date.now() }) ?? connection.connectedAt}`
                  : ''}{' '}
                - Backstage notifications from Checkstack go to you here.
              </span>
            </div>
            <Button
              variant="secondary"
              onPress={() => {
                void disconnect();
              }}
              isPending={busy}
              data-testid="cs-disconnect"
            >
              Disconnect
            </Button>
          </div>
          <Text className={styles.connectionNote}>
            You can also see and remove this connection in Checkstack under
            Settings, Your channels.
          </Text>
        </div>
      </CardBody>
    </Card>
  );
}
