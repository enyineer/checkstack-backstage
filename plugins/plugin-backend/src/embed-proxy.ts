import type {
  EntityLink,
  ListWidgetsInput,
  ResolveEntityLinksInput,
  ResolveWidgetDataInput,
  WidgetDataEnvelope,
  WidgetDescriptor,
} from '@checkstack/backstage-plugin-common';
import {
  EMBED_API_BASE_PATH,
  listWidgetsOutputSchema,
  resolveEntityLinksOutputSchema,
  widgetDataEnvelopeSchema,
} from '@checkstack/backstage-plugin-common';

import { callOrpc } from './orpc-transport';

/**
 * The proxy of the Checkstack embed read procedures, called AS the viewer.
 *
 * The backend holds the viewer's Checkstack access token server-side and calls
 * the three read procedures with it, so a viewer can only ever read what their
 * own Checkstack account can read. The token is never returned to the frontend.
 *
 * The transport is Checkstack's oRPC RPC wire protocol on the frozen
 * `/api/embed/v1/<procedure>` path (see {@link callOrpc}).
 */

export { EmbedDeniedError, EmbedUnauthorizedError } from './orpc-transport';

export class EmbedProxy {
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;

  constructor({ fetchImpl, baseUrl }: { fetchImpl: typeof fetch; baseUrl: string }) {
    this.fetchImpl = fetchImpl;
    this.baseUrl = baseUrl;
  }

  private call<TOutput>({
    procedure,
    accessToken,
    input,
    schema,
  }: {
    procedure: string;
    accessToken: string;
    input: unknown;
    schema: { parse: (value: unknown) => TOutput };
  }): Promise<TOutput> {
    return callOrpc({
      fetchImpl: this.fetchImpl,
      url: `${this.baseUrl}${EMBED_API_BASE_PATH}/${procedure}`,
      accessToken,
      input,
      schema,
      procedure,
    });
  }

  listWidgets({
    accessToken,
    input,
  }: {
    accessToken: string;
    input: ListWidgetsInput;
  }): Promise<WidgetDescriptor[]> {
    return this.call({
      procedure: 'listWidgets',
      accessToken,
      input,
      schema: listWidgetsOutputSchema,
    });
  }

  resolveWidgetData({
    accessToken,
    input,
  }: {
    accessToken: string;
    input: ResolveWidgetDataInput;
  }): Promise<WidgetDataEnvelope> {
    return this.call({
      procedure: 'resolveWidgetData',
      accessToken,
      input,
      schema: widgetDataEnvelopeSchema,
    });
  }

  resolveEntityLinks({
    accessToken,
    input,
  }: {
    accessToken: string;
    input: ResolveEntityLinksInput;
  }): Promise<EntityLink[]> {
    return this.call({
      procedure: 'resolveEntityLinks',
      accessToken,
      input,
      schema: resolveEntityLinksOutputSchema,
    });
  }
}
