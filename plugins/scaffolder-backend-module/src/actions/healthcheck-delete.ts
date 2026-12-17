import { createTemplateAction } from '@backstage/plugin-scaffolder-node';

import { deleteCheck, listCheckAssignments } from '../checkstack';
import { CheckstackActionError } from '../client';
import { example, type ActionDeps } from './shared';
import { assertConfirmed, resolveCheckTarget } from './targets';

export const HEALTHCHECK_DELETE_ACTION_ID = 'checkstack:healthcheck:delete';

/** The scaffolder validates input against the JSON schema but does not apply its defaults, so the handler does. */
const DEFAULTS = { allowShared: false, ifMissing: 'skip' } as const;

/**
 * `checkstack:healthcheck:delete`: delete the health check a step names, with
 * its run history and every assignment.
 *
 * Needs `confirm: true`. When the step names the check by a system (`systemId`)
 * and the check is also assigned to OTHER systems, it fails unless
 * `allowShared: true`: deleting would stop monitoring on those systems too, and
 * the step only named one. To take the check off one system and keep it, use
 * `checkstack:healthcheck:detach`.
 */
export const createHealthcheckDeleteAction = ({ caller }: ActionDeps) =>
  createTemplateAction({
    id: HEALTHCHECK_DELETE_ACTION_ID,
    description:
      'Deletes a Checkstack health check (and every assignment of it) as the person who started the template. Needs confirm: true. A check that is already gone is skipped.',
    supportsDryRun: true,
    examples: [
      example({
        description: 'Delete a health check by its name on a system',
        action: HEALTHCHECK_DELETE_ACTION_ID,
        id: 'delete-check',
        input: { systemId: '${{ parameters.systemId }}', name: 'Checkout health endpoint', confirm: true },
      }),
      example({
        description: 'Delete a health check by id, failing when it is missing',
        action: HEALTHCHECK_DELETE_ACTION_ID,
        id: 'delete-check',
        input: { healthCheckId: '${{ parameters.healthCheckId }}', confirm: true, ifMissing: 'fail' },
      }),
    ],
    schema: {
      input: {
        healthCheckId: z =>
          z.string().optional().describe('The health check to delete. Use this, or `systemId` with `name`.'),
        systemId: z =>
          z.string().optional().describe('With `name`: the system the check is on. With `healthCheckId`: scopes the step to that system (see `allowShared`).'),
        name: z => z.string().optional().describe('The name of the check on `systemId` (case-insensitive).'),
        confirm: z =>
          z.boolean().describe('Must be `true`. A delete cannot be undone, so a step that does not say so fails before anything is changed.'),
        allowShared: z =>
          z
            .boolean()
            .default(DEFAULTS.allowShared)
            .describe('With `systemId`: delete even when the check is assigned to other systems too (they lose it). Default false.'),
        ifMissing: z =>
          z
            .enum(['skip', 'fail'])
            .default(DEFAULTS.ifMissing)
            .describe('What to do when the check does not exist (or you cannot read it): `skip` it (default, returns `deleted: false`) or `fail`.'),
      },
      output: {
        deleted: z => z.boolean().describe('True when this run deleted the check. False when it was not there, and always false in a dry run.'),
        found: z => z.boolean().describe('Whether the check existed (and you could read it).'),
        healthCheckId: z => z.string().optional().describe('The health check id. Only when found.'),
        healthCheckName: z => z.string().optional().describe('The check name. Only when found.'),
        systemIds: z => z.array(z.string()).describe('The systems the check was assigned to (they lose it).'),
      },
    },
    async handler(ctx) {
      assertConfirmed({
        confirm: ctx.input.confirm,
        action: HEALTHCHECK_DELETE_ACTION_ID,
        what: 'a Checkstack health check with its run history',
      });
      const credentials = await ctx.getInitiatorCredentials();
      const allowShared = ctx.input.allowShared ?? DEFAULTS.allowShared;
      const target = await resolveCheckTarget({
        caller,
        credentials,
        healthCheckId: ctx.input.healthCheckId,
        systemId: ctx.input.systemId,
        name: ctx.input.name,
        ifMissing: ctx.input.ifMissing ?? DEFAULTS.ifMissing,
      });
      if (!target) {
        ctx.logger.info('There is no such Checkstack health check; nothing to delete (ifMissing is "skip")');
        ctx.output('found', false);
        ctx.output('deleted', false);
        ctx.output('systemIds', []);
        return;
      }
      const { check, system } = target;
      const assignments = await listCheckAssignments({ caller, credentials, healthCheckId: check.id });
      const others = system ? assignments.filter(assignment => assignment.systemId !== system.id) : [];
      if (others.length > 0 && !allowShared) {
        throw new CheckstackActionError({
          code: 'checkstack-error',
          message: `The health check "${check.name}" is also assigned to ${others.length} other system(s) (${others
            .map(other => `"${other.systemName}"`)
            .join(', ')}); deleting it would stop monitoring there too. Use checkstack:healthcheck:detach to take it off "${system?.name}" only, or set allowShared: true to delete it everywhere. Nothing was changed.`,
        });
      }

      const systemIds = assignments.map(assignment => assignment.systemId);
      ctx.output('found', true);
      ctx.output('healthCheckId', check.id);
      ctx.output('healthCheckName', check.name);
      ctx.output('systemIds', systemIds);
      const where = assignments.length > 0 ? `assigned to ${assignments.map(a => `"${a.systemName}"`).join(', ')}` : 'assigned to no system';
      if (ctx.isDryRun) {
        ctx.logger.info(`Dry run: would delete the health check "${check.name}" (${check.id}), ${where}`);
        ctx.output('deleted', false);
        return;
      }
      await deleteCheck({ caller, credentials, healthCheckId: check.id });
      ctx.logger.info(`Deleted the health check "${check.name}" (${check.id}), ${where}`);
      ctx.output('deleted', true);
    },
  });
