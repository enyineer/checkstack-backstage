import type {
  EntityLink,
  WidgetDataEnvelope,
  WidgetDescriptor,
  WidgetEnvironment,
} from '@checkstack/backstage-plugin-common';
import { useApi } from '@backstage/frontend-plugin-api';
import { useCallback, useEffect, useState } from 'react';

import { useConnect, useOnConnected } from './useConnect';

import {
  CheckstackDeniedError,
  CheckstackNotConnectedError,
  checkstackApiRef,
} from '../api/client';
import { linkBarModel } from '../surfaces/linkBarModel';
import {
  loadConnection,
  loadEntityLinks,
  loadWidgetData,
  loadWidgetList,
} from './sectionClient';

/**
 * The data layer of one Checkstack entity card.
 *
 * It resolves the viewer's connection, the entity's applied Checkstack link and
 * the named widgets, all AS the viewer, and reduces them to one state the card
 * renders. Four outcomes are deliberately distinct so no failure reads as
 * "empty": `needs-connect`, `not-linked`, `error` (the call failed) and
 * `ready` (with a per-widget state). A viewer who may not read the data gets
 * `hidden`, and the card renders nothing at all.
 */

/** One widget of a card, after resolution. */
export type SectionWidgetState =
  | { kind: 'ready'; descriptor: WidgetDescriptor; envelope: WidgetDataEnvelope }
  | { kind: 'error'; message: string }
  /** The viewer may not read it, or Checkstack does not serve it: render nothing. */
  | { kind: 'hidden' };

export type SectionState =
  | { kind: 'loading' }
  | { kind: 'needs-connect' }
  /** The entity has no applied Checkstack link (a suggestion is not a link). */
  | { kind: 'not-linked'; suggested?: EntityLink }
  | { kind: 'error'; message: string }
  /** The viewer may not read this card's data at all: render nothing. */
  | { kind: 'hidden' }
  | {
      kind: 'ready';
      link: EntityLink;
      widgets: Record<string, SectionWidgetState>;
    };

export interface UseCheckstackSectionOptions {
  /** The Checkstack widget ids (`<plugin>.<widget>`) this card renders. */
  widgetIds: readonly string[];
  /** The canonical entity ref (`component:default/checkout-api`). */
  entityRef: string;
  environment?: WidgetEnvironment;
}

export interface UseCheckstackSectionResult {
  state: SectionState;
  /** Re-read everything, bypassing the short-lived memo. */
  reload: () => void;
  /** Open the Connect Checkstack pop-up; reloads on success. */
  connect: () => Promise<void>;
  connecting: boolean;
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : 'Checkstack is unreachable.';

/**
 * Load the connection, the entity's link and the named widgets of one card.
 * Exported for apps that build their own Checkstack sections.
 */
export function useCheckstackSection({
  widgetIds,
  entityRef,
  environment = 'production',
}: UseCheckstackSectionOptions): UseCheckstackSectionResult {
  const api = useApi(checkstackApiRef);
  const [state, setState] = useState<SectionState>({ kind: 'loading' });
  // `nonce` > 0 means "re-read": the memo is bypassed exactly for that load.
  const [nonce, setNonce] = useState(0);
  const idsKey = widgetIds.join('|');

  const reload = useCallback(() => setNonce(value => value + 1), []);
  const { connect, connecting } = useConnect({ onConnected: reload });
  // Another card on the page connected the viewer: read again.
  useOnConnected({ onConnected: reload });

  useEffect(() => {
    let cancelled = false;
    const force = nonce > 0;
    const ids = idsKey.split('|').filter(Boolean);

    const run = async () => {
      setState({ kind: 'loading' });
      try {
        const connection = await loadConnection({ api, force });
        if (cancelled) return;
        if (!connection.connected) {
          setState({ kind: 'needs-connect' });
          return;
        }
        const links = await loadEntityLinks({ api, entityRef, environment, force });
        if (cancelled) return;
        const { applied, suggested } = linkBarModel({ links });
        if (!applied) {
          setState({ kind: 'not-linked', suggested });
          return;
        }
        const descriptors = await loadWidgetList({ api, entityRef, environment, force });
        if (cancelled) return;
        const widgets: Record<string, SectionWidgetState> = {};
        await Promise.all(
          ids.map(async widgetId => {
            const descriptor = descriptors.find(candidate => candidate.id === widgetId);
            if (!descriptor) {
              widgets[widgetId] = { kind: 'hidden' };
              return;
            }
            try {
              const envelope = await loadWidgetData({
                api,
                widgetId,
                entityRef,
                environment,
                force,
              });
              widgets[widgetId] = { kind: 'ready', descriptor, envelope };
            } catch (error) {
              widgets[widgetId] =
                error instanceof CheckstackDeniedError
                  ? { kind: 'hidden' }
                  : { kind: 'error', message: messageOf(error) };
            }
          }),
        );
        if (cancelled) return;
        const visible = ids.some(widgetId => widgets[widgetId]?.kind !== 'hidden');
        setState(
          visible ? { kind: 'ready', link: applied, widgets } : { kind: 'hidden' },
        );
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
  }, [api, entityRef, environment, idsKey, nonce]);

  return { state, reload, connect, connecting };
}
