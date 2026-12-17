import { createTemplateAction } from '@backstage/plugin-scaffolder-node';

import {
  addLink,
  listSystemEnvironments,
  listSystemGroups,
  listSystemLinks,
  removeFromGroup,
  removeLink,
  resolveEnvironment,
  resolveGroup,
  setEnvironments,
  ensureInGroup,
  updateSystemFields,
} from '../checkstack';
import { CheckstackActionError } from '../client';
import { isSubset, sameSet } from './check-config';
import { example, systemUrl, type ActionDeps } from './shared';
import { resolveSystemTarget } from './targets';

export const SYSTEM_UPDATE_ACTION_ID = 'checkstack:system:update';

/** The scaffolder validates input against the JSON schema but does not apply its defaults, so the handler does. */
const DEFAULTS = { byName: false, metadataMode: 'merge', ifMissing: 'fail' } as const;

/** One change the step would make, in the order it is made. */
interface Change {
  field: string;
  log: string;
  /** Not part of the single `catalog.updateSystem` call. */
  apply?: () => Promise<void>;
}

/**
 * `checkstack:system:update`: change a Checkstack system, touching only what the
 * step sets.
 *
 * Every field is optional and compared with what the system has now: a field
 * that already matches is not written and not reported, so running the step
 * again changes nothing and reports `updated: false`. Names (`group`s,
 * `environments`) are resolved before anything is written, so a typo fails the
 * step without a half-applied update. The owning team is not changeable here.
 */
