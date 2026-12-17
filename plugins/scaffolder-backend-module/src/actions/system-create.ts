import { createTemplateAction } from '@backstage/plugin-scaffolder-node';

import {
  createSystem,
  ensureEnvironments,
  ensureInGroup,
  ensureLink,
  findSystemByName,
  resolveEnvironment,
  resolveGroup,
  resolveTeam,
} from '../checkstack';
import { CheckstackActionError } from '../client';
import { DRY_RUN_SYSTEM_ID, example, systemUrl, type ActionDeps } from './shared';

export const SYSTEM_CREATE_ACTION_ID = 'checkstack:system:create';

/** The scaffolder validates input against the JSON schema but does not apply its defaults, so the handler does. */
const DEFAULTS = { ifExists: 'reuse' } as const;

/**
 * `checkstack:system:create`: create a Checkstack system, or reuse the one with
 * that name, and place it in a group, environments and with links.
 *
 * Idempotent on the system name (Checkstack requires system names to be unique):
 * running the template again finds the system, adds only what is missing and
 * reports `created: false`, so it never makes a duplicate.
 */
export const createSystemCreateAction = ({ caller, baseUrl }: ActionDeps) =>
  createTemplateAction({
    id: SYSTEM_CREATE_ACTION_ID,
    description:
      'Creates a Checkstack system (or reuses the one with that name) as the person who started the template, and optionally places it in a group and environments and adds links. Safe to run again.',
    supportsDryRun: true,
    examples: [
      example({
        description: 'Create a system for a new service',
        action: SYSTEM_CREATE_ACTION_ID,
        id: 'system',
        input: {
          name: '${{ parameters.name }}',
          description: '${{ parameters.description }}',
        },
      }),
      example({
        description: 'Create a system owned by a team, in a group and an environment',
        action: SYSTEM_CREATE_ACTION_ID,
        id: 'system',
        input: {
          name: '${{ parameters.name }}',
          team: 'Payments',
          group: 'Backend services',
          environments: ['production'],
          links: [
            {
              label: 'Backstage',
              url: 'https://backstage.example.com/catalog/default/component/${{ parameters.name }}',
            },
          ],
        },
      }),
      example({
        description: 'Fail instead of reusing a system that already exists',
        action: SYSTEM_CREATE_ACTION_ID,
        id: 'system',
        input: { name: '${{ parameters.name }}', ifExists: 'fail' },
      }),
    ],
    schema: {
      input: {
        name: z =>
          z
            .string()
            .min(1)
            .max(200)
            .describe('The system name. Checkstack requires it to be unique; it is also the idempotency key.'),
        description: z =>
          z.string().max(10000).optional().describe('What the system is and does.'),
        team: z =>
          z
            .string()
            .optional()
            .describe(
              'The name of the team that owns the new system. Required when you only have a team grant (no global Checkstack rule). Ignored for a system that already exists.',
            ),
        teamId: z =>
          z
            .string()
            .optional()
            .describe('The team id instead of its name. `team` and `teamId` are mutually exclusive.'),
        group: z =>
          z
            .string()
            .optional()
            .describe('The name of an existing group to put the system in.'),
        environments: z =>
          z
            .array(z.string())
            .optional()
            .describe('The names of existing environments to attach the system to (added to the ones it has).'),
        metadata: z =>
          z
            .record(z.string(), z.string())
            .optional()
            .describe(
              'Key/value fields stored on a NEW system, available to health-check templates as `{{ system.metadata.<key> }}`, e.g. `baseUrl`.',
            ),
        links: z =>
          z
            .array(
              z.object({
                url: z.string().url().describe('The link target (http or https).'),
                label: z.string().max(120).optional().describe('The text shown for the link.'),
              }),
            )
            .optional()
            .describe('Links to show on the system, e.g. its Backstage page. A URL the system already has is skipped.'),
        ifExists: z =>
          z
            .enum(['reuse', 'fail'])
            .default(DEFAULTS.ifExists)
            .describe('What to do when a system with that name exists: `reuse` it (default) or `fail` the step.'),
      },
      output: {
        systemId: z => z.string().describe('The system id (a placeholder UUID in a dry run for a system that does not exist yet).'),
        systemName: z => z.string().describe('The system name.'),
        url: z => z.string().describe('A link to the system in Checkstack.'),
        created: z => z.boolean().describe('True when this run created the system, false when it already existed.'),
      },
    },
    async handler(ctx) {
      const credentials = await ctx.getInitiatorCredentials();
      const { name, description, team, teamId, group, environments, metadata, links } = ctx.input;
      const ifExists = ctx.input.ifExists ?? DEFAULTS.ifExists;
      if (team && teamId) {
        throw new CheckstackActionError({
          code: 'checkstack-error',
          message: 'Set either `team` or `teamId`, not both.',
        });
      }

      const existing = await findSystemByName({ caller, credentials, name });
      if (existing && ifExists === 'fail') {
        throw new CheckstackActionError({
          code: 'checkstack-error',
          message: `A Checkstack system named "${existing.name}" already exists (${existing.id}) and ifExists is "fail".`,
        });
      }

      // Resolve every name BEFORE changing anything, so a typo in `group` fails
      // the step instead of leaving a half-configured system behind.
      const resolvedTeamId =
        teamId ?? (team ? (await resolveTeam({ caller, credentials, team })).id : undefined);
      const groupId = group ? (await resolveGroup({ caller, credentials, group })).id : undefined;
      const environmentIds = environments
        ? await Promise.all(
            environments.map(
              async environment =>
                (await resolveEnvironment({ caller, credentials, environment })).id,
            ),
          )
        : [];

      if (ctx.isDryRun) {
        const id = existing?.id ?? DRY_RUN_SYSTEM_ID;
        ctx.logger.info(
          existing
            ? `Dry run: would reuse the Checkstack system "${existing.name}" (${existing.id})`
            : `Dry run: would create the Checkstack system "${name}"`,
        );
        ctx.output('systemId', id);
        ctx.output('systemName', existing?.name ?? name);
        ctx.output('url', systemUrl({ baseUrl, systemId: id }));
        ctx.output('created', false);
        return;
      }

      const system =
        existing ??
        (await createSystem({
          caller,
          credentials,
          name,
          description,
          metadata,
          teamId: resolvedTeamId,
        }));
      ctx.logger.info(
        existing
          ? `The Checkstack system "${system.name}" already exists (${system.id}); reusing it`
          : `Created the Checkstack system "${system.name}" (${system.id})`,
      );

      if (groupId && (await ensureInGroup({ caller, credentials, systemId: system.id, groupId }))) {
        ctx.logger.info(`Added the system to the group "${group}"`);
      }
      if (
        environmentIds.length > 0 &&
        (await ensureEnvironments({ caller, credentials, systemId: system.id, environmentIds }))
      ) {
        ctx.logger.info(`Attached the system to: ${(environments ?? []).join(', ')}`);
      }
      for (const link of links ?? []) {
        if (
          await ensureLink({
            caller,
            credentials,
            systemId: system.id,
            url: link.url,
            label: link.label,
          })
        ) {
          ctx.logger.info(`Added the link ${link.url}`);
        }
      }

      ctx.output('systemId', system.id);
      ctx.output('systemName', system.name);
      ctx.output('url', systemUrl({ baseUrl, systemId: system.id }));
      ctx.output('created', !existing);
    },
  });
