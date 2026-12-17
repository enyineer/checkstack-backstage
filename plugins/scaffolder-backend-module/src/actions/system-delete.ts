import { createTemplateAction } from '@backstage/plugin-scaffolder-node';

import { deleteSystemById, describeDependents, listSystemDependents } from '../checkstack';
import { example, type ActionDeps } from './shared';
import { assertConfirmed, resolveSystemTarget } from './targets';

export const SYSTEM_DELETE_ACTION_ID = 'checkstack:system:delete';

/** The scaffolder validates input against the JSON schema but does not apply its defaults, so the handler does. */
const DEFAULTS = { byName: false, ifMissing: 'skip' } as const;

/**
 * `checkstack:system:delete`: delete the Checkstack system a step names.
 *
 * Destructive, so it needs `confirm: true` (checked before any Checkstack call,
 * in a dry run too) and it only ever deletes the one system the input names.
 * What Checkstack removes with a system is listed in the docs (https://enyineer.github.io/checkstack/developer-guide/integrations/backstage-plugin/scaffolder-actions/#what-checkstack-removes-with-a-system): its links,
 * memberships, SLOs and dependencies go; its health checks are KEPT, only
 * unassigned, so delete them first (`checkstack:healthcheck:delete`) if they
 * should go too.
 */
export const createSystemDeleteAction = ({ caller }: ActionDeps) =>
  createTemplateAction({
    id: SYSTEM_DELETE_ACTION_ID,
    description:
      'Deletes a Checkstack system as the person who started the template. Needs confirm: true. Its health checks are kept (unassigned); delete them first with checkstack:healthcheck:delete. A system that is already gone is skipped.',
    supportsDryRun: true,
    examples: [
      example({
        description: 'Delete the system of a decommissioned service',
        action: SYSTEM_DELETE_ACTION_ID,
        id: 'delete-system',
        input: { systemId: '${{ parameters.systemId }}', confirm: true },
      }),
      example({
        description: 'Delete a system by name and fail when it does not exist',
        action: SYSTEM_DELETE_ACTION_ID,
        id: 'delete-system',
        input: { byName: true, name: '${{ parameters.name }}', confirm: true, ifMissing: 'fail' },
      }),
    ],
    schema: {
      input: {
        systemId: z => z.string().optional().describe('The system to delete. Use this or `byName`.'),
        byName: z =>
          z.boolean().default(DEFAULTS.byName).describe('Find the system by its exact (case-insensitive) `name` instead of `systemId`. Default false.'),
        name: z => z.string().optional().describe('The name of the system, for `byName`.'),
        confirm: z =>
          z.boolean().describe('Must be `true`. A delete cannot be undone, so a step that does not say so fails before anything is changed.'),
        ifMissing: z =>
          z
            .enum(['skip', 'fail'])
            .default(DEFAULTS.ifMissing)
            .describe('What to do when the system does not exist (or you cannot read it): `skip` it (default, returns `deleted: false`) or `fail`.'),
      },
      output: {
        deleted: z => z.boolean().describe('True when this run deleted the system. False when it was not there, and always false in a dry run.'),
        found: z => z.boolean().describe('Whether the system existed (and you could read it).'),
        systemId: z => z.string().optional().describe('The system id. Only when found.'),
        systemName: z => z.string().optional().describe('The system name. Only when found.'),
        healthChecks: z =>
          z
            .array(z.object({ id: z.string(), name: z.string() }))
            .describe('The health checks that were assigned to the system. They are kept, unassigned.'),
      },
    },
    async handler(ctx) {
      assertConfirmed({
        confirm: ctx.input.confirm,
        action: SYSTEM_DELETE_ACTION_ID,
        what: 'a Checkstack system',
      });
      const credentials = await ctx.getInitiatorCredentials();
      const system = await resolveSystemTarget({
        caller,
        credentials,
        systemId: ctx.input.systemId,
        byName: ctx.input.byName ?? DEFAULTS.byName,
        name: ctx.input.name,
        ifMissing: ctx.input.ifMissing ?? DEFAULTS.ifMissing,
      });
      if (!system) {
        ctx.logger.info('There is no such Checkstack system; nothing to delete (ifMissing is "skip")');
        ctx.output('found', false);
        ctx.output('deleted', false);
        ctx.output('healthChecks', []);
        return;
      }

      const dependents = await listSystemDependents({ caller, credentials, systemId: system.id });
      const summary = describeDependents({ dependents });
      ctx.output('found', true);
      ctx.output('systemId', system.id);
      ctx.output('systemName', system.name);
      ctx.output('healthChecks', dependents.healthChecks);
      if (ctx.isDryRun) {
        ctx.logger.info(
          `Dry run: would delete the Checkstack system "${system.name}" (${system.id}). It has: ${summary}`,
        );
        ctx.output('deleted', false);
        return;
      }
      await deleteSystemById({ caller, credentials, systemId: system.id });
      ctx.logger.info(`Deleted the Checkstack system "${system.name}" (${system.id}). It had: ${summary}`);
      ctx.output('deleted', true);
    },
  });
