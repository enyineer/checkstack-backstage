import { useApi } from '@backstage/frontend-plugin-api';
import { useCallback, useEffect, useState } from 'react';

import { checkstackApiRef } from '../api/client';
import { openConnectPopup } from '../surfaces/connectPopup';
import { clearSectionCache } from './sectionClient';

/**
 * Fired on `window` when this page's viewer connects Checkstack, so every
 * Checkstack surface on the page (several cards, the status card) re-reads
 * instead of only the one whose button was pressed.
 */
export const CHECKSTACK_CONNECTED_EVENT = 'checkstack:connected';

/** Run `onConnected` whenever any Checkstack surface on the page connects. */
export function useOnConnected({ onConnected }: { onConnected: () => void }): void {
  const api = useApi(checkstackApiRef);
  useEffect(() => {
    // The memo holds the "not connected" answers: drop them before reading again.
    const handler = () => {
      clearSectionCache({ api });
      onConnected();
    };
    window.addEventListener(CHECKSTACK_CONNECTED_EVENT, handler);
    return () => window.removeEventListener(CHECKSTACK_CONNECTED_EVENT, handler);
  }, [api, onConnected]);
}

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
          window.dispatchEvent(new Event(CHECKSTACK_CONNECTED_EVENT));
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
