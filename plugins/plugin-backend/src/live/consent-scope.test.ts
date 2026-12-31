import { consentScope } from './consent-scope';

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
    expect(
      consentScope({
        requestedScope: 'checkstack:read checkstack:write checkstack:write:safe x.y.manage',
      }),
    ).toBe('checkstack:read checkstack:write:safe x.y.manage');
  });
});
