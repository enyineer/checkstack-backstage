import { BACKSTAGE_ANNOTATION_SYSTEM_ID } from '@checkstack/backstage-plugin-common';
import { isMap, isScalar, parseAllDocuments, type Document } from 'yaml';

/**
 * Set `checkstack.dev/system-id` on one entity of a (multi-document) catalog
 * file, as a pure string-to-string edit. Comments, key order and the other
 * documents are preserved.
 */
export type AnnotateResult =
  | { ok: true; source: string; changed: boolean; entityName: string }
  | { ok: false; message: string };

const nameOf = (doc: Document.Parsed): string | undefined => {
  const name = doc.getIn(['metadata', 'name']);
  if (typeof name === 'string') return name;
  return isScalar(name) ? String(name.value) : undefined;
};

type Picked =
  | { ok: true; documents: Document.Parsed[]; target: Document.Parsed; entityName: string }
  | { ok: false; message: string };

/** Parse a catalog file and pick the one entity a step names. */
function pickEntity({ source, entityName }: { source: string; entityName?: string }): Picked {
  const documents = parseAllDocuments(source);
  const failed = documents.find(doc => doc.errors.length > 0);
  if (failed) {
    return { ok: false, message: `The catalog file is not valid YAML: ${failed.errors[0].message}` };
  }
  const entities = documents.filter(doc => isMap(doc.contents) && nameOf(doc) !== undefined);
  if (entities.length === 0) {
    return { ok: false, message: 'The catalog file holds no entity (a document with metadata.name).' };
  }
  const names = entities.map(doc => nameOf(doc) as string);
  let target: Document.Parsed | undefined;
  if (entityName) {
    target = entities.find(doc => nameOf(doc) === entityName);
    if (!target) {
      return {
        ok: false,
        message: `The catalog file has no entity named "${entityName}". It has: ${names.join(', ')}.`,
      };
    }
  } else if (entities.length === 1) {
    target = entities[0];
  } else {
    return {
      ok: false,
      message: `The catalog file holds ${entities.length} entities (${names.join(', ')}); set entityName to choose one.`,
    };
  }
  return { ok: true, documents, target, entityName: nameOf(target) as string };
}

export function setSystemAnnotation({
  source,
  systemId,
  entityName,
  onConflict,
}: {
  source: string;
  systemId: string;
  entityName?: string;
  onConflict: 'fail' | 'replace';
}): AnnotateResult {
  const picked = pickEntity({ source, entityName });
  if (!picked.ok) return picked;
  const { documents, target, entityName: resolvedName } = picked;
  const key = ['metadata', 'annotations', BACKSTAGE_ANNOTATION_SYSTEM_ID];
  const current = target.getIn(key);
  const currentValue = isScalar(current) ? current.value : current;
  if (currentValue === systemId) {
    return { ok: true, source, changed: false, entityName: resolvedName };
  }
  if (currentValue !== undefined && onConflict === 'fail') {
    return {
      ok: false,
      message: `"${resolvedName}" is already linked to the Checkstack system ${String(currentValue)}. Set onConflict to "replace" to link it to ${systemId} instead.`,
    };
  }
  target.setIn(key, systemId);
  // Re-serialise every document; each keeps its own `---` marker, comments and order.
  const out = documents.map(doc => String(doc));
  return { ok: true, source: out.join(''), changed: true, entityName: resolvedName };
}

export type UnannotateResult =
  | {
      ok: true;
      source: string;
      changed: boolean;
      entityName: string;
      /** The system the entity was linked to, when it carried the annotation. */
      previousSystemId?: string;
    }
  | { ok: false; message: string };

/**
 * Remove `checkstack.dev/system-id` from one entity, as a string-to-string
 * edit that keeps comments, key order and the other documents. A no-op when the
 * entity does not carry it, or (with `systemId`) carries a DIFFERENT system.
 */
export function removeSystemAnnotation({
  source,
  systemId,
  entityName,
}: {
  source: string;
  systemId?: string;
  entityName?: string;
}): UnannotateResult {
  const picked = pickEntity({ source, entityName });
  if (!picked.ok) return picked;
  const { documents, target, entityName: resolvedName } = picked;
  const key = ['metadata', 'annotations', BACKSTAGE_ANNOTATION_SYSTEM_ID];
  const current = target.getIn(key);
  const currentValue = isScalar(current) ? current.value : current;
  if (currentValue === undefined) {
    return { ok: true, source, changed: false, entityName: resolvedName };
  }
  const previousSystemId = String(currentValue);
  if (systemId !== undefined && previousSystemId !== systemId) {
    return { ok: true, source, changed: false, entityName: resolvedName, previousSystemId };
  }
  target.deleteIn(key);
  const annotations = target.getIn(['metadata', 'annotations']);
  if (isMap(annotations) && annotations.items.length === 0) {
    target.deleteIn(['metadata', 'annotations']);
  }
  const out = documents.map(doc => String(doc));
  return { ok: true, source: out.join(''), changed: true, entityName: resolvedName, previousSystemId };
}
