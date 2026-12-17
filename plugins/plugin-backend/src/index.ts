// @checkstack/backstage-plugin-backend
//
// The Checkstack backend plugin (new backend system). Install it with
// `yarn add`; it is discovered automatically. Configure only
// `checkstack.baseUrl` plus `checkstack.tokenEncryptionSecret`.

export { default, checkstackPlugin } from './plugin';
export { readCheckstackConfig, type CheckstackConfig } from './config';
export { decryptSecret, deriveKey, encryptSecret } from './crypto';
export { createRouter, type RouterOptions } from './router';
export { redirectUriFor, registerClient, type RegisterClientResult } from './dcr';
export { EmbedDeniedError, EmbedProxy, EmbedUnauthorizedError } from './embed-proxy';
export { ActionCallError, ActionsProxy } from './actions-proxy';
export { LinkReviewProxy } from './link-review-proxy';
export {
  callOrpc,
  errorMessageFrom,
  unwrapJsonEnvelope,
} from './orpc-transport';
export { buildSetupCheck } from './setup-check';
export {
  buildAuthorizationUrl,
  createPkcePair,
  createState,
  exchangeCode,
  parseIdToken,
  refreshAccessToken,
  revokeToken,
  type CheckstackIdentity,
  type TokenResponse,
} from './oauth';
export {
  CLIENT_TABLE,
  LOCK_TABLE,
  STATE_TABLE,
  TOKEN_TABLE,
  migrate,
  tokenKey,
} from './schema';
export {
  CheckstackTokenStore,
  type StoredClient,
  type StoredState,
  type StoredTokens,
} from './token-store';
