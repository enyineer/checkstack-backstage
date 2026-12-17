import { resolveSafeChildPath } from '@backstage/backend-plugin-api';
import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import { BACKSTAGE_ANNOTATION_SYSTEM_ID } from '@checkstack/backstage-plugin-common';
import { readFile, writeFile } from 'node:fs/promises';

import { getSystem } from '../checkstack';
import { CheckstackActionError } from '../client';
import { example, type ActionDeps } from './shared';
import { setSystemAnnotation } from './annotate';

export const SYSTEM_LINK_ENTITY_ACTION_ID = 'checkstack:system:link-entity';

/** The scaffolder validates input against the JSON schema but does not apply its defaults, so the handler does. */
const DEFAULTS = { path: 'catalog-info.yaml', onConflict: 'fail', verify: true } as const;

/**
 * `checkstack:system:link-entity`: link the entity a template generates to a
 * Checkstack system.
 *
 * Checkstack links a Backstage entity to a system through the
 * `checkstack.dev/system-id` annotation, which it reads from the catalog (the
 * linking is on the Checkstack side; no API call creates it). So this action
 * writes that annotation into the `catalog-info.yaml` in the template
 * workspace, before it is published or registered. It edits the YAML in place,
 * keeps comments and other documents, and is idempotent.
 */
export const createSystemLinkEntityAction = ({ caller }: ActionDeps) =>
  createTemplateAction({
    id: SYSTEM_LINK_ENTITY_ACTION_ID,
    description: `Links the entity in the workspace's catalog-info.yaml to a Checkstack system by adding the ${BACKSTAGE_ANNOTATION_SYSTEM_ID} annotation. Run it after fetch:template and before publishing and registering. Safe to run again.`,
    supportsDryRun: true,
    examples: [
      example({
        description: 'Link the generated component to the system created earlier',
        action: SYSTEM_LINK_ENTITY_ACTION_ID,
        id: 'link',
        input: { systemId: '${{ steps.system.output.systemId }}' },
      }),
      example({
        description: 'Link one entity of a multi-entity catalog file in a sub-directory',
        action: SYSTEM_LINK_ENTITY_ACTION_ID,
        id: 'link',
        input: {
          systemId: '${{ steps.system.output.systemId }}',
          path: 'service/catalog-info.yaml',
          entityName: '${{ parameters.name }}',
        },
      }),
    ],
    schema: {
      input: {
        systemId: z =>
          z.string().min(1).describe('The Checkstack system to link, e.g. the output of checkstack:system:create or checkstack:system:lookup.'),
        path: z =>
          z
            .string()
            .min(1)
            .default(DEFAULTS.path)
            .describe('The catalog file in the workspace, relative to its root. Default `catalog-info.yaml`.'),
        entityName: z =>
          z
            .string()
            .optional()
            .describe('The `metadata.name` of the entity to link. Required when the file holds several entities.'),
        onConflict: z =>
          z
            .enum(['fail', 'replace'])
            .default(DEFAULTS.onConflict)
            .describe('What to do when the entity is already linked to a different system: `fail` (default) or `replace` it.'),
        verify: z =>
          z
            .boolean()
            .default(DEFAULTS.verify)
            .describe('Check that the system exists and you can read it before writing. Default true.'),
      },
      output: {
        annotation: z => z.string().describe(`The annotation that was set (${BACKSTAGE_ANNOTATION_SYSTEM_ID}).`),
        systemId: z => z.string().describe('The linked system id.'),
        entityName: z => z.string().describe('The `metadata.name` of the entity that was linked.'),
        changed: z => z.boolean().describe('False when the entity already carried this link.'),
        path: z => z.string().describe('The catalog file, relative to the workspace.'),
      },
    },
    async handler(ctx) {
      const { systemId, entityName } = ctx.input;
      const path = ctx.input.path ?? DEFAULTS.path;
      const onConflict = ctx.input.onConflict ?? DEFAULTS.onConflict;
      const verify = ctx.input.verify ?? DEFAULTS.verify;
      if (verify) {
        const credentials = await ctx.getInitiatorCredentials();
        // A dry run of a template that creates the system would pass a
        // placeholder id; there is nothing to verify then.
        if (!(ctx.isDryRun && /^0{8}-/.test(systemId))) {
          await getSystem({ caller, credentials, systemId });
        }
      }

      const file = resolveSafeChildPath(ctx.workspacePath, path);
      let source: string;
      try {
        source = await readFile(file, 'utf8');
      } catch {
        throw new CheckstackActionError({
          code: 'checkstack-error',
          message: `There is no ${path} in the workspace. Run fetch:template (or whichever step creates the catalog file) before this step.`,
        });
      }

      const result = setSystemAnnotation({ source, systemId, entityName, onConflict });
      if (!result.ok) {
        throw new CheckstackActionError({ code: 'checkstack-error', message: result.message });
      }
      if (result.changed && !ctx.isDryRun) {
        await writeFile(file, result.source, 'utf8');
      }
      ctx.logger.info(
        result.changed
          ? `${ctx.isDryRun ? 'Dry run: would link' : 'Linked'} "${result.entityName}" to the Checkstack system ${systemId} in ${path}`
          : `"${result.entityName}" in ${path} is already linked to ${systemId}`,
      );
      ctx.output('annotation', BACKSTAGE_ANNOTATION_SYSTEM_ID);
      ctx.output('systemId', systemId);
      ctx.output('entityName', result.entityName);
      ctx.output('changed', result.changed);
      ctx.output('path', path);
    },
  });
