import { Button, Card, CardBody } from '@backstage/ui';
import { RiPlugLine } from '@remixicon/react';

import styles from './surfaces.module.css';

/**
 * The "Connect Checkstack" flow (v3, v7).
 *
 * One button, one pop-up to Checkstack's OAuth authorization endpoint. With an
 * existing Checkstack SSO session it is one click and the consent is remembered,
 * so there is no token or code to copy. The pop-up is opened by the shared data
 * layer, which reloads the surface when it returns.
 */
export function ConnectCheckstack({
  onConnect,
  connecting,
}: {
  onConnect: () => void;
  connecting?: boolean;
}) {
  return (
    <Card data-testid="cs-connect">
      <CardBody>
        <div className={styles.connect}>
          <RiPlugLine size={32} className={styles.connectIcon} aria-hidden="true" />
          <span className={styles.connectTitle}>Connect your Checkstack account</span>
          <span className={styles.connectText}>
            See health, problems and SLOs for this component. Signing in once
            covers every Backstage page.
          </span>
          <Button
            variant="primary"
            onPress={onConnect}
            isPending={connecting}
            data-testid="cs-connect-button"
          >
            Connect Checkstack
          </Button>
          <span className={styles.connectHint}>
            Opens Checkstack in a pop-up. If you are already signed in there, it
            is one click.
          </span>
        </div>
      </CardBody>
    </Card>
  );
}
