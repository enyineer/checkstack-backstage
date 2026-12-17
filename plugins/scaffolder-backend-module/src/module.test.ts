import { startTestBackend } from '@backstage/backend-test-utils';
import { scaffolderActionsExtensionPoint } from '@backstage/plugin-scaffolder-node';

import { scaffolderModuleCheckstack } from './module';

describe('scaffolderModuleCheckstack', () => {
  it('registers the four checkstack actions with the scaffolder', async () => {
    const addActions = jest.fn();
    await startTestBackend({
      extensionPoints: [[scaffolderActionsExtensionPoint, { addActions }]],
      features: [scaffolderModuleCheckstack],
    });
    expect(addActions).toHaveBeenCalledTimes(1);
    const ids = (addActions.mock.calls[0] as Array<{ id: string }>).map(action => action.id).sort();
    expect(ids).toEqual([
      'checkstack:healthcheck:create',
      'checkstack:system:create',
      'checkstack:system:link-entity',
      'checkstack:system:lookup',
    ]);
  });
});
