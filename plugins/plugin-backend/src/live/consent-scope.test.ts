import { consentScope } from './consent-scope';

const both = 'checkstack:read checkstack:level:safe checkstack:level:all x.y.manage';

describe('consentScope', () => {
  it('approves a read-only request as it is', () => {
    const requestedScope = 'openid offline_access checkstack:read checkstack:write:none';
    expect(consentScope({ requestedScope })).toBe(requestedScope);
  });

  it('drops the rules that change things at the read-only level, like the page', () => {
    expect(
      consentScope({
        requestedScope: 'checkstack:read checkstack:write:none catalog.system.manage',
      }),
    ).toBe('checkstack:read checkstack:write:none');
  });

  it('preselects the weakest level the app asked for', () => {
    expect(consentScope({ requestedScope: both })).toBe(
      'checkstack:read checkstack:level:safe x.y.manage',
    );
  });

  it('keeps exactly the level the person picks', () => {
    expect(consentScope({ requestedScope: both, level: 'all' })).toBe(
      'checkstack:read checkstack:level:all x.y.manage',
    );
  });

  it('refuses a level the page does not offer', () => {
    expect(() => consentScope({ requestedScope: both, level: 'none' })).toThrow('does not offer');
  });
});
