import { createTemplateAction } from '@backstage/plugin-scaffolder-node';

import {
  listCheckAssignments,
  listStrategies,
  setCheckEnabled,
  updateCheck,
} from '../checkstack';
import { CheckstackActionError } from '../client';
import { assertStrategy, assertStrategyFields, isSubset, withCollectorIds } from './check-config';
import { example, type ActionDeps } from './shared';
import { resolveCheckTarget } from './targets';

export const HEALTHCHECK_UPDATE_ACTION_ID = 'checkstack:healthcheck:update';

/** The scaffolder validates input against the JSON schema but does not apply its defaults, so the handler does. */
const DEFAULTS = { configMode: 'merge', ifMissing: 'fail' } as const;

/**
 * `checkstack:healthcheck:update`: change a health check, touching only what the
 * step sets.
 *
 * Validated like `healthcheck:create` (an unknown strategy lists the valid ids,
 * a strategy config field the strategy does not have fails instead of being
 * dropped), and every field is compared with what the check has now, so a field
 * that already matches is not written and a second run reports
 * `updated: false`. `enabled` is a property of the check ON A SYSTEM, so it
 * needs `systemId`.
 */
export const createHealthcheckUpdateAction = ({ caller }: ActionDeps) =>
  createTemplateAction({
    id: HEALTHCHECK_UPDATE_ACTION_ID,
    description:
      'Changes a Checkstack health check (name, strategy config, interval, collectors, enabled on a system) as the person who started the template. Only the fields you set change. Safe to run again.',
    supportsDryRun: true,
    examples: [
      example({
        description: 'Check every 30 seconds instead',
        action: HEALTHCHECK_UPDATE_ACTION_ID,
        id: 'update-check',
        input: { systemId: '${{ steps.system.output.systemId }}', name: 'Checkout health', intervalSeconds: 30 },
      }),
      example({
        description: 'Point the HTTP request of a check at a new URL (collectors replace the whole list)',
        action: HEALTHCHECK_UPDATE_ACTION_ID,
        id: 'update-check',
        input: {
          healthCheckId: '${{ parameters.healthCheckId }}',
          collectors: [
            {
              collectorId: 'healthcheck-http.request',
              config: { url: 'https://checkout.example.com/healthz', method: 'GET' },
            },
          ],
        },
      }),
      example({
        description: 'Pause a check on one system',
        action: HEALTHCHECK_UPDATE_ACTION_ID,
        id: 'update-check',
        input: { healthCheckId: '${{ parameters.healthCheckId }}', systemId: '${{ parameters.systemId }}', enabled: false },
      }),
    ],
    schema: {
      input: {
        healthCheckId: z =>
          z.string().optional().describe('The health check to change, e.g. the output of checkstack:healthcheck:create. Use this, or `systemId` with `name`.'),
        systemId: z =>
          z
            .string()
            .optional()
            .describe('With `name`: the system the check is on. With `healthCheckId`: the system `enabled` applies to. Required for `enabled`.'),
        name: z =>
          z.string().optional().describe('The CURRENT name of the check on `systemId`. To rename it, set `newName`.'),
        newName: z => z.string().min(1).max(200).optional().describe('The new check name.'),
        strategyId: z =>
          z
            .string()
            .optional()
            .describe('Change the strategy. Then `config` is required and replaces the old config, since the old fields belong to the old strategy.'),
        config: z =>
          z
            .record(z.string(), z.unknown())
            .optional()
            .describe('The strategy configuration. Merged into the check\'s current config (the keys you give win, the rest stay, secrets stay) unless `configMode` is `replace`.'),
        configMode: z =>
          z
            .enum(['merge', 'replace'])
            .default(DEFAULTS.configMode)
            .describe('`merge` (default) or `replace` the whole strategy config (a secret field you leave out is kept either way).'),
        intervalSeconds: z =>
          z.number().int().min(1).max(2592000).optional().describe('How often the check runs, in seconds (1 to 30 days).'),
        collectors: z =>
          z
            .array(z.record(z.string(), z.unknown()))
            .optional()
            .describe('The collectors of the check. This REPLACES the whole list: give every collector the check should keep. An entry without `id` keeps the id of the existing collector at its position.'),
        enabled: z =>
          z.boolean().optional().describe('Run the check on `systemId` (true) or stop it there (false), keeping the rest of the assignment. Needs `systemId`.'),
        ifMissing: z =>
          z
            .enum(['fail', 'skip'])
            .default(DEFAULTS.ifMissing)
            .describe('What to do when the check (or its system) does not exist: `fail` the step (default) or `skip` it.'),
      },
      output: {
        found: z => z.boolean().describe('False when the check was not there and `ifMissing` is `skip`.'),
        healthCheckId: z => z.string().optional().describe('The health check id. Not set when skipped.'),
        changed: z =>
          z
            .array(z.string())
            .describe('The fields that changed: name, strategyId, config, intervalSeconds, collectors, enabled. In a dry run, the fields that WOULD change.'),
        updated: z => z.boolean().describe('True when this run changed something. False when nothing needed changing, and always false in a dry run.'),
      },
    },
    async handler(ctx) {
      const credentials = await ctx.getInitiatorCredentials();
      const input = ctx.input;
      const configMode = input.configMode ?? DEFAULTS.configMode;
      const ifMissing = input.ifMissing ?? DEFAULTS.ifMissing;
      if (input.enabled !== undefined && !input.systemId) {
        throw new CheckstackActionError({
          code: 'checkstack-error',
          message: '`enabled` is set per system: add the `systemId` the check should run (or stop) on.',
        });
      }

      const target = await resolveCheckTarget({
        caller,
        credentials,
        healthCheckId: input.healthCheckId,
        systemId: input.systemId,
        name: input.name,
        ifMissing,
      });
      if (!target) {
        ctx.logger.info('There is no such Checkstack health check; skipping (ifMissing is "skip")');
        ctx.output('found', false);
        ctx.output('changed', []);
        ctx.output('updated', false);
        return;
      }
      const { check } = target;

      // Validate against the strategy the check will have, before any write.
      const newStrategy = input.strategyId !== undefined && input.strategyId !== check.strategyId;
      if (newStrategy && !input.config) {
        throw new CheckstackActionError({
          code: 'checkstack-error',
          message: `Changing the strategy of "${check.name}" to "${input.strategyId}" needs \`config\` too: the old config belongs to "${check.strategyId}".`,
        });
      }
      const needsStrategy = input.strategyId !== undefined || input.config !== undefined;
      const strategy = needsStrategy
        ? assertStrategy({
            strategyId: input.strategyId ?? check.strategyId,
            strategies: await listStrategies({ caller, credentials }),
          })
        : undefined;
      if (strategy && input.config) assertStrategyFields({ strategy, config: input.config });

      const body: Record<string, unknown> = {};
      const changed: string[] = [];

      if (input.newName !== undefined && input.newName !== check.name) {
        body.name = input.newName;
        changed.push('name');
      }
      if (newStrategy) {
        body.strategyId = input.strategyId;
        changed.push('strategyId');
      }
      if (input.intervalSeconds !== undefined && input.intervalSeconds !== check.intervalSeconds) {
        body.intervalSeconds = input.intervalSeconds;
        changed.push('intervalSeconds');
      }
      if (input.config) {
        const useStored = !newStrategy;
        const next = configMode === 'replace' || !useStored ? input.config : { ...check.config, ...input.config };
        const defaults = strategy?.defaults ?? [];
        // Checkstack fills defaults in, so a stored key the step did not give is
        // only a difference (to a replace) when it is not a default.
        const dropped =
          configMode === 'replace' && useStored
            ? Object.keys(check.config).filter(key => !(key in next) && !defaults.includes(key))
            : [];
        if (newStrategy || dropped.length > 0 || !isSubset({ desired: next, actual: check.config })) {
          body.config = next;
          changed.push('config');
        }
      }
      if (input.collectors) {
        const desired = withCollectorIds({ collectors: input.collectors, stored: check.collectors });
        if (!isSubset({ desired, actual: check.collectors ?? [] })) {
          body.collectors = desired;
          changed.push('collectors');
        }
      }

      let enabledChange: boolean | undefined;
      if (input.enabled !== undefined) {
        const assignments = await listCheckAssignments({ caller, credentials, healthCheckId: check.id });
        const onSystem = assignments.find(assignment => assignment.systemId === input.systemId);
        if (!onSystem) {
          throw new CheckstackActionError({
            code: 'checkstack-error',
            message: `The health check "${check.name}" is not assigned to the system ${input.systemId}, so \`enabled\` has nothing to change.`,
          });
        }
        if (onSystem.enabled !== input.enabled) {
          enabledChange = input.enabled;
          changed.push('enabled');
        }
      }

      const finish = ({ updated }: { updated: boolean }) => {
        ctx.output('found', true);
        ctx.output('healthCheckId', check.id);
        ctx.output('changed', changed);
        ctx.output('updated', updated);
      };
      if (changed.length === 0) {
        ctx.logger.info(`The health check "${check.name}" already matches; nothing to change`);
        finish({ updated: false });
        return;
      }
      if (ctx.isDryRun) {
        ctx.logger.info(`Dry run: would update the health check "${check.name}" (${check.id}): ${changed.join(', ')}`);
        finish({ updated: false });
        return;
      }

      if (Object.keys(body).length > 0) {
        await updateCheck({ caller, credentials, healthCheckId: check.id, body });
      }
      if (enabledChange !== undefined && input.systemId) {
        await setCheckEnabled({
          caller,
          credentials,
          systemId: input.systemId,
          healthCheckId: check.id,
          enabled: enabledChange,
        });
      }
      ctx.logger.info(`Updated the health check "${input.newName ?? check.name}" (${check.id}): ${changed.join(', ')}`);
      finish({ updated: true });
    },
  });
