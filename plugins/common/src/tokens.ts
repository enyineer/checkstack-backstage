import { z } from 'zod';

/**
 * The semantic design tokens of the widget vocabulary.
 *
 * A widget NEVER carries a raw colour, CSS or HTML: it names a SEMANTIC token
 * and the host maps it to its own theme (the BUI token families), so the same
 * layout renders correctly in a light or dark host theme. These definitions
 * mirror the frozen Checkstack contract
 * (`core/embed-common/src/tokens.ts`); the drift test pins them to the vendored
 * JSON Schema.
 */

/** A semantic status tone, mapped to the host's success/warning/danger tokens. */
export const WIDGET_TONES = [
  'neutral',
  'info',
  'success',
  'warning',
  'danger',
] as const;
export const widgetToneSchema = z.enum(WIDGET_TONES);
export type WidgetTone = z.infer<typeof widgetToneSchema>;

/** A size step, mapped to the host's type/spacing scale. */
export const WIDGET_SIZES = ['sm', 'md', 'lg', 'xl'] as const;
export const widgetSizeSchema = z.enum(WIDGET_SIZES);
export type WidgetSize = z.infer<typeof widgetSizeSchema>;

/** How strongly an element is emphasised relative to its surroundings. */
export const WIDGET_EMPHASIS = ['subtle', 'default', 'strong'] as const;
export const widgetEmphasisSchema = z.enum(WIDGET_EMPHASIS);
export type WidgetEmphasis = z.infer<typeof widgetEmphasisSchema>;

/** Horizontal alignment of an element's content. */
export const WIDGET_ALIGNMENTS = ['start', 'center', 'end'] as const;
export const widgetAlignmentSchema = z.enum(WIDGET_ALIGNMENTS);
export type WidgetAlignment = z.infer<typeof widgetAlignmentSchema>;

/** Vertical rhythm of a container. */
export const WIDGET_DENSITIES = ['compact', 'comfortable'] as const;
export const widgetDensitySchema = z.enum(WIDGET_DENSITIES);
export type WidgetDensity = z.infer<typeof widgetDensitySchema>;

/** A semantic accent drawn from the host theme palette (never a colour literal). */
export const WIDGET_ACCENTS = [
  'neutral',
  'brand',
  'info',
  'success',
  'warning',
  'danger',
] as const;
export const widgetAccentSchema = z.enum(WIDGET_ACCENTS);
export type WidgetAccent = z.infer<typeof widgetAccentSchema>;

/** The surfaces a widget may appear on. */
export const WIDGET_SURFACES = ['entity-section', 'entity-card', 'home'] as const;
export const widgetSurfaceSchema = z.enum(WIDGET_SURFACES);
export type WidgetSurface = z.infer<typeof widgetSurfaceSchema>;
