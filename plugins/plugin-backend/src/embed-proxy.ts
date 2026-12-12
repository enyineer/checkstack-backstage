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

/**
 * The proxy of the Checkstack embed read procedures, called AS the viewer.
 *
 * The backend holds the viewer's Checkstack access token server-side and calls
 * the three read procedures with it, so a viewer can only ever read what their
 * own Checkstack account can read. The token is never returned to the frontend.
 *
 * The transport is the frozen contract's `/api/embed/v1/<procedure>` path with
 * a JSON body; it lives in this one place so a transport change is one edit.
 */

/** Thrown when the viewer's Checkstack account may not read the data. */
export class EmbedDeniedError extends Error {
  constructor() {
    super('Your Checkstack account may not read this data.');
    this.name = 'EmbedDeniedError';
  }
}

/** Thrown when the viewer has no usable Checkstack token. */
export class EmbedUnauthorizedError extends Error {
  constructor() {
    super('This Backstage user has not connected a Checkstack account.');
    this.name = 'EmbedUnauthorizedError';
  }
}

export class EmbedProxy {
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;

  constructor({ fetchImpl, baseUrl }: { fetchImpl: typeof fetch; baseUrl: string }) {
    this.fetchImpl = fetchImpl;
    this.baseUrl = baseUrl;
  }

  private async call<TOutput>({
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
    const response = await this.fetchImpl(
      `${this.baseUrl}${EMBED_API_BASE_PATH}/${procedure}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(input),
      },
    );
    if (response.status === 401) throw new EmbedUnauthorizedError();
    if (response.status === 403) throw new EmbedDeniedError();
    if (!response.ok) {
      throw new Error(
        `Checkstack ${procedure} failed: ${response.status} ${response.statusText}`,
      );
    }
    return schema.parse(await response.json());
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
