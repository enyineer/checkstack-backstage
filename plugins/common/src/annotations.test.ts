import {
  BACKSTAGE_ANNOTATION_IMPORT,
  BACKSTAGE_ANNOTATION_SYSTEM_ID,
  BACKSTAGE_ANNOTATIONS,
  isImportAnnotationEnabled,
} from './annotations';

describe('checkstack annotations', () => {
  it('uses the frozen annotation names', () => {
    expect(BACKSTAGE_ANNOTATION_SYSTEM_ID).toBe('checkstack.dev/system-id');
    expect(BACKSTAGE_ANNOTATION_IMPORT).toBe('checkstack.dev/import');
    expect(BACKSTAGE_ANNOTATIONS).toEqual({
      systemId: 'checkstack.dev/system-id',
      import: 'checkstack.dev/import',
    });
  });

  it('opts in to import only for the exact value "true"', () => {
    expect(isImportAnnotationEnabled({ value: 'true' })).toBe(true);
    expect(isImportAnnotationEnabled({ value: ' TRUE ' })).toBe(true);
    expect(isImportAnnotationEnabled({ value: 'True' })).toBe(true);
    expect(isImportAnnotationEnabled({ value: 'yes' })).toBe(false);
    expect(isImportAnnotationEnabled({ value: '1' })).toBe(false);
    expect(isImportAnnotationEnabled({ value: undefined })).toBe(false);
  });
});
