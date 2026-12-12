import {
  BACKSTAGE_ANNOTATION_IMPORT,
  BACKSTAGE_ANNOTATION_SYSTEM_ID,
  isImportAnnotationEnabled,
} from '@checkstack/backstage-plugin-common';
import type { Entity } from '@backstage/catalog-model';
import type {
  CatalogProcessor,
  CatalogProcessorCache,
  CatalogProcessorEmit,
  LocationSpec,
} from '@backstage/plugin-catalog-node';
import { processingResult } from '@backstage/plugin-catalog-node';

/**
 * The Checkstack catalog annotation processor.
 *
 * Per Backstage's processor rules, a catalog processor must NOT make external
 * calls and cannot write an entity back to its source. This processor therefore
 * only READS the two Checkstack annotations, validates the system id shape and
 * reports a malformed one as an entity error. Linking and import happen on the
 * Checkstack side, which pulls the catalog as a service account.
 */

const SYSTEM_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export class CheckstackAnnotationProcessor implements CatalogProcessor {
  getProcessorName(): string {
    return 'checkstack-annotation-processor';
  }

  async preProcessEntity(
    entity: Entity,
    location: LocationSpec,
    emit: CatalogProcessorEmit,
    _originLocation: LocationSpec,
    _cache: CatalogProcessorCache,
  ): Promise<Entity> {
    const annotations = entity.metadata.annotations;
    if (!annotations) return entity;

    const systemId = annotations[BACKSTAGE_ANNOTATION_SYSTEM_ID];
    if (systemId !== undefined && !SYSTEM_ID_PATTERN.test(systemId.trim())) {
      emit(
        processingResult.generalError(
          location,
          `Invalid ${BACKSTAGE_ANNOTATION_SYSTEM_ID} annotation "${systemId}": expected a Checkstack system id.`,
        ),
      );
    }

    const importValue = annotations[BACKSTAGE_ANNOTATION_IMPORT];
    if (importValue !== undefined && !isImportAnnotationEnabled({ value: importValue })) {
      // Only the exact value "true" opts in. Anything else is not an error, it
      // simply does not import, so a typo never silently creates a system.
      return entity;
    }

    return entity;
  }
}
