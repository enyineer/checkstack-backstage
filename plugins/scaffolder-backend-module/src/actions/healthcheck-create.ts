import { createTemplateAction } from '@backstage/plugin-scaffolder-node';

import {
  createAndAssignCheck,
  getSystem,
  listStrategies,
  listSystemChecks,
} from '../checkstack';
import { assertStrategy, assertStrategyFields, withCollectorIds } from './check-config';
import { DRY_RUN_SYSTEM_ID, example, type ActionDeps } from './shared';

export const HEALTHCHECK_CREATE_ACTION_ID = 'checkstack:healthcheck:create';

/** The scaffolder validates input against the JSON schema but does not apply its defaults, so the handler does. */
const DEFAULTS = { intervalSeconds: 60, enabled: true } as const;

/**
 * `checkstack:healthcheck:create`: create a health check and attach it to a
 * system.
 *
 * Idempotent on (system, check name): when the system already has a check with
 * that name the step reports it and changes nothing (it never updates an
 * existing check). The strategy id is validated first against the strategies
 * Checkstack lists, so a typo names the valid ids instead of failing late.
 */
export const createHealthcheckCreateAction = ({ caller }: ActionDeps) =>
  createTemplateAction({
    id: HEALTHCHECK_CREATE_ACTION_ID,
    description:
      'Creates a health check and attaches it to a Checkstack system, as the person who started the template. A check with the same name on the system is left as it is. Safe to run again.',
    supportsDryRun: true,
    examples: [
      example({
        description: 'Add an HTTP check to the system the previous step created',
        action: HEALTHCHECK_CREATE_ACTION_ID,
        id: 'check',
        input: {
          systemId: '${{ steps.system.output.systemId }}',
          name: '${{ parameters.name }} health endpoint',
          strategyId: 'healthcheck-http.http',
          config: { timeout: 5000 },
          collectors: [
            {
              collectorId: 'healthcheck-http.request',
              config: { url: 'https://${{ parameters.name }}.example.com/healthz', method: 'GET' },
            },
          ],
          intervalSeconds: 60,
        },
      }),
      example({
        description: 'Add a TCP check every five minutes',
        action: HEALTHCHECK_CREATE_ACTION_ID,
        id: 'check',
        input: {
          systemId: '${{ steps.system.output.systemId }}',
          name: 'Database port',
          strategyId: 'healthcheck-tcp.tcp',
          config: { host: 'db.example.com', port: 5432 },
          intervalSeconds: 300,
        },
      }),
    ],
    schema: {
      input: {
        systemId: z =>
          z.string().min(1).describe('The Checkstack system to attach the check to, e.g. the output of checkstack:system:create.'),
        name: z =>
          z.string().min(1).max(200).describe('The check name. With the system it is the idempotency key.'),
        strategyId: z =>
          z
            .string()
            .min(1)
            .describe('The health-check strategy, e.g. `healthcheck-http.http`. See Checkstack > Health checks for the list.'),
        config: z =>
          z
            .record(z.string(), z.unknown())
            .default({})
            .describe(
              'The strategy configuration. Only the strategy\'s own fields (a timeout, auth, a host and port); a field it does not have fails the step. What the check requests, such as an HTTP URL, goes in `collectors`.',
            ),
        intervalSeconds: z =>
          z
            .number()
            .int()
            .min(1)
            .max(2592000)
            .default(DEFAULTS.intervalSeconds)
            .describe('How often the check runs, in seconds (1 to 30 days). Default 60.'),
        enabled: z =>
          z.boolean().default(DEFAULTS.enabled).describe('Whether the check runs on the system. Default true.'),
        collectors: z =>
          z
            .array(z.record(z.string(), z.unknown()))
            .default([])
            .describe(
              'The collectors the check runs, as Checkstack defines them: `{ collectorId, config, assertions? }`. An `id` is added when you leave it out. For `healthcheck-http.http` the URL is `{ collectorId: healthcheck-http.request, config: { url, method } }`.',
            ),
      },
      output: {
        healthCheckId: z => z.string().describe('The health check (configuration) id; a placeholder in a dry run.'),
        created: z => z.boolean().describe('True when this run created the check, false when the system already had one with that name.'),
        systemId: z => z.string().describe('The system the check is attached to.'),
      },
    },
    async handler(ctx) {
      const credentials = await ctx.getInitiatorCredentials();
      const { systemId, name, strategyId } = ctx.input;
      const config = ctx.input.config ?? {};
      const intervalSeconds = ctx.input.intervalSeconds ?? DEFAULTS.intervalSeconds;
      const enabled = ctx.input.enabled ?? DEFAULTS.enabled;
      const collectors = ctx.input.collectors ?? [];

      if (systemId === DRY_RUN_SYSTEM_ID && ctx.isDryRun) {
        // The previous step was a dry run that would have created the system.
        assertStrategyFields({
          strategy: assertStrategy({ strategyId, strategies: await listStrategies({ caller, credentials }) }),
          config,
        });
        ctx.logger.info(`Dry run: would create the health check "${name}" on a new system`);
        ctx.output('healthCheckId', DRY_RUN_SYSTEM_ID);
        ctx.output('created', false);
        ctx.output('systemId', systemId);
        return;
      }

      const system = await getSystem({ caller, credentials, systemId });
      assertStrategyFields({
        strategy: assertStrategy({ strategyId, strategies: await listStrategies({ caller, credentials }) }),
        config,
      });

      const existing = (await listSystemChecks({ caller, credentials, systemId })).find(
        check => check.configurationName.trim().toLowerCase() === name.trim().toLowerCase(),
      );
      if (existing) {
        ctx.logger.info(
          `"${system.name}" already has a health check named "${name}" (${existing.configurationId}); leaving it as it is`,
        );
        ctx.output('healthCheckId', existing.configurationId);
        ctx.output('created', false);
        ctx.output('systemId', system.id);
        return;
      }

      if (ctx.isDryRun) {
        ctx.logger.info(`Dry run: would create the health check "${name}" on "${system.name}"`);
        ctx.output('healthCheckId', DRY_RUN_SYSTEM_ID);
        ctx.output('created', false);
        ctx.output('systemId', system.id);
        return;
      }

      const created = await createAndAssignCheck({
        caller,
        credentials,
        systemId: system.id,
        enabled,
        configuration: { name, strategyId, config, intervalSeconds, collectors: withCollectorIds({ collectors }) },
      });
      ctx.logger.info(`Created the health check "${created.name}" (${created.id}) on "${system.name}"`);
      ctx.output('healthCheckId', created.id);
      ctx.output('created', true);
      ctx.output('systemId', system.id);
    },
  });
