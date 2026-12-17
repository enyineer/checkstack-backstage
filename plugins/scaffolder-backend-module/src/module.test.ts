import { createCheckstackActions } from './module';
import type { CheckstackActionsClient } from './client';

describe('createCheckstackActions', () => {
  it('builds the ten checkstack actions the module registers', () => {
    const caller = { call: jest.fn() } as unknown as CheckstackActionsClient;
    const ids = createCheckstackActions({
      caller,
      baseUrl: 'https://checkstack.example',
    })
      .map(action => action.id)
      .sort();
    expect(ids).toEqual([
      'checkstack:healthcheck:create',
      'checkstack:healthcheck:delete',
      'checkstack:healthcheck:detach',
      'checkstack:healthcheck:update',
      'checkstack:system:create',
      'checkstack:system:delete',
      'checkstack:system:link-entity',
      'checkstack:system:lookup',
      'checkstack:system:unlink-entity',
      'checkstack:system:update',
    ]);
  });
});
