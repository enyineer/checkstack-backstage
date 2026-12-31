import { z } from 'zod';

/**
 * The scaffolder action call: the one route of the Backstage backend plugin the
 * scaffolder module uses to reach Checkstack AS the template runner.
 *
 * The module never holds a Checkstack token. It asks the backend plugin to make
 * one allow-listed Checkstack call on behalf of the runner (a Backstage
 * on-behalf-of token identifies them), and the backend plugin makes it with the
 * runner's own stored Checkstack token. The allow-list below is the whole
 * surface: a template cannot make any other Checkstack call through it.
 */

/** The route of the call on the backend plugin, under `/api/checkstack`. */
export const ACTIONS_CALL_PATH = '/actions/call';

/**
 * Every Checkstack procedure a scaffolder action may call. Reads are covered
 * by the connection's `checkstack:read` scope; the writes need the rules of
 * `BACKSTAGE_OAUTH_SCAFFOLDER_SCOPES`.
 */
export const ACTION_PROCEDURES = [
  'auth.getTeams',
  'catalog.addSystemLink',
  'catalog.addSystemToGroup',
  'catalog.createSystem',
  'catalog.deleteSystem',
  'catalog.getSystem',
  'catalog.listEnvironments',
  'catalog.listGroups',
  'catalog.listSystemEnvironments',
  'catalog.listSystemGroups',
  'catalog.listSystemLinks',
  'catalog.listSystems',
  'catalog.removeSystemFromGroup',
  'catalog.removeSystemLink',
  'catalog.setSystemEnvironments',
  'catalog.updateSystem',
  'dependency.listSystemDependencies',
  'healthcheck.associateSystem',
  'healthcheck.createAndAssign',
  'healthcheck.deleteConfiguration',
  'healthcheck.disassociateSystem',
  'healthcheck.getConfiguration',
  'healthcheck.getConfigurationAssignments',
  'healthcheck.getStrategies',
  'healthcheck.getSystemAssociations',
  'healthcheck.updateConfiguration',
  'incident.getIncidentsForSystem',
  'maintenance.getMaintenancesForSystem',
  'slo.getObjectivesForSystem',
] as const;

/**
 * The procedures that change Checkstack (they need the scaffolder rules).
 *
 * Deletes and removals are here too: `catalog.deleteSystem`,
 * `healthcheck.deleteConfiguration`, `healthcheck.disassociateSystem`,
 * `catalog.removeSystemFromGroup` and `catalog.removeSystemLink` all pass the
 * same three rules as the writes before them (no new scope).
 */
export const ACTION_WRITE_PROCEDURES: readonly (typeof ACTION_PROCEDURES)[number][] = [
  'catalog.addSystemLink',
  'catalog.addSystemToGroup',
  'catalog.createSystem',
  'catalog.deleteSystem',
  'catalog.removeSystemFromGroup',
  'catalog.removeSystemLink',
  'catalog.setSystemEnvironments',
  'catalog.updateSystem',
  'healthcheck.associateSystem',
  'healthcheck.createAndAssign',
  'healthcheck.deleteConfiguration',
  'healthcheck.disassociateSystem',
  'healthcheck.updateConfiguration',
];

/**
 * The writes Checkstack classifies as destructive: they need a connection that
 * may delete, not only create and change.
 */
export const ACTION_DELETE_PROCEDURES: readonly (typeof ACTION_PROCEDURES)[number][] = [
  'catalog.deleteSystem',
  'catalog.removeSystemLink',
  'healthcheck.deleteConfiguration',
  'healthcheck.disassociateSystem',
];

export const actionProcedureSchema = z.enum(ACTION_PROCEDURES);
export type ActionProcedure = z.infer<typeof actionProcedureSchema>;

/** The body of one action call. */
export const actionCallInputSchema = z.object({
  procedure: actionProcedureSchema,
  input: z.record(z.string(), z.unknown()).default({}),
});
export type ActionCallInput = z.input<typeof actionCallInputSchema>;

/**
 * The error body of a failed call: Checkstack's own message, so a template run
 * says what Checkstack said ("A system named X already exists"), plus a stable
 * `code` for the module to branch on.
 */
export const ACTION_ERROR_CODES = [
  'not-connected',
  'scaffolder-actions-disabled',
  'missing-scope',
  'denied',
  'checkstack-error',
  'unreachable',
] as const;
export const actionErrorSchema = z.object({
  code: z.enum(ACTION_ERROR_CODES),
  message: z.string(),
  /** Checkstack's HTTP status, for `checkstack-error`. */
  status: z.number().int().optional(),
});
export type ActionError = z.infer<typeof actionErrorSchema>;
