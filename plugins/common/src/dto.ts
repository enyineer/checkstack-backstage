import { z } from 'zod';

import { WIDGET_DATA_LIMITS, widgetLayoutSchema } from './layout';
import { widgetOpenUrlSchema } from './links';
import { widgetSurfaceSchema, type WidgetSurface } from './tokens';

/**
 * The host-facing DTOs of the frozen Checkstack embed contract, mirroring
 * `core/embed-common/src/widget-dto.ts`, `widget-declaration.ts` and
 * `rpc-contract.ts`.
 *
 * The host validates every response with these schemas before rendering, so a
 * malformed or oversized payload from the server never reaches the renderer.
 */

export type { WidgetSurface };

/** A catalog environment a widget resolves against (default `production`). */
export const widgetEnvironmentSchema = z
  .string()
  .min(1)
  .max(WIDGET_DATA_LIMITS.maxLabelLength)
  .default('production');
export type WidgetEnvironment = z.infer<typeof widgetEnvironmentSchema>;

/** Which entities a widget applies to (kinds and an optional ref pattern). */
export const widgetAppliesToSchema = z.object({
  entityKinds: z.array(z.string().min(1).max(64)).max(50).optional(),
  entityRefPattern: z.string().min(1).max(200).optional(),
});
export type WidgetAppliesTo = z.infer<typeof widgetAppliesToSchema>;

/**
 * Whose data a widget serves. `viewer` (the default) is the viewer's own or the
 * entity's linked systems; `instance` is every system the viewer may read in
 * the whole Checkstack instance.
 */
export const WIDGET_SCOPES = ['viewer', 'instance'] as const;
export const widgetScopeSchema = z.enum(WIDGET_SCOPES);
export type WidgetScope = z.infer<typeof widgetScopeSchema>;

/**
 * A filter an instance-scope widget narrows its systems with. It can only
 * narrow what the viewer may already read, never widen it.
 */
export const widgetFilterSchema = z.object({
  groupId: z.string().min(1).max(128).optional(),
  mineOnly: z.boolean().optional(),
});
export type WidgetFilter = z.infer<typeof widgetFilterSchema>;

/** A widget a plugin contributes to the embed platform. */
export const widgetDeclarationSchema = z.object({
  id: z.string().min(1).max(WIDGET_DATA_LIMITS.maxIdLength),
  surface: widgetSurfaceSchema,
  title: z.string().min(1).max(WIDGET_DATA_LIMITS.maxLabelLength),
  description: z.string().min(1).max(WIDGET_DATA_LIMITS.maxTextLength).optional(),
  appliesTo: widgetAppliesToSchema,
  scope: widgetScopeSchema.optional(),
  layout: widgetLayoutSchema,
});
export type WidgetDeclaration = z.infer<typeof widgetDeclarationSchema>;

/**
 * The PUBLIC descriptor of a widget, returned by `embed.listWidgets`. Same as a
 * declaration (which never carries the internal `dataSource` wiring on the
 * host side), plus the environment it was resolved for.
 */
export const widgetDescriptorSchema = widgetDeclarationSchema.extend({
  environment: widgetEnvironmentSchema,
});
export type WidgetDescriptor = z.infer<typeof widgetDescriptorSchema>;

/** The widget DTO envelope: one widget's bounded payload for the viewer. */
export const widgetDataEnvelopeSchema = z.object({
  widgetId: z.string().min(1).max(WIDGET_DATA_LIMITS.maxIdLength),
  data: z.record(z.string(), z.unknown()),
  /** The version of the widget's `data` shape. */
  dtoVersion: z.number().int().min(1),
  freshAt: z.iso.datetime(),
  openUrl: widgetOpenUrlSchema,
  truncated: z.boolean(),
  hiddenCount: z.number().int().min(0).optional(),
});
export type WidgetDataEnvelope = z.infer<typeof widgetDataEnvelopeSchema>;

/** How a component-to-system link was established. */
export const ENTITY_LINK_PROVENANCE = [
  'annotation',
  'imported',
  'suggestion',
] as const;
export const entityLinkProvenanceSchema = z.enum(ENTITY_LINK_PROVENANCE);
export type EntityLinkProvenance = z.infer<typeof entityLinkProvenanceSchema>;

/** One resolved component-to-system link, with provenance. */
export const entityLinkSchema = z.object({
  entityRef: z.string().min(1).max(WIDGET_DATA_LIMITS.maxPathLength),
  systemId: z.string().min(1).max(WIDGET_DATA_LIMITS.maxIdLength),
  systemName: z.string().min(1).max(WIDGET_DATA_LIMITS.maxLabelLength),
  provenance: entityLinkProvenanceSchema,
  verified: z.boolean(),
  environment: widgetEnvironmentSchema,
  /**
   * The link's readable source, e.g. "catalog-info.yaml in acme/payments" (an
   * annotation link only; a suggestion has none). The tab shows it next to the
   * provenance, never a raw `url:` location.
   */
  source: z.string().min(1).max(WIDGET_DATA_LIMITS.maxTextLength).optional(),
  /** A browsable URL for the source, when the location is a URL. */
  sourceUrl: z.string().min(1).max(WIDGET_DATA_LIMITS.maxUrlLength).optional(),
});
export type EntityLink = z.infer<typeof entityLinkSchema>;

// ── Procedure input/output (host -> Checkstack backend -> Checkstack) ─────────

export const listWidgetsInputSchema = z.object({
  surface: widgetSurfaceSchema,
  entityRef: z.string().min(1).max(WIDGET_DATA_LIMITS.maxPathLength).optional(),
  environment: widgetEnvironmentSchema,
});
export type ListWidgetsInput = z.infer<typeof listWidgetsInputSchema>;

export const listWidgetsOutputSchema = z
  .array(widgetDescriptorSchema)
  .max(WIDGET_DATA_LIMITS.maxArrayItems);

export const resolveWidgetDataInputSchema = z.object({
  widgetId: z.string().min(1).max(WIDGET_DATA_LIMITS.maxIdLength),
  entityRef: z.string().min(1).max(WIDGET_DATA_LIMITS.maxPathLength),
  environment: widgetEnvironmentSchema,
  filter: widgetFilterSchema.optional(),
});
export type ResolveWidgetDataInput = z.infer<
  typeof resolveWidgetDataInputSchema
>;

export const resolveEntityLinksInputSchema = z.object({
  entityRefs: z
    .array(z.string().min(1).max(WIDGET_DATA_LIMITS.maxPathLength))
    .min(1)
    .max(WIDGET_DATA_LIMITS.maxArrayItems),
  environment: widgetEnvironmentSchema,
});
export type ResolveEntityLinksInput = z.infer<
  typeof resolveEntityLinksInputSchema
>;

export const resolveEntityLinksOutputSchema = z
  .array(entityLinkSchema)
  .max(WIDGET_DATA_LIMITS.maxArrayItems);

/** The three read procedures the host calls, resolved AS the viewer. */
export const EMBED_PROCEDURES = [
  'listWidgets',
  'resolveWidgetData',
  'resolveEntityLinks',
] as const;
export type EmbedProcedure = (typeof EMBED_PROCEDURES)[number];

/** The base path of the versioned embed read API on Checkstack. */
export const EMBED_API_BASE_PATH = '/api/embed/v1';
