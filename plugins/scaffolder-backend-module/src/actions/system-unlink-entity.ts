import { resolveSafeChildPath } from '@backstage/backend-plugin-api';
import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import { BACKSTAGE_ANNOTATION_SYSTEM_ID } from '@checkstack/backstage-plugin-common';
import { readFile, writeFile } from 'node:fs/promises';

import { CheckstackActionError } from '../client';
import { removeSystemAnnotation } from './annotate';
import { example, type ActionDeps } from './shared';

export const SYSTEM_UNLINK_ENTITY_ACTION_ID = 'checkstack:system:unlink-entity';

/** The scaffolder validates input against the JSON schema but does not apply its defaults, so the handler does. */
const DEFAULTS = { path: 'catalog-info.yaml' } as const;

/**
 * `checkstack:system:unlink-entity`: the inverse of `checkstack:system:link-entity`.
 * Removes the `checkstack.dev/system-id` annotation from the entity in the
 * workspace's `catalog-info.yaml`. It edits the YAML in place, keeps comments
 * and the other entities, and does nothing when the annotation is not there.
 * No Checkstack call is made (the link lives in the file).
 */
export const createSystemUnlinkEntityAction = (_deps: ActionDeps) =>
  createTemplateAction({
    id: SYSTEM_UNLINK_ENTITY_ACTION_ID,
    description: `Removes the ${BACKSTAGE_ANNOTATION_SYSTEM_ID} annotation from the entity in the workspace's catalog-info.yaml, the inverse of checkstack:system:link-entity. Run it on a checked-out repository before committing the change. Safe to run again.`,
    supportsDryRun: true,
    examples: [
      example({
        description: 'Unlink the component in the repository that was just fetched',
        action: SYSTEM_UNLINK_ENTITY_ACTION_ID,
        id: 'unlink',
        input: {},
      }),
      example({
        description: 'Only unlink it when it still points at the system that is being deleted',
        action: SYSTEM_UNLINK_ENTITY_ACTION_ID,
        id: 'unlink',
        input: {
          systemId: '${{ parameters.systemId }}',
          path: 'service/catalog-info.yaml',
          entityName: '${{ parameters.name }}',
        },
      }),
    ],
    schema: {
      input: {
        path: z =>
          z
            .string()
            .min(1)
            .default(DEFAULTS.path)
            .describe('The catalog file in the workspace, relative to its root. Default `catalog-info.yaml`.'),
        entityName: z =>
          z.string().optional().describe('The `metadata.name` of the entity to unlink. Required when the file holds several entities.'),
        systemId: z =>
          z
            .string()
            .optional()
            .describe('Only remove the link when it points at this system. A link to another system is left alone (`changed: false`).'),
      },
      output: {
        annotation: z => z.string().describe(`The annotation that was removed (${BACKSTAGE_ANNOTATION_SYSTEM_ID}).`),
        entityName: z => z.string().describe('The `metadata.name` of the entity.'),
        changed: z => z.boolean().describe('False when the entity had no link (or a link to another system than `systemId`).'),
        previousSystemId: z => z.string().optional().describe('The system the entity was linked to, when it had the annotation.'),
        path: z => z.string().describe('The catalog file, relative to the workspace.'),
      },
    },
    async handler(ctx) {
      const path = ctx.input.path ?? DEFAULTS.path;
      const file = resolveSafeChildPath(ctx.workspacePath, path);
      let source: string;
      try {
        source = await readFile(file, 'utf8');
      } catch {
        throw new CheckstackActionError({
          code: 'checkstack-error',
          message: `There is no ${path} in the workspace. Fetch the repository (fetch:plain) before this step.`,
        });
      }
      const result = removeSystemAnnotation({
        source,
        systemId: ctx.input.systemId,
        entityName: ctx.input.entityName,
      });
      if (!result.ok) {
        throw new CheckstackActionError({ code: 'checkstack-error', message: result.message });
      }
      if (result.changed && !ctx.isDryRun) {
        await writeFile(file, result.source, 'utf8');
      }
      ctx.logger.info(describeUnlink({ result, path, dryRun: Boolean(ctx.isDryRun), systemId: ctx.input.systemId }));
      ctx.output('annotation', BACKSTAGE_ANNOTATION_SYSTEM_ID);
      ctx.output('entityName', result.entityName);
      ctx.output('changed', result.changed);
      if (result.previousSystemId) ctx.output('previousSystemId', result.previousSystemId);
      ctx.output('path', path);
    },
  });

function describeUnlink({
  result,
  path,
  dryRun,
  systemId,
}: {
  result: { changed: boolean; entityName: string; previousSystemId?: string };
  path: string;
  dryRun: boolean;
  systemId?: string;
}): string {
  if (result.changed) {
    return `${dryRun ? 'Dry run: would unlink' : 'Unlinked'} "${result.entityName}" from the Checkstack system ${result.previousSystemId} in ${path}`;
  }
  if (result.previousSystemId) {
    return `"${result.entityName}" in ${path} is linked to ${result.previousSystemId}, not ${systemId}; leaving it`;
  }
  return `"${result.entityName}" in ${path} has no Checkstack link; nothing to remove`;
}
