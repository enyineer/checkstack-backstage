import { createTemplateAction } from '@backstage/plugin-scaffolder-node';

import { detachCheck, listCheckAssignments } from '../checkstack';
import { example, type ActionDeps } from './shared';
import { assertConfirmed, resolveCheckTarget } from './targets';
import { CheckstackActionError } from '../client';

export const HEALTHCHECK_DETACH_ACTION_ID = 'checkstack:healthcheck:detach';

/** The scaffolder validates input against the JSON schema but does not apply its defaults, so the handler does. */
const DEFAULTS = { ifMissing: 'skip' } as const;

/**
 * `checkstack:healthcheck:detach`: take a health check off ONE system and keep
 * the check (and its other systems). The assignment's own settings (thresholds,
 * enabled flag, recovery time) are lost with it.
 */
export const createHealthcheckDetachAction = ({ caller }: ActionDeps) =>
  createTemplateAction({
    id: HEALTHCHECK_DETACH_ACTION_ID,
    description:
      'Removes a Checkstack health check from one system, keeping the check and its other systems, as the person who started the template. Needs confirm: true. A check that is not on the system is skipped.',
    supportsDryRun: true,
    examples: [
      example({
        description: 'Stop monitoring a system with a shared check',
        action: HEALTHCHECK_DETACH_ACTION_ID,
        id: 'detach-check',
        input: { systemId: '${{ parameters.systemId }}', name: 'Shared TLS expiry', confirm: true },
      }),
    ],
    schema: {
      input: {
        systemId: z => z.string().min(1).describe('The system to take the check off.'),
        healthCheckId: z => z.string().optional().describe('The health check to detach. Use this, or `name`.'),
        name: z => z.string().optional().describe('The name of the check on the system (case-insensitive).'),
        confirm: z =>
          z.boolean().describe('Must be `true`. The assignment (thresholds, recovery time) cannot be restored, so a step that does not say so fails before anything is changed.'),
        ifMissing: z =>
          z
            .enum(['skip', 'fail'])
            .default(DEFAULTS.ifMissing)
            .describe('What to do when the check is not on the system (or does not exist): `skip` it (default, returns `detached: false`) or `fail`.'),
      },
      output: {
        detached: z => z.boolean().describe('True when this run removed the check from the system. False when it was not there, and always false in a dry run.'),
        found: z => z.boolean().describe('Whether the check was on the system.'),
        healthCheckId: z => z.string().optional().describe('The health check id. Only when found.'),
        systemId: z => z.string().describe('The system.'),
      },
    },
    async handler(ctx) {
      assertConfirmed({
        confirm: ctx.input.confirm,
        action: HEALTHCHECK_DETACH_ACTION_ID,
        what: 'the assignment of a health check to a system',
      });
      const credentials = await ctx.getInitiatorCredentials();
      const { systemId } = ctx.input;
      const ifMissing = ctx.input.ifMissing ?? DEFAULTS.ifMissing;
      const target = await resolveCheckTarget({
        caller,
        credentials,
        healthCheckId: ctx.input.healthCheckId,
        systemId,
        name: ctx.input.name,
        ifMissing,
      });
      const assignments = target
        ? await listCheckAssignments({ caller, credentials, healthCheckId: target.check.id })
        : [];
      const attached = target && assignments.some(assignment => assignment.systemId === systemId);
      if (!target || !attached) {
        if (target && ifMissing === 'fail') {
          throw new CheckstackActionError({
            code: 'checkstack-error',
            message: `The health check "${target.check.name}" is not assigned to the system ${systemId}.`,
          });
        }
        ctx.logger.info(`That health check is not on the system ${systemId}; nothing to detach (ifMissing is "skip")`);
        ctx.output('found', false);
        ctx.output('detached', false);
        ctx.output('systemId', systemId);
        return;
      }
      const { check, system } = target;
      ctx.output('found', true);
      ctx.output('healthCheckId', check.id);
      ctx.output('systemId', systemId);
      if (ctx.isDryRun) {
        ctx.logger.info(`Dry run: would remove the health check "${check.name}" from "${system?.name}" and keep the check`);
        ctx.output('detached', false);
        return;
      }
      await detachCheck({ caller, credentials, systemId, healthCheckId: check.id });
      ctx.logger.info(`Removed the health check "${check.name}" from "${system?.name}"; the check is kept`);
      ctx.output('detached', true);
    },
  });
