import {
  ApiBlueprint,
  PageBlueprint,
  createFrontendPlugin,
  createRouteRef,
} from '@backstage/frontend-plugin-api';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import { HomePageWidgetBlueprint } from '@backstage/plugin-home-react/alpha';

import './renderer/tokens.css';
import { checkstackApiFactory } from './api/client';
import { HOME_WIDGETS, HomeWidgetContent } from './surfaces/HomeWidgets';

/**
 * The Checkstack plugin for the Backstage New Frontend System.
 *
 * Extensions:
 * - `api` - the Checkstack client (calls the Backstage backend plugin);
 * - `entity-content` - the Checkstack tab on a catalog entity page;
 * - `entity-card` - the Checkstack status card;
 * - six `home.widget` extensions - the home page widgets;
 * - three pages - the setup checker, the link review view and the personal
 *   connection.
 *
 * Every screen renders with BUI only; the `no-mui` guard test and the
 * `no-restricted-imports` lint rule keep `@material-ui/*` and `@mui/*` out.
 */

export const setupCheckerRouteRef = createRouteRef();
export const linkReviewRouteRef = createRouteRef();
export const personalConnectionRouteRef = createRouteRef();

const supportsEntity = (kind: string) => (entity: { kind: string }) =>
  entity.kind.toLowerCase() === kind;

const apiExtension = ApiBlueprint.make({
  params: defineParams => defineParams(checkstackApiFactory),
});

const entityTab = EntityContentBlueprint.make({
  name: 'checkstack',
  params: {
    path: 'checkstack',
    title: 'Checkstack',
    group: 'operation',
    filter: entity => {
      const kind = entity.kind.toLowerCase();
      return kind === 'component' || kind === 'system' || kind === 'resource';
    },
    loader: async () => {
      const { EntityCheckstackTab } = await import('./surfaces/EntityCheckstackTab');
      return <EntityCheckstackTab />;
    },
  },
});

const entityCard = EntityCardBlueprint.make({
  name: 'checkstack-status',
  params: {
    type: 'info',
    filter: supportsEntity('component'),
    loader: async () => {
      const { EntityCheckstackCard } = await import('./surfaces/EntityCheckstackCard');
      return <EntityCheckstackCard />;
    },
  },
});

const homeWidgetExtensions = HOME_WIDGETS.map(entry =>
  HomePageWidgetBlueprint.make({
    name: entry.name,
    params: {
      name: `checkstack-${entry.name}`,
      title: entry.title,
      description: `Checkstack: ${entry.title}`,
      components: async () => ({
        Content: () => (
          <HomeWidgetContent widgetId={entry.widgetId} hint={entry.hint} />
        ),
      }),
    },
  }),
);

const setupPage = PageBlueprint.make({
  name: 'setup',
  params: {
    path: '/checkstack/setup',
    title: 'Checkstack setup',
    routeRef: setupCheckerRouteRef,
    loader: async () => {
      const { SetupCheckerPage } = await import('./surfaces/SetupCheckerPage');
      return <SetupCheckerPage />;
    },
  },
});

const linkReviewPage = PageBlueprint.make({
  name: 'links',
  params: {
    path: '/checkstack/links',
    title: 'Checkstack links',
    routeRef: linkReviewRouteRef,
    loader: async () => {
      const { LinkReviewView } = await import('./surfaces/LinkReviewView');
      return <LinkReviewView />;
    },
  },
});

const personalConnectionPage = PageBlueprint.make({
  name: 'connection',
  params: {
    path: '/checkstack',
    title: 'Checkstack',
    routeRef: personalConnectionRouteRef,
    loader: async () => {
      const { PersonalConnection } = await import('./surfaces/PersonalConnection');
      return <PersonalConnection />;
    },
  },
});

/** The Checkstack frontend plugin. */
export const checkstackPlugin = createFrontendPlugin({
  pluginId: 'checkstack',
  extensions: [
    apiExtension,
    entityTab,
    entityCard,
    ...homeWidgetExtensions,
    setupPage,
    linkReviewPage,
    personalConnectionPage,
  ],
});

export default checkstackPlugin;
