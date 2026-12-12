import { z } from 'zod';

import { widgetToneSchema } from './tokens';

/**
 * Data bindings, formatting and conditional tone, mirroring the frozen
 * Checkstack contract (`core/embed-common/src/data-binding.ts`).
 *
 * An element does not carry a value: it carries a BINDING to a path in the
 * widget's own data source, resolved server-side and bounded by the widget's
 * DTO allow-list. The host only renders what the server already resolved.
 */

/** How a bound number, timestamp or byte count is rendered. */
export const WIDGET_FORMATS = [
  'raw',
  'number',
  'percent',
  'bytes',
  'duration',
  'relative-time',
  'absolute-time',
] as const;
export const widgetFormatSchema = z.enum(WIDGET_FORMATS);
export type WidgetFormat = z.infer<typeof widgetFormatSchema>;

/** A binding to one path of the widget's data source. */
export const dataBindingSchema = z.object({
  path: z.string().min(1).max(256),
  format: widgetFormatSchema.optional(),
  fallback: z.string().max(2000).optional(),
});
export type DataBinding = z.infer<typeof dataBindingSchema>;

/** Comparison operators a threshold rule uses. */
export const WIDGET_THRESHOLD_OPS = [
  'lt',
  'lte',
  'gt',
  'gte',
  'eq',
  'neq',
] as const;
export const widgetThresholdOpSchema = z.enum(WIDGET_THRESHOLD_OPS);
export type WidgetThresholdOp = z.infer<typeof widgetThresholdOpSchema>;

/** One conditional-tone rule: when the bound number compares true, use `tone`. */
export const widgetThresholdSchema = z.object({
  op: widgetThresholdOpSchema,
  value: z.number().finite(),
  tone: widgetToneSchema,
});
export type WidgetThreshold = z.infer<typeof widgetThresholdSchema>;

/** Ordered threshold rules: the first matching rule wins. */
export const thresholdToneSchema = z.array(widgetThresholdSchema).max(20);
export type ThresholdTone = z.infer<typeof thresholdToneSchema>;
