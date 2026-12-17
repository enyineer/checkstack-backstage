import { useApiHolder } from '@backstage/frontend-plugin-api';

import { checkstackApiRef } from '../api/client';

/**
 * The Checkstack base URL the app is configured with, or `''` when there is no
 * Checkstack API (a component rendered outside an app, for example). Used to
 * turn a widget's path-style `openUrl` into a link to Checkstack.
 */
export function useCheckstackBaseUrl(): string {
  try {
    return useApiHolder().get(checkstackApiRef)?.baseUrl ?? '';
  } catch {
    return '';
  }
}
