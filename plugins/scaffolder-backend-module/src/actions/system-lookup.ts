import { createTemplateAction } from '@backstage/plugin-scaffolder-node';

import { CheckstackActionError } from '../client';
import { findSystemByName } from '../checkstack';
import { example, systemUrl, type ActionDeps } from './shared';

export const SYSTEM_LOOKUP_ACTION_ID = 'checkstack:system:lookup';

/** The scaffolder validates input against the JSON schema but does not apply its defaults, so the handler does. */
const DEFAULTS = { failIfMissing: false } as const;

/**
 * `checkstack:system:lookup`: find a Checkstack system by name, for templates
 * that should reuse an existing system instead of creating one. Read-only.
 */
export const createSystemLookupAction = ({ caller, baseUrl }: ActionDeps) =>
  createTemplateAction({
    id: SYSTEM_LOOKUP_ACTION_ID,
    description:
      'Finds a Checkstack system by its exact name, as the person who started the template. Read-only.',
    supportsDryRun: true,
    examples: [
      example({
        description: 'Look up the system a service should reuse',
        action: SYSTEM_LOOKUP_ACTION_ID,
        id: 'lookup',
        input: { name: "${{ parameters.systemName }}" },
      }),
      example({
        description: 'Fail the run when the system does not exist',
        action: SYSTEM_LOOKUP_ACTION_ID,
        id: 'lookup',
        input: { name: 'Checkout', failIfMissing: true },
      }),
    ],
    schema: {
      input: {
        name: z =>
          z
            .string()
            .min(1)
            .describe('The exact name of the system (case-insensitive).'),
        failIfMissing: z =>
          z
            .boolean()
            .default(DEFAULTS.failIfMissing)
            .describe('Fail the step when there is no such system. Default false.'),
      },
      output: {
        found: z => z.boolean().describe('Whether a system with that name exists and you can read it.'),
        systemId: z => z.string().optional().describe('The system id. Only when found.'),
        systemName: z => z.string().optional().describe('The system name as Checkstack spells it. Only when found.'),
        url: z => z.string().optional().describe('A link to the system in Checkstack. Only when found.'),
      },
    },
    async handler(ctx) {
      const credentials = await ctx.getInitiatorCredentials();
      const { name, failIfMissing = DEFAULTS.failIfMissing } = ctx.input;
      const system = await findSystemByName({ caller, credentials, name });
      if (!system) {
        if (failIfMissing) {
          throw new CheckstackActionError({
            code: 'checkstack-error',
            message: `There is no Checkstack system named "${name}" that you can read.`,
          });
        }
        ctx.logger.info(`No Checkstack system named "${name}"`);
        ctx.output('found', false);
        return;
      }
      ctx.logger.info(`Found the Checkstack system "${system.name}" (${system.id})`);
      ctx.output('found', true);
      ctx.output('systemId', system.id);
      ctx.output('systemName', system.name);
      ctx.output('url', systemUrl({ baseUrl, systemId: system.id }));
    },
  });
