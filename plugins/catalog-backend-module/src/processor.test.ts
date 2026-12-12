import type { Entity } from '@backstage/catalog-model';
import type { CatalogProcessorResult } from '@backstage/plugin-catalog-node';

import { CheckstackAnnotationProcessor } from './processor';

const location = { type: 'url', target: 'https://github.com/acme/catalog-info.yaml' };

const entity = ({
  annotations,
}: {
  annotations?: Record<string, string>;
}): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: { name: 'payments-api', annotations },
  spec: { type: 'service', owner: 'payments-team', lifecycle: 'production' },
});

const run = async ({ annotations }: { annotations?: Record<string, string> }) => {
  const emitted: CatalogProcessorResult[] = [];
  const processor = new CheckstackAnnotationProcessor();
  const result = await processor.preProcessEntity(
    entity({ annotations }),
    location,
    item => emitted.push(item),
    location,
    { get: async () => undefined, set: async () => undefined },
  );
  return { result, emitted };
};

describe('CheckstackAnnotationProcessor', () => {
  it('names itself', () => {
    expect(new CheckstackAnnotationProcessor().getProcessorName()).toBe(
      'checkstack-annotation-processor',
    );
  });

  it('leaves an entity without annotations untouched and emits nothing', async () => {
    const { result, emitted } = await run({});
    expect(emitted).toEqual([]);
    expect(result.metadata.name).toBe('payments-api');
  });

  it('accepts a valid system id annotation without emitting anything', async () => {
    const { emitted } = await run({
      annotations: { 'checkstack.dev/system-id': 'sys_payments' },
    });
    expect(emitted).toEqual([]);
  });

  it('reports a malformed system id as an entity error', async () => {
    const { emitted } = await run({
      annotations: { 'checkstack.dev/system-id': 'not a valid id!' },
    });
    expect(emitted).toHaveLength(1);
    const result = emitted[0];
    if (result.type !== 'error') throw new Error('expected an error result');
    expect(result.error.message).toContain('checkstack.dev/system-id');
  });

  it('does not treat a non-"true" import annotation as an error', async () => {
    const { emitted } = await run({
      annotations: { 'checkstack.dev/import': 'yes' },
    });
    expect(emitted).toEqual([]);
  });
});
