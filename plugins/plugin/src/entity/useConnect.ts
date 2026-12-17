import { useApi } from '@backstage/frontend-plugin-api';
import { useCallback, useState } from 'react';

import { checkstackApiRef } from '../api/client';
import { openConnectPopup } from '../surfaces/connectPopup';
import { clearSectionCache } from './sectionClient';

/**
 * Open the Connect Checkstack pop-up. When the viewer is connected, the section
 * memo is cleared (it holds the "not connected" answer) and `onConnected` runs.
 */
export function useConnect({ onConnected }: { onConnected: () => void }): {
  connect: () => Promise<void>;
  connecting: boolean;
} {
  const api = useApi(checkstackApiRef);
  const [connecting, setConnecting] = useState(false);

  const connect = useCallback(async () => {
    setConnecting(true);
    try {
      const { authorizationUrl } = await api.startConnect();
      openConnectPopup({
        authorizationUrl,
        onConnected: () => {
          clearSectionCache({ api });
          onConnected();
        },
        checkConnected: async () => (await api.getConnection()).connected,
      });
    } finally {
      setConnecting(false);
    }
  }, [api, onConnected]);

  return { connect, connecting };
}
