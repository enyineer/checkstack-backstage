import { z } from 'zod';

import { diffAgainstLive, normalizeSchema } from './schema-compare';

/**
 * Hermetic proof that the parity comparison catches real drift and ignores
 * presentation. The live suite relies on these two properties.
 */
describe('diffAgainstLive', () => {
  const mine = z.object({
    surface: z.enum(['entity-section', 'home']),
    entityRef: z.string().min(1).max(256).optional(),
  });
  const liveSchema = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: {
      surface: { type: 'string', enum: ['entity-section', 'home'], description: 'where' },
      entityRef: { type: 'string', minLength: 1, maxLength: 256, description: 'a ref' },
    },
    required: ['surface'],
  };

  it('ignores annotations and $schema', () => {
    expect(diffAgainstLive({ zodSchema: mine, io: 'input', live: liveSchema })).toEqual([]);
  });

  it('reports a changed enum value', () => {
    const drifted = structuredClone(liveSchema);
    drifted.properties.surface.enum = ['entity-section', 'home', 'sidebar'];
    expect(diffAgainstLive({ zodSchema: mine, io: 'input', live: drifted })).toHaveLength(1);
  });

  it('reports a changed bound and a new required field', () => {
    const bound = structuredClone(liveSchema);
    bound.properties.entityRef.maxLength = 128;
    expect(diffAgainstLive({ zodSchema: mine, io: 'input', live: bound })).toHaveLength(1);
    const required = { ...structuredClone(liveSchema), required: ['surface', 'entityRef'] };
    expect(diffAgainstLive({ zodSchema: mine, io: 'input', live: required })).toHaveLength(1);
  });

  it('is not fooled by a property that is itself named description', () => {
    const withDescription = z.object({ description: z.string() });
    const same = {
      type: 'object',
      properties: { description: { type: 'string' } },
      required: ['description'],
    };
    expect(diffAgainstLive({ zodSchema: withDescription, io: 'input', live: same })).toEqual([]);
    expect(
      diffAgainstLive({
        zodSchema: withDescription,
        io: 'input',
        live: { type: 'object', properties: {} },
      }),
    ).toHaveLength(1);
  });

  it('matches recursive schemas whose $defs were named differently', () => {
    const node: z.ZodType = z.lazy(() =>
      z.object({ type: z.string(), children: z.array(node).optional() }),
    );
    const live = z.toJSONSchema(node, { io: 'output', unrepresentable: 'any' });
    const renamed = JSON.parse(JSON.stringify(live).replaceAll('__schema0', 'WidgetLayoutNode'));
    expect(diffAgainstLive({ zodSchema: node, io: 'output', live: renamed })).toEqual([]);
  });

  it('normalizes key order', () => {
    expect(normalizeSchema({ schema: { b: 1, a: 2 } })).toEqual({ a: 2, b: 1 });
  });
});
