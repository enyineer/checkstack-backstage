import {
  ApiBlueprint,
  PageBlueprint,
  coreExtensionData,
  createExtensionDataRef,
  createExtensionInput,
  createFrontendPlugin,
  createRouteRef,
} from '@backstage/frontend-plugin-api';
import type { ComponentType } from 'react';
import {
  BACKSTAGE_ANNOTATION_IMPORT,
  BACKSTAGE_ANNOTATION_SYSTEM_ID,
} from '@checkstack/backstage-plugin-common';
import { z } from 'zod';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import { HomePageWidgetBlueprint } from '@backstage/plugin-home-react/alpha';

import './renderer/tokens.module.css';
import { checkstackApiFactory } from './api/client';
import type { EntityCardProps } from './entity/context';
import { TabSections, type TabSection } from './entity/TabSections';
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

/**
 * The sort key of a Checkstack card inside the Checkstack tab (lower first).
 * An extension that attaches to the tab's `cards` input can provide it to be
 * placed among the Checkstack cards; the cards read it from `order` in config.
 */
export const checkstackCardOrderDataRef = createExtensionDataRef<number>().with({
  id: 'checkstack.card-order',
});

export const setupCheckerRouteRef = createRouteRef();
export const linkReviewRouteRef = createRouteRef();
export const personalConnectionRouteRef = createRouteRef();

/** The id of the Checkstack tab extension; the cards attach to its `cards` input. */
export const CHECKSTACK_TAB_ID = 'entity-content:checkstack/checkstack';

/** The annotations that link a catalog entity to Checkstack. */
const hasCheckstackAnnotation = (entity: {
  metadata: { annotations?: Record<string, string> };
}): boolean => {
  const annotations = entity.metadata.annotations ?? {};
  return (
    Boolean(annotations[BACKSTAGE_ANNOTATION_SYSTEM_ID]) ||
    annotations[BACKSTAGE_ANNOTATION_IMPORT] === 'true'
  );
};

const supportsEntity = (kind: string) => (entity: { kind: string }) =>
  entity.kind.toLowerCase() === kind;

const apiExtension = ApiBlueprint.make({
  params: defineParams => defineParams(checkstackApiFactory),
});

/**
 * The Checkstack tab. It owns the link bar, the environment picker and the
 * connect / not-linked states, and composes whatever sections are attached to
 * its `cards` input: the four Checkstack cards by default, plus any extension
 * a deployment attaches (see the README, "Entity page").
 */
const entityTab = EntityContentBlueprint.makeWithOverrides({
  name: 'checkstack',
  inputs: {
    cards: createExtensionInput([
      coreExtensionData.reactElement,
      EntityCardBlueprint.dataRefs.filterFunction.optional(),
      EntityCardBlueprint.dataRefs.filterExpression.optional(),
      EntityCardBlueprint.dataRefs.type.optional(),
      checkstackCardOrderDataRef.optional(),
    ]),
  },
  factory(originalFactory, { inputs }) {
    const sections: TabSection[] = inputs.cards.map(card => ({
      key: card.node.spec.id,
      element: card.get(coreExtensionData.reactElement),
      filter: card.get(EntityCardBlueprint.dataRefs.filterFunction),
      order: card.get(checkstackCardOrderDataRef),
    }));
    return originalFactory({
      path: 'checkstack',
      title: 'Checkstack',
      group: 'operation',
      filter: entity => {
        const kind = entity.kind.toLowerCase();
        return kind === 'component' || kind === 'system' || kind === 'resource';
      },
      loader: async () => {
        const { EntityCheckstackTab } = await import('./entity/EntityCheckstackTab');
        return (
          <EntityCheckstackTab>
            <TabSections sections={sections} />
          </EntityCheckstackTab>
        );
      },
    });
  },
});

/**
 * A Checkstack section as an entity card extension.
 *
 * It attaches to the Checkstack tab by default. Move it to the overview (or any
 * other host that takes `entity-card` data) with `attachTo` in app-config, set
 * its `order` or `environment`, or disable it. Its default filter keeps it off
 * entities that carry no Checkstack annotation.
 */
const sectionCard = ({
  name,
  order,
  load,
}: {
  name: string;
  order: number;
  load: () => Promise<ComponentType<EntityCardProps>>;
}) =>
  EntityCardBlueprint.makeWithOverrides({
    name,
    attachTo: { id: CHECKSTACK_TAB_ID, input: 'cards' },
    // Declaring an extra output restates the blueprint's own outputs.
    output: [
      coreExtensionData.reactElement,
      EntityCardBlueprint.dataRefs.filterFunction.optional(),
      EntityCardBlueprint.dataRefs.filterExpression.optional(),
      EntityCardBlueprint.dataRefs.type.optional(),
      checkstackCardOrderDataRef.optional(),
    ],
    configSchema: {
      order: z.number().optional(),
      environment: z.string().min(1).optional(),
    },
    factory(originalFactory, { config }) {
      return [
        ...originalFactory({
          type: 'content',
          filter: hasCheckstackAnnotation,
          loader: async () => {
            const Card = await load();
            return <Card environment={config.environment} />;
          },
        }),
        checkstackCardOrderDataRef(config.order ?? order),
      ];
    },
  });

const healthCard = sectionCard({
  name: 'health',
  order: 10,
  load: async () => (await import('./entity/HealthCard')).EntityHealthCard,
});
const problemsCard = sectionCard({
  name: 'problems',
  order: 20,
  load: async () => (await import('./entity/ProblemsCard')).EntityProblemsCard,
});
const incidentsCard = sectionCard({
  name: 'incidents',
  order: 30,
  load: async () => (await import('./entity/IncidentsCard')).EntityIncidentsCard,
});
const sloCard = sectionCard({
  name: 'slo',
  order: 40,
  load: async () => (await import('./entity/SloCard')).EntitySloCard,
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
    healthCard,
    problemsCard,
    incidentsCard,
    sloCard,
    entityCard,
    ...homeWidgetExtensions,
    setupPage,
    linkReviewPage,
    personalConnectionPage,
  ],
});

export default checkstackPlugin;
