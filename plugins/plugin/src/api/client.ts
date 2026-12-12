import type {
  AcceptSuggestedLinkInput,
  ConnectStartResult,
  ConnectionState,
  DisconnectResult,
  EntityLink,
  EntityLinkClaim,
  LinkReview,
  ListWidgetsInput,
  RejectEntityLinkInput,
  ResolveEntityLinksInput,
  ResolveWidgetDataInput,
  RestoreEntityLinkInput,
  SetupCheckResult,
  WidgetDataEnvelope,
  WidgetDescriptor,
} from '@checkstack/backstage-plugin-common';
import {
  acceptSuggestedLinkOutputSchema,
  connectStartResultSchema,
  connectionStateSchema,
  disconnectResultSchema,
  linkReviewSchema,
  listWidgetsOutputSchema,
  rejectEntityLinkOutputSchema,
  resolveEntityLinksOutputSchema,
  restoreEntityLinkOutputSchema,
  setupCheckResultSchema,
  widgetDataEnvelopeSchema,
} from '@checkstack/backstage-plugin-common';
import {
  configApiRef,
  createApiFactory,
  createApiRef,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import type { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import type { z } from 'zod';

/**
 * The Checkstack client the surfaces use.
 *
 * Every read goes through the Backstage backend plugin, which holds the viewer's
 * Checkstack token server-side and proxies the call AS the viewer. The frontend
 * never sees a Checkstack token and never calls Checkstack directly, so a viewer
 * can only ever read what their own Checkstack account can read.
 */
export interface CheckstackApi {
  /** The Checkstack base URL the backend is configured with. */
  readonly baseUrl: string;
  listWidgets(input: ListWidgetsInput): Promise<WidgetDescriptor[]>;
  resolveWidgetData(input: ResolveWidgetDataInput): Promise<WidgetDataEnvelope>;
  resolveEntityLinks(input: ResolveEntityLinksInput): Promise<EntityLink[]>;
  listLinkReview(): Promise<LinkReview>;
  acceptSuggestedLink(input: AcceptSuggestedLinkInput): Promise<EntityLinkClaim>;
  rejectEntityLink(input: RejectEntityLinkInput): Promise<{ ignored: boolean }>;
  restoreEntityLink(
    input: RestoreEntityLinkInput,
  ): Promise<{ restored: boolean }>;
  getSetupCheck(): Promise<SetupCheckResult>;
  getConnection(): Promise<ConnectionState>;
  startConnect(): Promise<ConnectStartResult>;
  disconnect(): Promise<DisconnectResult>;
}

/** The API reference of the Checkstack client. */
export const checkstackApiRef = createApiRef<CheckstackApi>().with({
  id: 'plugin.checkstack',
});

/** The error thrown when the viewer has not connected their Checkstack account. */
export class CheckstackNotConnectedError extends Error {
  constructor() {
    super('This Backstage user has not connected a Checkstack account yet.');
    this.name = 'CheckstackNotConnectedError';
  }
}

/**
 * The error thrown when the viewer is connected but may not read the data: the
 * surfaces render NOTHING for this, never an empty widget.
 */
export class CheckstackDeniedError extends Error {
  constructor() {
    super('Your Checkstack account may not read this data.');
    this.name = 'CheckstackDeniedError';
  }
}

class CheckstackApiClient implements CheckstackApi {
  private readonly discoveryApi: DiscoveryApi;
  private readonly fetchApi: FetchApi;

  constructor(options: {
    discoveryApi: DiscoveryApi;
    fetchApi: FetchApi;
    baseUrl: string;
  }) {
    this.discoveryApi = options.discoveryApi;
    this.fetchApi = options.fetchApi;
    this.baseUrl = options.baseUrl;
  }

  readonly baseUrl: string;

  private async request<TOutput>({
    path,
    method,
    body,
    schema,
  }: {
    path: string;
    method: 'GET' | 'POST' | 'DELETE';
    body?: unknown;
    schema: z.ZodType<TOutput>;
  }): Promise<TOutput> {
    const baseUrl = await this.discoveryApi.getBaseUrl('checkstack');
    const response = await this.fetchApi.fetch(`${baseUrl}${path}`, {
      method,
      headers:
        body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 401) {
      throw new CheckstackNotConnectedError();
    }
    if (response.status === 403) {
      throw new CheckstackDeniedError();
    }
    if (!response.ok) {
      throw new Error(
        `Checkstack request ${method} ${path} failed: ${response.status} ${response.statusText}`,
      );
    }
    const payload: unknown = await response.json();
    return schema.parse(payload);
  }

  async listWidgets(input: ListWidgetsInput): Promise<WidgetDescriptor[]> {
    return this.request({
      path: '/embed/listWidgets',
      method: 'POST',
      body: input,
      schema: listWidgetsOutputSchema,
    });
  }

  async resolveWidgetData(
    input: ResolveWidgetDataInput,
  ): Promise<WidgetDataEnvelope> {
    return this.request({
      path: '/embed/resolveWidgetData',
      method: 'POST',
      body: input,
      schema: widgetDataEnvelopeSchema,
    });
  }

  async resolveEntityLinks(
    input: ResolveEntityLinksInput,
  ): Promise<EntityLink[]> {
    return this.request({
      path: '/embed/resolveEntityLinks',
      method: 'POST',
      body: input,
      schema: resolveEntityLinksOutputSchema,
    });
  }

  async listLinkReview(): Promise<LinkReview> {
    return this.request({
      path: '/links/review',
      method: 'GET',
      schema: linkReviewSchema,
    });
  }

  async acceptSuggestedLink(
    input: AcceptSuggestedLinkInput,
  ): Promise<EntityLinkClaim> {
    return this.request({
      path: '/links/accept',
      method: 'POST',
      body: input,
      schema: acceptSuggestedLinkOutputSchema,
    });
  }

  async rejectEntityLink(
    input: RejectEntityLinkInput,
  ): Promise<{ ignored: boolean }> {
    return this.request({
      path: '/links/reject',
      method: 'POST',
      body: input,
      schema: rejectEntityLinkOutputSchema,
    });
  }

  async restoreEntityLink(
    input: RestoreEntityLinkInput,
  ): Promise<{ restored: boolean }> {
    return this.request({
      path: '/links/restore',
      method: 'POST',
      body: input,
      schema: restoreEntityLinkOutputSchema,
    });
  }

  async getSetupCheck(): Promise<SetupCheckResult> {
    return this.request({
      path: '/setup-check',
      method: 'GET',
      schema: setupCheckResultSchema,
    });
  }

  async getConnection(): Promise<ConnectionState> {
    return this.request({
      path: '/connection',
      method: 'GET',
      schema: connectionStateSchema,
    });
  }

  async startConnect(): Promise<ConnectStartResult> {
    return this.request({
      path: '/connect/start',
      method: 'POST',
      schema: connectStartResultSchema,
    });
  }

  async disconnect(): Promise<DisconnectResult> {
    return this.request({
      path: '/disconnect',
      method: 'POST',
      schema: disconnectResultSchema,
    });
  }
}

/** The `ApiBlueprint` factory of the Checkstack client. */
export const checkstackApiFactory = createApiFactory({
  api: checkstackApiRef,
  deps: {
    discoveryApi: discoveryApiRef,
    fetchApi: fetchApiRef,
    configApi: configApiRef,
  },
  factory: ({ discoveryApi, fetchApi, configApi }) =>
    new CheckstackApiClient({
      discoveryApi,
      fetchApi,
      baseUrl: configApi.getOptionalString('checkstack.baseUrl') ?? '',
    }),
});
