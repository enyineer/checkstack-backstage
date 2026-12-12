import type {
  AcceptSuggestedLinkInput,
  EntityLinkClaim,
  GetLinkReviewEntryInput,
  LinkReview,
  RejectEntityLinkInput,
  RestoreEntityLinkInput,
} from '@checkstack/backstage-plugin-common';
import {
  BACKSTAGE_LINK_API_BASE_PATH,
  acceptSuggestedLinkOutputSchema,
  getLinkReviewEntryOutputSchema,
  linkReviewSchema,
  rejectEntityLinkOutputSchema,
  restoreEntityLinkOutputSchema,
} from '@checkstack/backstage-plugin-common';

import { callOrpc } from './orpc-transport';

/**
 * The proxy of the Checkstack BACKSTAGE linking procedures, called AS the viewer.
 *
 * The link review view lists the component-to-system links a system manager
 * reviews and offers to reject, restore or accept one. Those are Checkstack
 * procedures (`@checkstack/backstage-common`'s `backstageContract`), gated on
 * the viewer's own manage/read access to the named system, so the Backstage
 * backend proxies them with the viewer's stored token exactly like the embed
 * reads. A viewer without manage rights gets a 403, never a widened action.
 */

export class LinkReviewProxy {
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
      url: `${this.baseUrl}${BACKSTAGE_LINK_API_BASE_PATH}/${procedure}`,
      accessToken,
      input,
      schema,
      procedure,
    });
  }

  listLinkReview({ accessToken }: { accessToken: string }): Promise<LinkReview> {
    return this.call({
      procedure: 'listLinkReview',
      accessToken,
      input: {},
      schema: linkReviewSchema,
    });
  }

  acceptSuggestedLink({
    accessToken,
    input,
  }: {
    accessToken: string;
    input: AcceptSuggestedLinkInput;
  }): Promise<EntityLinkClaim> {
    return this.call({
      procedure: 'acceptSuggestedLink',
      accessToken,
      input,
      schema: acceptSuggestedLinkOutputSchema,
    });
  }

  rejectEntityLink({
    accessToken,
    input,
  }: {
    accessToken: string;
    input: RejectEntityLinkInput;
  }): Promise<{ ignored: boolean }> {
    return this.call({
      procedure: 'rejectEntityLink',
      accessToken,
      input,
      schema: rejectEntityLinkOutputSchema,
    });
  }

  restoreEntityLink({
    accessToken,
    input,
  }: {
    accessToken: string;
    input: RestoreEntityLinkInput;
  }): Promise<{ restored: boolean }> {
    return this.call({
      procedure: 'restoreEntityLink',
      accessToken,
      input,
      schema: restoreEntityLinkOutputSchema,
    });
  }

  getLinkReviewEntry({
    accessToken,
    input,
  }: {
    accessToken: string;
    input: GetLinkReviewEntryInput;
  }): Promise<EntityLinkClaim | null> {
    return this.call({
      procedure: 'getLinkReviewEntry',
      accessToken,
      input,
      schema: getLinkReviewEntryOutputSchema,
    });
  }
}
