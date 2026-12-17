import { OVERVIEW_WIDGET_IDS } from '@checkstack/backstage-plugin-common';
import { useApi } from '@backstage/frontend-plugin-api';
import { useCallback, useEffect, useState } from 'react';

import {
  CheckstackDeniedError,
  CheckstackNotConnectedError,
  checkstackApiRef,
} from '../api/client';
import {
  loadConnection,
  loadHomeWidgetList,
  loadInstanceWidgetData,
} from '../entity/sectionClient';
import { useConnect, useOnConnected } from '../entity/useConnect';
import type { OverviewFilter } from './filter';

/**
 * Whether the viewer can have an overview at all, decided once for the page so
 * seven sections do not each explain the same thing:
 *
 * - `needs-connect`: the viewer has not connected a Checkstack account;
 * - `unsupported`: Checkstack serves none of the overview widgets (older than
 *   1.0.0-rc.12, or an administrator switched them off);
 * - `no-access`: the viewer's Checkstack account may read no system at all;
 * - `error`: Checkstack could not be reached, with Retry;
 * - `ready`: render the sections.
 */
export type OverviewAccessState =
  | { kind: 'loading' }
  | { kind: 'needs-connect' }
  | { kind: 'unsupported' }
  | { kind: 'no-access' }
  | { kind: 'error'; message: string }
  | { kind: 'ready' };

export interface UseOverviewAccessResult {
  state: OverviewAccessState;
  reload: () => void;
  connect: () => Promise<void>;
  connecting: boolean;
}

const OVERVIEW_IDS: readonly string[] = Object.values(OVERVIEW_WIDGET_IDS);

/**
 * Decide whether the overview page can render sections. The probe reads the
 * fleet health widget (every overview widget is denied for the same reason, a
 * viewer who may read no system), through the same memo the sections use, so it
 * costs no extra request.
 */
export function useOverviewAccess({
  filter,
}: {
  filter?: OverviewFilter;
}): UseOverviewAccessResult {
  const api = useApi(checkstackApiRef);
  const [state, setState] = useState<OverviewAccessState>({ kind: 'loading' });
  const [nonce, setNonce] = useState(0);
  const groupId = filter?.groupId;
  const mineOnly = filter?.mineOnly;
  const environment = filter?.environment;

  const reload = useCallback(() => setNonce(value => value + 1), []);
  const { connect, connecting } = useConnect({ onConnected: reload });
  useOnConnected({ onConnected: reload });

  useEffect(() => {
    let cancelled = false;
    const force = nonce > 0;
    const run = async () => {
      setState({ kind: 'loading' });
      try {
        const connection = await loadConnection({ api, force });
        if (cancelled) return;
        if (!connection.connected) {
          setState({ kind: 'needs-connect' });
          return;
        }
        if (!connection.userRef) {
          setState({ kind: 'error', message: 'Checkstack did not report the connected user.' });
          return;
        }
        const descriptors = await loadHomeWidgetList({
          api,
          userRef: connection.userRef,
          environment,
          force,
        });
        if (cancelled) return;
        const probe =
          descriptors.find(candidate => candidate.id === OVERVIEW_WIDGET_IDS.fleetHealth) ??
          descriptors.find(candidate => OVERVIEW_IDS.includes(candidate.id));
        if (!probe) {
          setState({ kind: 'unsupported' });
          return;
        }
        try {
          await loadInstanceWidgetData({
            api,
            widgetId: probe.id,
            userRef: connection.userRef,
            filter: { groupId, mineOnly },
            environment,
            force,
          });
        } catch (error) {
          if (error instanceof CheckstackDeniedError) {
            if (!cancelled) setState({ kind: 'no-access' });
            return;
          }
          // Any other failure is reported by the sections themselves, each
          // with its own Retry; the page still renders them.
        }
        if (!cancelled) setState({ kind: 'ready' });
      } catch (error) {
        if (cancelled) return;
        if (error instanceof CheckstackNotConnectedError) {
          setState({ kind: 'needs-connect' });
        } else {
          setState({
            kind: 'error',
            message: error instanceof Error ? error.message : 'Checkstack is unreachable.',
          });
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [api, groupId, mineOnly, environment, nonce]);

  return { state, reload, connect, connecting };
}
