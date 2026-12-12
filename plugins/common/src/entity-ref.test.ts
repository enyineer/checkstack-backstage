import {
  backstageEntityRefSchema,
  backstageSourceRef,
  formatBackstageEntityRef,
  isBackstageRefSegment,
  parseBackstageEntityRef,
} from './entity-ref';

describe('backstage entity refs', () => {
  it('parses a canonical ref', () => {
    expect(parseBackstageEntityRef({ ref: 'component:default/payments-api' })).toEqual({
      kind: 'component',
      namespace: 'default',
      name: 'payments-api',
    });
  });

  it('rejects malformed refs without throwing', () => {
    expect(parseBackstageEntityRef({ ref: '' })).toBeUndefined();
    expect(parseBackstageEntityRef({ ref: 'component' })).toBeUndefined();
    expect(parseBackstageEntityRef({ ref: ':default/x' })).toBeUndefined();
    expect(parseBackstageEntityRef({ ref: 'component:/x' })).toBeUndefined();
    expect(parseBackstageEntityRef({ ref: 'component:default/' })).toBeUndefined();
    expect(parseBackstageEntityRef({ ref: 'component:default/a b' })).toBeUndefined();
  });

  it('round-trips through format', () => {
    const parsed = parseBackstageEntityRef({ ref: 'system:default/payments' });
    expect(parsed).toBeDefined();
    if (!parsed) throw new Error('expected ref to parse');
    expect(formatBackstageEntityRef({ ref: parsed })).toBe('system:default/payments');
  });

  it('derives the source-agnostic provenance identity', () => {
    const parsed = parseBackstageEntityRef({ ref: 'component:default/payments-api' });
    if (!parsed) throw new Error('expected ref to parse');
    expect(backstageSourceRef({ ref: parsed })).toBe(
      'backstage:default/component/payments-api',
    );
  });

  it('validates refs with the zod schema', () => {
    expect(backstageEntityRefSchema.safeParse('component:default/x').success).toBe(true);
    expect(backstageEntityRefSchema.safeParse('nope').success).toBe(false);
  });

  it('accepts the documented ref segment grammar', () => {
    expect(isBackstageRefSegment({ value: 'a.b-c_1' })).toBe(true);
    expect(isBackstageRefSegment({ value: '-leading' })).toBe(false);
  });
});
