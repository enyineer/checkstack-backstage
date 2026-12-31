import { z } from 'zod';

import { widgetToneSchema } from './tokens';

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
  health: ['healthcheck.healthSection', 'healthcheck.checks', 'healthcheck.checkHistory'],
  problems: ['problems.openSection', 'anomaly.activeSection'],
  incidents: ['incident.open', 'maintenance.forEntity'],
  slo: ['slo.budget', 'slo.burn'],
} as const;

/**
 * Entity widgets a card reads as an addition: when Checkstack does not serve one
 * to this viewer (no access, or switched off by an administrator), the card shows
 * the rest, with no error and no placeholder.
 */
export const OPTIONAL_SECTION_WIDGET_IDS: readonly string[] = [
  'healthcheck.checkHistory',
  'anomaly.activeSection',
  'slo.burn',
];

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

/**
 * `slo.budget`: the error budget remaining and its human verdict. A system with
 * no objective is served with `remainingPercent: null` and no items.
 */
export const sloDataSchema = z.object({
  remainingPercent: z.number().nullable(),
  items: z.array(z.object({ title: text, tone: toneSchema })).default([]),
});
export type SloData = z.infer<typeof sloDataSchema>;

/** `healthcheck.checkHistory`: each check's recent runs, oldest first. */
export const checkHistoryDataSchema = z.object({
  checks: z.array(
    z.object({
      check: text,
      runs: z.array(z.object({ result: text, at: text })),
    }),
  ),
});
export type CheckHistoryData = z.infer<typeof checkHistoryDataSchema>;

/** `anomaly.activeSection`: the active anomalies on the entity's systems. */
export const anomalySectionDataSchema = z.object({
  active: z.number(),
  anomalies: z.array(
    z.object({
      title: text,
      system: text.optional(),
      badge: text.optional(),
      tone: toneSchema,
      at: instant,
      href: text.optional(),
    }),
  ),
});
export type AnomalySectionData = z.infer<typeof anomalySectionDataSchema>;

/**
 * `slo.burn`: each objective's budget burn. `burnRate` 1 is exactly on budget
 * pace over the window; above 1 burns faster than sustainable.
 */
export const sloBurnDataSchema = z.object({
  objectives: z.array(
    z.object({
      title: text,
      remainingPercent: z.number(),
      burnRate: z.number().nullable().catch(null),
      trend: z.enum(['Improving', 'Steady', 'Worsening']).nullable().catch(null),
      label: text,
      tone: toneSchema,
    }),
  ),
});
export type SloBurnData = z.infer<typeof sloBurnDataSchema>;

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
