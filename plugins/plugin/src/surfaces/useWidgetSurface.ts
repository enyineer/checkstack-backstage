import type {
  WidgetDescriptor,
  WidgetEnvironment,
  WidgetSurface,
} from '@checkstack/backstage-plugin-common';
import { useApi } from '@backstage/frontend-plugin-api';
import { useCallback, useEffect, useState } from 'react';

import type { CheckstackApi } from '../api/client';
import {
  CheckstackDeniedError,
  CheckstackNotConnectedError,
  checkstackApiRef,
} from '../api/client';
import { isWidgetDataEmpty } from '../renderer/resolve';
import { deriveWidgetViewState, type WidgetViewState } from '../renderer/state';
import { openConnectPopup } from './connectPopup';
import { CHECKSTACK_CONNECTED_EVENT } from '../entity/useConnect';

/**
 * The data layer every widget surface shares.
 *
 * It resolves the viewer's connection, lists the surface's widgets and resolves
 * each widget's data AS the viewer. The per-widget outcome is already a
 * {@link WidgetViewState}, so the surfaces only render states:
 *
 * - `needs-connect`: no Checkstack connection yet, show the Connect card;
 * - `denied`: the viewer may read none of the widget's systems, render NOTHING;
 * - `error`: Checkstack unreachable, show the error and the last freshness;
 * - `empty` / `ready`: the widget's own payload.
 */

export type WidgetSurfaceStatus =
  | 'loading'
  | 'needs-connect'
  | 'error'
  | 'ready';

export interface ResolvedWidget {
  descriptor: WidgetDescriptor;
  state: WidgetViewState;
}

export interface WidgetSurfaceResult {
  status: WidgetSurfaceStatus;
  widgets: ResolvedWidget[];
  errorMessage?: string;
  reload: () => void;
  /** Open the Connect Checkstack pop-up and reload on success. */
  connect: () => Promise<void>;
  connecting: boolean;
}

export interface UseWidgetSurfaceOptions {
  surface: WidgetSurface;
  entityRef?: string;
  environment?: WidgetEnvironment;
  /** The noun used by the default empty text ("No <subject> you can see"). */
  emptySubject?: string;
  /** Called after a successful Connect, in addition to reloading the widgets. */
  onConnected?: () => void;
  /**
   * Narrow the surface's widgets before any is read. A host that renders one
   * widget passes this so the others (instance-scope ones can be expensive)
   * are never resolved. Must be referentially stable.
   */
  select?: (descriptors: WidgetDescriptor[]) => WidgetDescriptor[];
}

const resolveWidget = async ({
  descriptor,
  entityRef,
  environment,
  api,
  emptySubject,
}: {
  descriptor: WidgetDescriptor;
  entityRef: string;
  environment: WidgetEnvironment;
  api: CheckstackApi;
  emptySubject?: string;
}): Promise<ResolvedWidget> => {
  const templates = {
    empty: descriptor.layout.empty,
    loading: descriptor.layout.loading,
    error: descriptor.layout.error,
  };
  try {
    const envelope = await api.resolveWidgetData({
      widgetId: descriptor.id,
      entityRef,
      environment,
    });
    return {
      descriptor,
      state: deriveWidgetViewState({
        status: 'ready',
        envelope,
        isEmpty: isWidgetDataEmpty({ data: envelope.data }),
        emptySubject,
        templates,
      }),
    };
  } catch (error) {
    if (error instanceof CheckstackDeniedError) {
      return { descriptor, state: deriveWidgetViewState({ status: 'denied' }) };
    }
    return {
      descriptor,
      state: deriveWidgetViewState({
        status: 'error',
        errorMessage: error instanceof Error ? error.message : undefined,
        templates,
      }),
    };
  }
};

export function useWidgetSurface({
  surface,
  entityRef,
  environment = 'production',
  emptySubject,
  onConnected,
  select,
}: UseWidgetSurfaceOptions): WidgetSurfaceResult {
  const api = useApi(checkstackApiRef);
  const [status, setStatus] = useState<WidgetSurfaceStatus>('loading');
  const [widgets, setWidgets] = useState<ResolvedWidget[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | undefined>();
  const [connecting, setConnecting] = useState(false);
  const [nonce, setNonce] = useState(0);

  const reload = useCallback(() => {
    setNonce(value => value + 1);
  }, []);

  const connect = useCallback(async () => {
    setConnecting(true);
    try {
      const { authorizationUrl } = await api.startConnect();
      openConnectPopup({
        authorizationUrl,
        onConnected: () => {
          // Tell the other Checkstack surfaces on the page (the cards) too.
          window.dispatchEvent(new Event(CHECKSTACK_CONNECTED_EVENT));
          reload();
          onConnected?.();
        },
        checkConnected: async () => (await api.getConnection()).connected,
      });
    } finally {
      setConnecting(false);
    }
  }, [api, reload, onConnected]);

  // Another Checkstack surface on the page connected the viewer: read again.
  useEffect(() => {
    window.addEventListener(CHECKSTACK_CONNECTED_EVENT, reload);
    return () => window.removeEventListener(CHECKSTACK_CONNECTED_EVENT, reload);
  }, [reload]);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setStatus('loading');
      setErrorMessage(undefined);
      try {
        const connection = await api.getConnection();
        if (cancelled) return;
        if (!connection.connected) {
          setStatus('needs-connect');
          setWidgets([]);
          return;
        }
        // A home widget is not entity-scoped, so it resolves against the
        // viewer's own entity ref (the contract requires one on every read).
        const ref = entityRef ?? connection.userRef;
        if (!ref) {
          setErrorMessage('Checkstack did not report the connected user.');
          setStatus('error');
          return;
        }
        const descriptors = await api.listWidgets({
          surface,
          entityRef: ref,
          environment,
        });
        const resolved: ResolvedWidget[] = [];
        for (const descriptor of select ? select(descriptors) : descriptors) {
          resolved.push(
            await resolveWidget({
              descriptor,
              entityRef: ref,
              environment,
              api,
              emptySubject,
            }),
          );
        }
        if (cancelled) return;
        setWidgets(resolved);
        setStatus('ready');
      } catch (error) {
        if (cancelled) return;
        if (error instanceof CheckstackNotConnectedError) {
          setStatus('needs-connect');
          setWidgets([]);
          return;
        }
        setErrorMessage(
          error instanceof Error ? error.message : 'Checkstack is unreachable.',
        );
        setStatus('error');
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [api, surface, entityRef, environment, emptySubject, select, nonce]);

  return { status, widgets, errorMessage, reload, connect, connecting };
}
