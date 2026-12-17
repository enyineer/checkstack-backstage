import type { WidgetTone } from '@checkstack/backstage-plugin-common';
import { widgetToneSchema } from '@checkstack/backstage-plugin-common';
import { z } from 'zod';

/**
 * The Checkstack widget ids each entity card renders, and the payload shape of
 * each. The shapes mirror what Checkstack serves today (`embed.resolveWidgetData`
 * on the `entity-section` surface); the live contract suite parses every served
 * widget with these schemas, so a Checkstack change that breaks a card fails CI.
 *
 * A payload that does not match is not an error for the viewer: the card falls
 * back to rendering the widget's own layout, so a newer Checkstack degrades to
 * the generic widget instead of a blank card.
 */
export const SECTION_WIDGET_IDS = {
  health: ['healthcheck.healthSection', 'healthcheck.checks'],
  problems: ['problems.openSection'],
  incidents: ['incident.open', 'maintenance.forEntity'],
  slo: ['slo.budget'],
} as const;

const toneSchema = widgetToneSchema.optional().catch(undefined);
const text = z.string();
const instant = z.string().optional().catch(undefined);

/** `healthcheck.healthSection`: the linked system's overall status. */
export const healthSummaryDataSchema = z.object({
  items: z.array(
    z.object({ badge: text.optional(), title: text, tone: toneSchema }),
  ),
});
export type HealthSummaryData = z.infer<typeof healthSummaryDataSchema>;

/** `healthcheck.checks`: each check's human result and last run. */
export const healthChecksDataSchema = z.object({
  checks: z.array(z.object({ check: text, result: text, at: instant })),
});
export type HealthChecksData = z.infer<typeof healthChecksDataSchema>;

/** `problems.openSection`: the open problems. */
export const problemsDataSchema = z.object({
  open: z.number(),
  problems: z.array(
    z.object({
      title: text,
      subtitle: text.optional(),
      badge: text.optional(),
      tone: toneSchema,
      href: text.optional(),
    }),
  ),
});
export type ProblemsData = z.infer<typeof problemsDataSchema>;

/** `incident.open`: the open incidents. */
export const incidentsDataSchema = z.object({
  incidents: z.array(
    z.object({
      title: text,
      severity: text.optional(),
      status: text.optional(),
      at: instant,
    }),
  ),
});
export type IncidentsData = z.infer<typeof incidentsDataSchema>;

/** `maintenance.forEntity`: planned and in-progress maintenance windows. */
export const maintenanceDataSchema = z.object({
  windows: z.array(
    z.object({
      title: text,
      system: text.optional(),
      status: text.optional(),
      at: instant,
    }),
  ),
});
export type MaintenanceData = z.infer<typeof maintenanceDataSchema>;

/** `slo.budget`: the error budget remaining and its human verdict. */
export const sloDataSchema = z.object({
  remainingPercent: z.number(),
  items: z.array(z.object({ title: text, tone: toneSchema })).default([]),
});
export type SloData = z.infer<typeof sloDataSchema>;

/** Parse a payload with a schema, or `undefined` when it does not match. */
export function parseSectionData<T>({
  schema,
  data,
}: {
  schema: z.ZodType<T>;
  data: unknown;
}): T | undefined {
  const result = schema.safeParse(data);
  return result.success ? result.data : undefined;
}

const HEALTHY = /^(healthy|up|passing|ok|operational|resolved)$/i;
const DEGRADED = /^(degraded|warning|partial|recovering|slow)$/i;
const UNHEALTHY = /^(unhealthy|down|failing|failed|critical|outage|error)$/i;

/** The tone of a human status label such as "Healthy" or "Degraded". */
export function toneOfLabel({ label }: { label: string | undefined }): WidgetTone {
  if (!label) return 'neutral';
  const value = label.trim();
  if (HEALTHY.test(value)) return 'success';
  if (DEGRADED.test(value)) return 'warning';
  if (UNHEALTHY.test(value)) return 'danger';
  return 'neutral';
}

/** The tone of an incident severity ("Minor", "Major", "Critical"). */
export function toneOfSeverity({ severity }: { severity: string | undefined }): WidgetTone {
  switch (severity?.trim().toLowerCase()) {
    case 'critical':
    case 'major':
      return 'danger';
    case 'minor':
      return 'warning';
    case undefined:
      return 'neutral';
    default:
      return 'info';
  }
}

/** The tone of the error budget remaining (the thresholds Checkstack's layout uses). */
export function toneOfBudget({ remainingPercent }: { remainingPercent: number }): WidgetTone {
  if (remainingPercent < 20) return 'danger';
  if (remainingPercent < 50) return 'warning';
  return 'success';
}
