import { z } from 'zod';

import { widgetToneSchema } from './tokens';

/**
 * The instance-wide overview: which Checkstack widgets back each overview
 * section and the payload each one serves.
 *
 * These are the instance-scope widgets Checkstack 1.0.0-rc.12 added (surface
 * `home`, scope `instance`): unlike the "my systems" home widgets they cover
 * every system the viewer may read in the whole instance. A Checkstack older
 * than {@link OVERVIEW_MIN_CHECKSTACK_VERSION} does not advertise them, which
 * the overview sections report as "needs Checkstack 1.0.0-rc.12 or later".
 *
 * A payload that does not match its schema is not an error for the viewer: the
 * section falls back to the widget's own generic layout, so a newer Checkstack
 * degrades instead of blanking. The live contract suite parses every served
 * payload with these schemas.
 */

/** The first Checkstack release that serves the overview widgets. */
export const OVERVIEW_MIN_CHECKSTACK_VERSION = '1.0.0-rc.12';

/** The widget id behind each overview section (`<plugin>.<widget>`). */
export const OVERVIEW_WIDGET_IDS = {
  fleetHealth: 'healthcheck.fleetHealth',
  systems: 'healthcheck.systemsOverview',
  problems: 'problems.openOverview',
  anomalies: 'anomaly.activeOverview',
  incidents: 'incident.activeOverview',
  maintenance: 'maintenance.overview',
  slo: 'slo.budgetOverview',
} as const;

export type OverviewSectionName = keyof typeof OVERVIEW_WIDGET_IDS;

const tone = widgetToneSchema.catch('neutral');
const text = z.string();
const instant = z.string().optional().catch(undefined);
const count = z.number().int().catch(0);

/** The Checkstack status kinds of a system. */
export const SYSTEM_STATUS_KINDS = [
  'up',
  'degraded',
  'down',
  'maintenance',
  'paused',
  'nodata',
] as const;
export const systemStatusKindSchema = z.enum(SYSTEM_STATUS_KINDS);
export type SystemStatusKind = z.infer<typeof systemStatusKindSchema>;

/** `healthcheck.fleetHealth`: how many readable systems are in each status. */
export const fleetHealthDataSchema = z.object({
  total: count,
  counts: z.object({
    up: count,
    degraded: count,
    down: count,
    maintenance: count,
    paused: count,
    nodata: count,
  }),
});
export type FleetHealthData = z.infer<typeof fleetHealthDataSchema>;

/** `healthcheck.systemsOverview`: the systems with their status, worst first. */
export const systemsOverviewDataSchema = z.object({
  total: count,
  systems: z.array(
    z.object({
      id: text,
      name: text,
      status: systemStatusKindSchema.catch('nodata'),
      statusLabel: text,
      tone,
      checksPassing: count,
      checksTotal: count,
      href: text,
    }),
  ),
});
export type SystemsOverviewData = z.infer<typeof systemsOverviewDataSchema>;

/** `problems.openOverview`: the open problems across the readable systems. */
export const problemsOverviewDataSchema = z.object({
  open: count,
  problems: z.array(
    z.object({
      title: text,
      subtitle: text.optional(),
      badge: text,
      tone,
      /** Names of the readable systems it affects; empty for an instance-level problem. */
      systems: z.array(text).catch([]),
      at: instant,
      href: text.optional(),
    }),
  ),
});
export type ProblemsOverviewData = z.infer<typeof problemsOverviewDataSchema>;

/** `anomaly.activeOverview`: the confirmed, unsuppressed anomalies. */
export const anomaliesOverviewDataSchema = z.object({
  active: count,
  anomalies: z.array(
    z.object({
      title: text,
      system: text.optional(),
      badge: text.optional(),
      tone,
      at: instant,
      href: text.optional(),
    }),
  ),
});
export type AnomaliesOverviewData = z.infer<typeof anomaliesOverviewDataSchema>;

/** `incident.activeOverview`: the unresolved incidents, worst severity first. */
export const incidentsOverviewDataSchema = z.object({
  active: count,
  incidents: z.array(
    z.object({
      title: text,
      severity: text,
      status: text,
      systems: z.array(text),
      at: text,
      href: text,
    }),
  ),
});
export type IncidentsOverviewData = z.infer<typeof incidentsOverviewDataSchema>;

/** `maintenance.overview`: the windows in progress and the upcoming ones. */
export const maintenanceOverviewDataSchema = z.object({
  active: count,
  upcoming: count,
  windows: z.array(
    z.object({
      title: text,
      status: z.enum(['In progress', 'Scheduled']).catch('Scheduled'),
      systems: z.array(text),
      startAt: text,
      endAt: instant,
      href: text,
    }),
  ),
});
export type MaintenanceOverviewData = z.infer<typeof maintenanceOverviewDataSchema>;

/** `slo.budgetOverview`: the objectives, tightest error budget first. */
export const sloOverviewDataSchema = z.object({
  total: count,
  breaching: count,
  objectives: z.array(
    z.object({
      title: text,
      system: text.optional(),
      remainingPercent: z.number(),
      badge: z.enum(['Breaching', 'At risk', 'Within budget']).catch('At risk'),
      tone,
      href: text,
    }),
  ),
});
export type SloOverviewData = z.infer<typeof sloOverviewDataSchema>;

/** Each overview section's payload schema, by section name. */
export const OVERVIEW_DATA_SCHEMAS = {
  fleetHealth: fleetHealthDataSchema,
  systems: systemsOverviewDataSchema,
  problems: problemsOverviewDataSchema,
  anomalies: anomaliesOverviewDataSchema,
  incidents: incidentsOverviewDataSchema,
  maintenance: maintenanceOverviewDataSchema,
  slo: sloOverviewDataSchema,
} as const satisfies Record<OverviewSectionName, z.ZodType>;

/** Each overview section's parsed payload type, by section name. */
export interface OverviewSectionData {
  fleetHealth: FleetHealthData;
  systems: SystemsOverviewData;
  problems: ProblemsOverviewData;
  anomalies: AnomaliesOverviewData;
  incidents: IncidentsOverviewData;
  maintenance: MaintenanceOverviewData;
  slo: SloOverviewData;
}
