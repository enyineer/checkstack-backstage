// @checkstack/backstage-plugin-catalog-backend-module
//
// The Checkstack catalog backend module. Install it with `yarn add`; it is
// discovered automatically. It reads the `checkstack.dev/system-id` and
// `checkstack.dev/import` annotations and makes no external calls.

export { default, catalogModuleCheckstack } from './module';
export { CheckstackAnnotationProcessor } from './processor';
