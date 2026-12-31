import { z } from 'zod';

import {
  backstageEntityRefSchema,
  checkstackSystemIdSchema,
} from './entity-ref';

/**
 * The Backstage linking contract on the Checkstack side, mirrored for the host.
 *
 * `@checkstack/backstage-backend` serves `backstageContract` (see the Checkstack
 * `plugins/backstage-common/src/rpc-contract.ts`): a system manager reviews the
 * component-to-system links the catalog reported, and rejects, restores or
 * accepts a link. The Backstage backend proxies these AS the viewer, so the
 * link review view can act on them. This module vendors the request and response
 * shapes so a host validates every call and response.
 */

/** The base path of the versioned linking API on Checkstack. */
export const BACKSTAGE_LINK_API_BASE_PATH = '/api/backstage/v1';

/** How a component-to-system link was established. */
export const BACKSTAGE_LINK_PROVENANCE = [
  'annotation',
  'imported',
  'suggestion',
] as const;
export const backstageLinkProvenanceSchema = z.enum(BACKSTAGE_LINK_PROVENANCE);
export type BackstageLinkProvenance = z.infer<
  typeof backstageLinkProvenanceSchema
>;

/** One component-to-system link as the review view shows it. */
export const entityLinkClaimSchema = z.object({
  entityRef: backstageEntityRefSchema,
  systemId: checkstackSystemIdSchema,
  systemName: z.string().min(1).max(200),
  provenance: backstageLinkProvenanceSchema,
  /** The readable source of the link, e.g. "catalog-info.yaml in acme/payments". */
  location: z.string().min(1).max(2000),
  /** A browsable URL for the source, when the location is a URL. */
  sourceUrl: z.string().max(2000).optional(),
  ignored: z.boolean(),
  ignoredBy: z.string().min(1).max(256).optional(),
  /** The name of the person behind `ignoredBy`, when the account still exists. */
  ignoredByName: z.string().max(256).optional(),
  ignoredAt: z.iso.datetime().optional(),
});
export type EntityLinkClaim = z.infer<typeof entityLinkClaimSchema>;

/** A suggested link: never applied automatically, scoped to what the caller reads. */
export const suggestedEntityLinkSchema = z.object({
  entityRef: backstageEntityRefSchema,
  systemId: checkstackSystemIdSchema,
  systemName: z.string().min(1).max(200),
  reason: z.enum(['same-repo-url', 'similar-name']),
});
export type SuggestedEntityLink = z.infer<typeof suggestedEntityLinkSchema>;

/** The review view's payload. */
export const linkReviewSchema = z.object({
  claims: z.array(entityLinkClaimSchema).max(100),
  suggestions: z.array(suggestedEntityLinkSchema).max(100),
  ignored: z.array(entityLinkClaimSchema).max(100),
});
export type LinkReview = z.infer<typeof linkReviewSchema>;

// ── Procedure input/output (host -> Backstage backend -> Checkstack) ─────────

export const listLinkReviewInputSchema = z.object({});
export type ListLinkReviewInput = z.infer<typeof listLinkReviewInputSchema>;

export const acceptSuggestedLinkInputSchema = z.object({
  entityRef: backstageEntityRefSchema,
  systemId: checkstackSystemIdSchema,
  location: z.string().min(1).max(2000),
});
export type AcceptSuggestedLinkInput = z.infer<
  typeof acceptSuggestedLinkInputSchema
>;
export const acceptSuggestedLinkOutputSchema = entityLinkClaimSchema;

export const rejectEntityLinkInputSchema = z.object({
  entityRef: backstageEntityRefSchema,
  systemId: checkstackSystemIdSchema,
  reason: z.string().min(1).max(2000).optional(),
});
export type RejectEntityLinkInput = z.infer<typeof rejectEntityLinkInputSchema>;
export const rejectEntityLinkOutputSchema = z.object({ ignored: z.boolean() });

export const restoreEntityLinkInputSchema = z.object({
  entityRef: backstageEntityRefSchema,
  systemId: checkstackSystemIdSchema,
});
export type RestoreEntityLinkInput = z.infer<typeof restoreEntityLinkInputSchema>;
export const restoreEntityLinkOutputSchema = z.object({ restored: z.boolean() });

export const getLinkReviewEntryInputSchema = z.object({
  entityRef: backstageEntityRefSchema,
  systemId: checkstackSystemIdSchema,
});
export type GetLinkReviewEntryInput = z.infer<
  typeof getLinkReviewEntryInputSchema
>;
export const getLinkReviewEntryOutputSchema = entityLinkClaimSchema.nullable();

/** The linking procedures a host calls, resolved AS the viewer. */
export const BACKSTAGE_LINK_PROCEDURES = [
  'listLinkReview',
  'acceptSuggestedLink',
  'rejectEntityLink',
  'restoreEntityLink',
  'getLinkReviewEntry',
] as const;
export type BackstageLinkProcedure =
  (typeof BACKSTAGE_LINK_PROCEDURES)[number];
