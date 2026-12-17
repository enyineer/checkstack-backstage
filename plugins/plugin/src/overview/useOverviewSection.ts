import type {
  OverviewSectionData,
  OverviewSectionName,
  WidgetDataEnvelope,
  WidgetDescriptor,
} from '@checkstack/backstage-plugin-common';
import { OVERVIEW_DATA_SCHEMAS, OVERVIEW_WIDGET_IDS } from '@checkstack/backstage-plugin-common';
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
import { parseSectionData } from '../entity/sectionData';
import { useConnect, useOnConnected } from '../entity/useConnect';
import type { OverviewFilter } from './filter';

/**
 * The data layer of one overview section.
 *
 * It resolves the viewer's connection, finds the section's instance-scope
 * widget in what Checkstack advertises and reads it AS the viewer. Every
 * outcome stays distinct so a failure never reads as "empty":
 *
 * - `needs-connect`: the viewer has not connected a Checkstack account;
 * - `unsupported`: Checkstack does not advertise the widget (a Checkstack older
 *   than 1.0.0-rc.12, or an admin switched it off in the Embeds settings);
 * - `hidden`: the viewer may read no system at all, so there is nothing to show;
 * - `error`: the call failed, with Retry;
 * - `ready`: the payload, parsed (`data`), or `undefined` when a newer
 *   Checkstack changed the shape (the section then renders the generic layout).
 */
export type OverviewSectionState<S extends OverviewSectionName = OverviewSectionName> =
  | { kind: 'loading' }
  | { kind: 'needs-connect' }
  | { kind: 'unsupported' }
  | { kind: 'hidden' }
  | { kind: 'error'; message: string }
  | {
      kind: 'ready';
      descriptor: WidgetDescriptor;
      envelope: WidgetDataEnvelope;
      data: OverviewSectionData[S] | undefined;
    };

export interface UseOverviewSectionOptions<S extends OverviewSectionName> {
  section: S;
  filter?: OverviewFilter;
}

export interface UseOverviewSectionResult<S extends OverviewSectionName> {
  state: OverviewSectionState<S>;
  /** Re-read everything, bypassing the short-lived memo. */
  reload: () => void;
  /** Open the Connect Checkstack pop-up; reloads on success. */
  connect: () => Promise<void>;
  connecting: boolean;
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : 'Checkstack is unreachable.';

/**
 * Load one overview section's widget as the viewer. Exported for apps that
 * build their own overview sections from a Checkstack instance widget.
 */
export function useOverviewSection<S extends OverviewSectionName>({
  section,
  filter,
}: UseOverviewSectionOptions<S>): UseOverviewSectionResult<S> {
  const api = useApi(checkstackApiRef);
  const [state, setState] = useState<OverviewSectionState<S>>({ kind: 'loading' });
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
    const widgetId = OVERVIEW_WIDGET_IDS[section];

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
        const descriptor = descriptors.find(candidate => candidate.id === widgetId);
        if (!descriptor) {
          setState({ kind: 'unsupported' });
          return;
        }
        const envelope = await loadInstanceWidgetData({
          api,
          widgetId,
          userRef: connection.userRef,
          filter: { groupId, mineOnly },
          environment,
          force,
        });
        if (cancelled) return;
        setState({
          kind: 'ready',
          descriptor,
          envelope,
          // Each section reads only its own payload shape, so the union of the
          // schemas narrows to the section's type here.
          data: parseSectionData<unknown>({
            schema: OVERVIEW_DATA_SCHEMAS[section],
            data: envelope.data,
          }) as OverviewSectionData[S] | undefined,
        });
      } catch (error) {
        if (cancelled) return;
        if (error instanceof CheckstackNotConnectedError) {
          setState({ kind: 'needs-connect' });
        } else if (error instanceof CheckstackDeniedError) {
          setState({ kind: 'hidden' });
        } else {
          setState({ kind: 'error', message: messageOf(error) });
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [api, section, groupId, mineOnly, environment, nonce]);

  return { state, reload, connect, connecting };
}
