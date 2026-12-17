import {
  BACKSTAGE_OAUTH_LINK_MANAGE_SCOPE,
  BACKSTAGE_OAUTH_SCOPES,
  backstageOauthScopes,
  scopesAllowLinkManagement,
} from './oauth';

describe('backstageOauthScopes', () => {
  it('is the read-only set unless link management is on', () => {
    expect(backstageOauthScopes({ manageLinks: false })).toEqual([...BACKSTAGE_OAUTH_SCOPES]);
    expect(backstageOauthScopes({ manageLinks: true })).toEqual([
      ...BACKSTAGE_OAUTH_SCOPES,
      BACKSTAGE_OAUTH_LINK_MANAGE_SCOPE,
    ]);
  });

  it('never asks for the broad write bundle', () => {
    expect(backstageOauthScopes({ manageLinks: true })).not.toContain('checkstack:write');
  });
});

describe('scopesAllowLinkManagement', () => {
  it('allows the dedicated rule or the full write bundle, nothing else', () => {
    expect(scopesAllowLinkManagement({ scopes: ['catalog.system.manage'] })).toBe(true);
    expect(scopesAllowLinkManagement({ scopes: ['checkstack:write'] })).toBe(true);
    expect(scopesAllowLinkManagement({ scopes: [...BACKSTAGE_OAUTH_SCOPES] })).toBe(false);
    expect(scopesAllowLinkManagement({ scopes: ['checkstack:write:safe'] })).toBe(false);
  });
});
