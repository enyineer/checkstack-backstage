import { startTestBackend } from '@backstage/backend-test-utils';
import { scaffolderActionsExtensionPoint } from '@backstage/plugin-scaffolder-node';

import { scaffolderModuleCheckstack } from './module';

describe('scaffolderModuleCheckstack', () => {
  it('registers the ten checkstack actions with the scaffolder', async () => {
    const addActions = jest.fn();
    await startTestBackend({
      extensionPoints: [[scaffolderActionsExtensionPoint, { addActions }]],
      features: [scaffolderModuleCheckstack],
    });
    expect(addActions).toHaveBeenCalledTimes(1);
    const ids = (addActions.mock.calls[0] as Array<{ id: string }>).map(action => action.id).sort();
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