export const createSystemUpdateAction = ({ caller, baseUrl }: ActionDeps) =>
  createTemplateAction({
    id: SYSTEM_UPDATE_ACTION_ID,
    description:
      'Changes a Checkstack system (name, description, metadata, groups, environments, links) as the person who started the template. Only the fields you set change; a field that already matches is left alone. Safe to run again.',
    supportsDryRun: true,
    examples: [
      example({
        description: 'Change a system description',
        action: SYSTEM_UPDATE_ACTION_ID,
        id: 'update',
        input: { systemId: '${{ steps.system.output.systemId }}', description: 'Handles checkout and payments' },
      }),
      example({
        description: 'Rename a system found by its name and move it to another group',
        action: SYSTEM_UPDATE_ACTION_ID,
        id: 'update',
        input: {
          byName: true,
          name: '${{ parameters.oldName }}',
          newName: '${{ parameters.newName }}',
          addGroups: ['Backend services'],
          removeGroups: ['Legacy'],
        },
      }),
      example({
        description: 'Set the environments, merge metadata and add a link; skip when the system is gone',
        action: SYSTEM_UPDATE_ACTION_ID,
        id: 'update',
        input: {
          systemId: '${{ parameters.systemId }}',
          environments: ['production', 'staging'],
          metadata: { baseUrl: 'https://checkout.example.com' },
          addLinks: [{ label: 'Runbook', url: 'https://wiki.example.com/checkout' }],
          ifMissing: 'skip',
        },
      }),
    ],
    schema: {
      input: {
        systemId: z =>
          z.string().optional().describe('The system to change, e.g. the output of checkstack:system:lookup. Use this or `byName`.'),
        byName: z =>
          z
            .boolean()
            .default(DEFAULTS.byName)
            .describe('Find the system by the exact (case-insensitive) `name` instead of `systemId`. Default false.'),
        name: z =>
          z.string().optional().describe('The CURRENT name of the system, for `byName`. To rename it, set `newName`.'),
        newName: z => z.string().min(1).max(200).optional().describe('The new system name. Checkstack requires names to be unique.'),
        description: z =>
          z
            .string()
            .max(10000)
            .optional()
            .describe('The new description. An empty string clears it.'),
        groups: z =>
          z
            .array(z.string())
            .optional()
            .describe('The exact set of groups (by name) the system should be in: it joins the missing ones and leaves the others. Not with `addGroups` or `removeGroups`.'),
        addGroups: z =>
          z.array(z.string()).optional().describe('Names of existing groups to add the system to (it stays in its others).'),
        removeGroups: z =>
          z.array(z.string()).optional().describe('Names of existing groups to take the system out of.'),
        environments: z =>
          z
            .array(z.string())
            .optional()
            .describe('The exact set of environments (by name) the system is attached to. An empty list detaches it from all.'),
        metadata: z =>
          z
            .record(z.string(), z.string())
            .optional()
            .describe('Key/value fields, usable as `{{ system.metadata.<key> }}` in health-check templates. Merged into the existing fields unless `metadataMode` is `replace`.'),
        metadataMode: z =>
          z
            .enum(['merge', 'replace'])
            .default(DEFAULTS.metadataMode)
            .describe('`merge` (default) sets the given keys and keeps the others; `replace` makes `metadata` the whole set.'),
        removeMetadata: z =>
          z.array(z.string()).optional().describe('Metadata keys to remove.'),
        addLinks: z =>
          z
            .array(
              z.object({
                url: z.string().url().describe('The link target (http or https).'),
                label: z.string().max(120).optional().describe('The text shown for the link.'),
              }),
            )
            .optional()
            .describe('Links to add. A URL the system already has is skipped.'),
        removeLinks: z =>
          z.array(z.string()).optional().describe('URLs of links to remove. A URL the system does not have is skipped.'),
        ifMissing: z =>
          z
            .enum(['fail', 'skip'])
            .default(DEFAULTS.ifMissing)
            .describe('What to do when the system does not exist (or you cannot read it): `fail` the step (default) or `skip` it.'),
      },
      output: {
        found: z => z.boolean().describe('False when the system was not there and `ifMissing` is `skip`.'),
        systemId: z => z.string().optional().describe('The system id. Not set when the system was skipped.'),
        systemName: z => z.string().optional().describe('The system name after the update.'),
        url: z => z.string().optional().describe('A link to the system in Checkstack.'),
        changed: z =>
          z
            .array(z.string())
            .describe('The fields that changed: name, description, metadata, groups, environments, links. In a dry run, the fields that WOULD change.'),
        updated: z => z.boolean().describe('True when this run changed something. False when nothing needed changing, and always false in a dry run.'),
      },
    },
    async handler(ctx) {
      const credentials = await ctx.getInitiatorCredentials();
      const input = ctx.input;
      const byName = input.byName ?? DEFAULTS.byName;
      const metadataMode = input.metadataMode ?? DEFAULTS.metadataMode;
      const ifMissing = input.ifMissing ?? DEFAULTS.ifMissing;
      if (input.groups && (input.addGroups || input.removeGroups)) {
        throw new CheckstackActionError({
          code: 'checkstack-error',
          message: 'Set either `groups` (the exact set) or `addGroups` / `removeGroups`, not both.',
        });
      }

      const system = await resolveSystemTarget({
        caller,
        credentials,
        systemId: input.systemId,
        byName,
        name: input.name,
        ifMissing,
      });
      if (!system) {
        ctx.logger.info(`There is no such Checkstack system; skipping (ifMissing is "skip")`);
        ctx.output('found', false);
        ctx.output('changed', []);
        ctx.output('updated', false);
        return;
      }
      const systemId = system.id;

      // Resolve every name BEFORE changing anything.
      const wantedGroups = input.groups
        ? await Promise.all(input.groups.map(group => resolveGroup({ caller, credentials, group })))
        : undefined;
      const groupsToAdd = await Promise.all((input.addGroups ?? []).map(group => resolveGroup({ caller, credentials, group })));
      const groupsToRemove = await Promise.all((input.removeGroups ?? []).map(group => resolveGroup({ caller, credentials, group })));
      const wantedEnvironments = input.environments
        ? await Promise.all(input.environments.map(environment => resolveEnvironment({ caller, credentials, environment })))
        : undefined;

      const changes: Change[] = [];
      const fields: { name?: string; description?: string; metadata?: Record<string, unknown> } = {};

      if (input.newName !== undefined && input.newName !== system.name) {
        fields.name = input.newName;
        changes.push({ field: 'name', log: `rename "${system.name}" to "${input.newName}"` });
      }
      if (input.description !== undefined && input.description !== (system.description ?? '')) {
        fields.description = input.description;
        changes.push({ field: 'description', log: 'change the description' });
      }
      if (input.metadata !== undefined || input.removeMetadata !== undefined) {
        const stored = system.metadata ?? {};
        const base = metadataMode === 'replace' && input.metadata ? {} : { ...stored };
        const next: Record<string, unknown> = { ...base, ...(input.metadata ?? {}) };
        for (const key of input.removeMetadata ?? []) delete next[key];
        const same = isSubset({ desired: next, actual: stored }) && isSubset({ desired: stored, actual: next });
        if (!same) {
          fields.metadata = next;
          changes.push({ field: 'metadata', log: `set the metadata to ${Object.keys(next).length} field(s)` });
        }
      }

      if (wantedGroups || groupsToAdd.length > 0 || groupsToRemove.length > 0) {
        const current = await listSystemGroups({ caller, credentials, systemId });
        const currentIds = current.map(group => group.id);
        const add = wantedGroups
          ? wantedGroups.filter(group => !currentIds.includes(group.id))
          : groupsToAdd.filter(group => !currentIds.includes(group.id));
        const remove = wantedGroups
          ? current.filter(group => !wantedGroups.some(wanted => wanted.id === group.id))
          : groupsToRemove.filter(group => currentIds.includes(group.id));
        const addIds = [...new Set(add.map(group => group.id))];
        const removeIds = [...new Set(remove.map(group => group.id))].filter(id => !addIds.includes(id));
        if (addIds.length > 0 || removeIds.length > 0) {
          changes.push({
            field: 'groups',
            log: `${addIds.length > 0 ? `join ${add.map(group => `"${group.name}"`).join(', ')}` : ''}${
              addIds.length > 0 && removeIds.length > 0 ? ' and ' : ''
            }${removeIds.length > 0 ? `leave ${remove.map(group => `"${group.name}"`).join(', ')}` : ''}`,
            apply: async () => {
              for (const groupId of addIds) await ensureInGroup({ caller, credentials, systemId, groupId });
              for (const groupId of removeIds) await removeFromGroup({ caller, credentials, systemId, groupId });
            },
          });
        }
      }

      if (wantedEnvironments) {
        const current = await listSystemEnvironments({ caller, credentials, systemId });
        const wantedIds = [...new Set(wantedEnvironments.map(environment => environment.id))];
        if (!sameSet({ a: current.map(environment => environment.id), b: wantedIds })) {
          changes.push({
            field: 'environments',
            log: `set the environments to ${wantedEnvironments.length === 0 ? 'none' : wantedEnvironments.map(environment => `"${environment.name}"`).join(', ')}`,
            apply: () => setEnvironments({ caller, credentials, systemId, environmentIds: wantedIds }),
          });
        }
      }

      if (input.addLinks || input.removeLinks) {
        const current = await listSystemLinks({ caller, credentials, systemId });
        const toAdd = (input.addLinks ?? []).filter(
          (link, index, all) =>
            !current.some(existing => existing.url === link.url) && all.findIndex(other => other.url === link.url) === index,
        );
        const toRemove = current.filter(
          existing => (input.removeLinks ?? []).includes(existing.url) && !toAdd.some(link => link.url === existing.url),
        );
        if (toAdd.length > 0 || toRemove.length > 0) {
          changes.push({
            field: 'links',
            log: `${toAdd.length} link(s) added, ${toRemove.length} removed`,
            apply: async () => {
              for (const link of toAdd) await addLink({ caller, credentials, systemId, url: link.url, label: link.label });
              for (const link of toRemove) await removeLink({ caller, credentials, systemId, linkId: link.id });
            },
          });
        }
      }

      const changed = changes.map(change => change.field);
      const finalName = fields.name ?? system.name;
      const finish = ({ updated }: { updated: boolean }) => {
        ctx.output('found', true);
        ctx.output('systemId', systemId);
        ctx.output('systemName', finalName);
        ctx.output('url', systemUrl({ baseUrl, systemId }));
        ctx.output('changed', changed);
        ctx.output('updated', updated);
      };

      if (changes.length === 0) {
        ctx.logger.info(`The Checkstack system "${system.name}" already matches; nothing to change`);
        finish({ updated: false });
        return;
      }
      if (ctx.isDryRun) {
        ctx.logger.info(`Dry run: would update "${system.name}": ${changes.map(change => change.log).join('; ')}`);
        finish({ updated: false });
        return;
      }

      if (Object.keys(fields).length > 0) {
        await updateSystemFields({ caller, credentials, systemId, data: fields });
      }
      for (const change of changes) await change.apply?.();
      ctx.logger.info(`Updated the Checkstack system "${finalName}" (${systemId}): ${changes.map(change => change.log).join('; ')}`);
      finish({ updated: true });
    },
  });
