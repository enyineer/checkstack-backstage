import type { EntityLink } from '@checkstack/backstage-plugin-common';

import { linkBarModel } from './linkBarModel';

const link = (overrides: Partial<EntityLink>): EntityLink => ({
  entityRef: 'component:default/checkout-api',
  systemId: 's1',
  systemName: 'Checkout',
  provenance: 'annotation',
  verified: false,
  environment: 'production',
  ...overrides,
});

describe('linkBarModel', () => {
  it('prefers an applied link, even when a suggestion comes first', () => {
    const model = linkBarModel({
      links: [
        link({ provenance: 'suggestion', systemId: 's2', systemName: 'Checkout API' }),
        link({ provenance: 'imported' }),
      ],
    });
    expect(model.applied?.systemId).toBe('s1');
    expect(model.suggested).toBeUndefined();
  });

  it('offers a suggestion only while nothing is applied, and never calls it a link', () => {
    const model = linkBarModel({
      links: [link({ provenance: 'suggestion', systemId: 's2', systemName: 'Checkout API' })],
    });
    expect(model.applied).toBeUndefined();
    expect(model.suggested?.systemName).toBe('Checkout API');
  });

  it('is empty without links', () => {
    expect(linkBarModel({ links: [] })).toEqual({ suggested: undefined });
  });
});
