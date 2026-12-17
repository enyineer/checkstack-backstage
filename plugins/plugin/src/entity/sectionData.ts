import type { WidgetTone } from '@checkstack/backstage-plugin-common';

export {
  OPTIONAL_SECTION_WIDGET_IDS,
  SECTION_WIDGET_IDS,
  anomalySectionDataSchema,
  checkHistoryDataSchema,
  sloBurnDataSchema,
  type AnomalySectionData,
  type CheckHistoryData,
  type SloBurnData,
  healthChecksDataSchema,
  healthSummaryDataSchema,
  incidentsDataSchema,
  maintenanceDataSchema,
  parseSectionData,
  problemsDataSchema,
  sloDataSchema,
  type HealthChecksData,
  type HealthSummaryData,
  type IncidentsData,
  type MaintenanceData,
  type ProblemsData,
  type SloData,
} from '@checkstack/backstage-plugin-common';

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
