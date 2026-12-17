/**
 * The names of the built-in overview sections: the extension ids are
 * `overview-section:checkstack/<name>`. The page treats these as "needs
 * Checkstack rc.12" sections and keeps any other section it was given (an
 * integrator's own) visible when Checkstack cannot serve the overview.
 */
export const BUILT_IN_OVERVIEW_SECTION_NAMES = [
  'fleet-health',
  'systems',
  'problems',
  'anomalies',
  'incidents',
  'maintenance',
  'slo',
] as const;

const BUILT_IN_KEYS: ReadonlySet<string> = new Set(
  BUILT_IN_OVERVIEW_SECTION_NAMES.map(name => `overview-section:checkstack/${name}`),
);

/** Whether an attached section's key is one of the built-in sections. */
export const isBuiltInOverviewSection = ({ key }: { key: string }): boolean =>
  BUILT_IN_KEYS.has(key);
