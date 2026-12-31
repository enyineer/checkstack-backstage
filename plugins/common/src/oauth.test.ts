import {
  BACKSTAGE_OAUTH_CHANGE_LEVEL_SCOPE,
  BACKSTAGE_OAUTH_DELETE_LEVEL_SCOPE,
  BACKSTAGE_OAUTH_LINK_MANAGE_SCOPE,
  BACKSTAGE_OAUTH_SCAFFOLDER_SCOPES,
  BACKSTAGE_OAUTH_SCOPES,
  backstageOauthScopes,
  scopesAllowLinkManagement,
  scopesAllowScaffolderActions,
  scopesAllowScaffolderDeletes,
} from './oauth';

const identity = ['openid', 'offline_access', 'checkstack:read'];
const rules = [...BACKSTAGE_OAUTH_SCAFFOLDER_SCOPES];

describe('backstageOauthScopes', () => {
  it('is the read-only set while no option is on', () => {
    expect(backstageOauthScopes({ manageLinks: false })).toEqual([...BACKSTAGE_OAUTH_SCOPES]);
    expect(BACKSTAGE_OAUTH_SCOPES).toContain('checkstack:write:none');
  });

  it('asks link management for its rule at the level that changes, never more', () => {
    expect(backstageOauthScopes({ manageLinks: true })).toEqual([
      ...identity,
      'checkstack:level:safe',
      BACKSTAGE_OAUTH_LINK_MANAGE_SCOPE,
    ]);
  });

  it('offers the scaffolder actions the change and the delete level, with their rules once', () => {
    for (const manageLinks of [false, true]) {
      expect(backstageOauthScopes({ manageLinks, scaffolderActions: true })).toEqual([
        ...identity,
        'checkstack:level:safe',
        'checkstack:level:all',
        ...rules,
      ]);
    }
  });
});

describe('scopesAllowLinkManagement', () => {
  const allows = (...scopes: string[]) => scopesAllowLinkManagement({ scopes });

  it('needs the rule and a level that allows changes', () => {
    expect(allows(BACKSTAGE_OAUTH_CHANGE_LEVEL_SCOPE, 'catalog.system.manage')).toBe(true);
    expect(allows(BACKSTAGE_OAUTH_DELETE_LEVEL_SCOPE, 'catalog.system.manage')).toBe(true);
    expect(allows('catalog.system.manage')).toBe(false);
    expect(allows('checkstack:write:none', 'catalog.system.manage')).toBe(false);
    expect(allows(BACKSTAGE_OAUTH_CHANGE_LEVEL_SCOPE)).toBe(false);
  });

  it('accepts the broad bundles, which stand for every rule', () => {
    expect(allows('checkstack:write')).toBe(true);
    expect(allows('checkstack:write:safe')).toBe(true);
    expect(allows(...BACKSTAGE_OAUTH_SCOPES)).toBe(false);
  });
});

describe('scaffolder action scopes', () => {
  it('needs every rule and a level that allows changes', () => {
    const scopes = [BACKSTAGE_OAUTH_CHANGE_LEVEL_SCOPE, ...rules];
    expect(scopesAllowScaffolderActions({ scopes })).toBe(true);
    expect(scopesAllowScaffolderActions({ scopes: rules })).toBe(false);
    expect(scopesAllowScaffolderActions({ scopes: scopes.slice(0, -1) })).toBe(false);
  });

  it('allows deletes only at the delete level', () => {
    const allows = (...scopes: string[]) => scopesAllowScaffolderDeletes({ scopes });
    expect(allows(BACKSTAGE_OAUTH_CHANGE_LEVEL_SCOPE, ...rules)).toBe(false);
    expect(allows('checkstack:write:safe')).toBe(false);
    expect(allows(BACKSTAGE_OAUTH_DELETE_LEVEL_SCOPE, ...rules)).toBe(true);
    expect(allows('checkstack:write')).toBe(true);
    expect(allows(BACKSTAGE_OAUTH_DELETE_LEVEL_SCOPE, 'catalog.system.manage')).toBe(false);
  });
});
