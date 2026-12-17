// @checkstack/backstage-plugin-scaffolder-backend-module
//
// The Checkstack scaffolder actions (new backend system). Install it next to
// `@checkstack/backstage-plugin-backend` and set
// `checkstack.allowScaffolderActions: true`.

export { createCheckstackActions, default, scaffolderModuleCheckstack } from './module';
export {
  CheckstackActionError,
  CheckstackActionsClient,
  type CheckstackCaller,
} from './client';
export {
  createHealthcheckCreateAction,
  HEALTHCHECK_CREATE_ACTION_ID,
} from './actions/healthcheck-create';
export {
  createHealthcheckDeleteAction,
  HEALTHCHECK_DELETE_ACTION_ID,
} from './actions/healthcheck-delete';
export {
  createHealthcheckDetachAction,
  HEALTHCHECK_DETACH_ACTION_ID,
} from './actions/healthcheck-detach';
export {
  createHealthcheckUpdateAction,
  HEALTHCHECK_UPDATE_ACTION_ID,
} from './actions/healthcheck-update';
export { createSystemCreateAction, SYSTEM_CREATE_ACTION_ID } from './actions/system-create';
export { createSystemDeleteAction, SYSTEM_DELETE_ACTION_ID } from './actions/system-delete';
export {
  createSystemUnlinkEntityAction,
  SYSTEM_UNLINK_ENTITY_ACTION_ID,
} from './actions/system-unlink-entity';
export { createSystemUpdateAction, SYSTEM_UPDATE_ACTION_ID } from './actions/system-update';
export {
  createSystemLinkEntityAction,
  SYSTEM_LINK_ENTITY_ACTION_ID,
} from './actions/system-link-entity';
export { createSystemLookupAction, SYSTEM_LOOKUP_ACTION_ID } from './actions/system-lookup';
export {
  removeSystemAnnotation,
  setSystemAnnotation,
  type AnnotateResult,
  type UnannotateResult,
} from './actions/annotate';
