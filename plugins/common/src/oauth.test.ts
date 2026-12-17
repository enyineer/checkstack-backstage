import {
  scopesAllowScaffolderActions,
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

describe('scaffolder action scopes', () => {
  it('adds exactly the three access rules, once, on top of the read-only set', () => {
    expect(backstageOauthScopes({ manageLinks: false, scaffolderActions: true })).toEqual([
      ...BACKSTAGE_OAUTH_SCOPES,
      'catalog.system.manage',
      'catalog.environment.manage',
      'healthcheck.healthcheck.manage',
    ]);
    // `catalog.system.manage` is shared with link management and is not repeated.
    const both = backstageOauthScopes({ manageLinks: true, scaffolderActions: true });
    expect(both.filter(scope => scope === 'catalog.system.manage')).toHaveLength(1);
    expect(both).not.toContain('checkstack:write');
  });

  it('stays read-only by default', () => {
    expect(backstageOauthScopes({ manageLinks: false })).toEqual([...BACKSTAGE_OAUTH_SCOPES]);
  });

  it('is allowed only with every rule or the full write bundle', () => {
    expect(
      scopesAllowScaffolderActions({
        scopes: [
          'catalog.system.manage',
          'catalog.environment.manage',
          'healthcheck.healthcheck.manage',
        ],
      }),
    ).toBe(true);
    expect(scopesAllowScaffolderActions({ scopes: ['checkstack:write'] })).toBe(true);
    expect(scopesAllowScaffolderActions({ scopes: ['catalog.system.manage'] })).toBe(false);
    expect(scopesAllowScaffolderActions({ scopes: [...BACKSTAGE_OAUTH_SCOPES] })).toBe(false);
  });
});
