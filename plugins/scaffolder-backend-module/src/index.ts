// @checkstack/backstage-plugin-scaffolder-backend-module
//
// The Checkstack scaffolder actions (new backend system). Install it next to
// `@checkstack/backstage-plugin-backend` and set
// `checkstack.allowScaffolderActions: true`.

export { default, scaffolderModuleCheckstack } from './module';
export {
  CheckstackActionError,
  CheckstackActionsClient,
  type CheckstackCaller,
} from './client';
export {
  createHealthcheckCreateAction,
  HEALTHCHECK_CREATE_ACTION_ID,
} from './actions/healthcheck-create';
export { createSystemCreateAction, SYSTEM_CREATE_ACTION_ID } from './actions/system-create';
export {
  createSystemLinkEntityAction,
  SYSTEM_LINK_ENTITY_ACTION_ID,
} from './actions/system-link-entity';
export { createSystemLookupAction, SYSTEM_LOOKUP_ACTION_ID } from './actions/system-lookup';
export { setSystemAnnotation, type AnnotateResult } from './actions/annotate';
