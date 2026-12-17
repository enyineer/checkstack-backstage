import {
  ApiBlueprint,
  PageBlueprint,
  coreExtensionData,
  createExtensionInput,
  createFrontendPlugin,
  createRouteRef,
} from '@backstage/frontend-plugin-api';
import { RiHeartPulseLine } from '@remixicon/react';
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
import {
  checkstackCardOrderDataRef,
  checkstackOverviewWidthDataRef,
} from './dataRefs';
import { OverviewSectionBlueprint } from './overview/blueprint';
import { BUILT_IN_OVERVIEW_SECTION_NAMES } from './overview/builtIn';
import { filterFromConfig } from './overview/filter';
import type { OverviewSectionProps } from './overview/shared';

export { checkstackCardOrderDataRef, checkstackOverviewWidthDataRef };

/**
 * The Checkstack plugin for the Backstage New Frontend System.
 *
 * Extensions:
 * - `api` - the Checkstack client (calls the Backstage backend plugin);
 * - `entity-content` - the Checkstack tab on a catalog entity page;
 * - `entity-card` - the Checkstack status card;
 * - six `home.widget` extensions - the home page widgets;
 * - the overview page at `/checkstack/overview` and seven `overview-section` extensions
 *   that attach to it (also available as seven home widgets);
 * - three pages - the setup checker, the link review view and the personal
 *   connection.
 *
 * Every screen renders with BUI only; the `no-mui` guard test and the
 * `no-restricted-imports` lint rule keep `@material-ui/*` and `@mui/*` out.
 */


export const setupCheckerRouteRef = createRouteRef();
export const linkReviewRouteRef = createRouteRef();
export const personalConnectionRouteRef = createRouteRef();
export const overviewRouteRef = createRouteRef();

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
 * a deployment attaches (see the Entity page docs at https://enyineer.github.io/checkstack/developer-guide/integrations/backstage-plugin/entity-page/).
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

/**
 * An overview section: one Checkstack instance widget as an extension that
 * attaches to the overview page's `sections` input. Reorder or disable it in
 * app-config, narrow it with `groupId` / `mineOnly`, or attach it somewhere
 * else that takes `overview-section` data.
 */
const overviewSection = ({
  name,
  order,
  width,
  load,
}: {
  name: string;
  order: number;
  width?: 'half' | 'full';
  load: () => Promise<ComponentType<OverviewSectionProps>>;
}) =>
  OverviewSectionBlueprint.make({
    name,
    params: {
      order,
      width,
      loader: async ({ filter }) => {
        const Section = await load();
        return <Section filter={filter} />;
      },
    },
  });

interface OverviewSectionEntry {
  name: (typeof BUILT_IN_OVERVIEW_SECTION_NAMES)[number];
  homeTitle: string;
  order: number;
  width?: 'half' | 'full';
  load: () => Promise<ComponentType<OverviewSectionProps>>;
}

/** The overview sections, in default order. Their ids are `overview-section:checkstack/<name>`. */
const OVERVIEW_SECTIONS: readonly OverviewSectionEntry[] = [
  {
    name: 'fleet-health',
    homeTitle: 'Fleet health',
    order: 10,
    width: 'full',
    load: async () => (await import('./overview/FleetHealthSection')).OverviewFleetHealthSection,
  },
  {
    name: 'systems',
    homeTitle: 'Systems',
    order: 20,
    width: 'full',
    load: async () => (await import('./overview/SystemsSection')).OverviewSystemsSection,
  },
  {
    name: 'problems',
    homeTitle: 'Open problems',
    order: 30,
    load: async () => (await import('./overview/ProblemsSection')).OverviewProblemsSection,
  },
  {
    name: 'anomalies',
    homeTitle: 'Active anomalies',
    order: 40,
    load: async () => (await import('./overview/AnomaliesSection')).OverviewAnomaliesSection,
  },
  {
    name: 'incidents',
    homeTitle: 'Active incidents',
    order: 50,
    load: async () => (await import('./overview/IncidentsSection')).OverviewIncidentsSection,
  },
  {
    name: 'maintenance',
    homeTitle: 'Maintenance',
    order: 60,
    load: async () => (await import('./overview/MaintenanceSection')).OverviewMaintenanceSection,
  },
  {
    name: 'slo',
    homeTitle: 'SLO error budgets',
    order: 70,
    load: async () => (await import('./overview/SloSection')).OverviewSloSection,
  },
];

const overviewSectionExtensions = OVERVIEW_SECTIONS.map(overviewSection);

/**
 * The overview sections on the Backstage home page, as `home-page-widget`
 * extensions named `overview-<name>` (component `checkstack-overview-<name>`).
 * `groupId` and `mineOnly` in their app-config `config` narrow a widget.
 */
const overviewHomeWidgets = OVERVIEW_SECTIONS.map(entry =>
  HomePageWidgetBlueprint.makeWithOverrides({
    name: `overview-${entry.name}`,
    configSchema: {
      groupId: z.string().min(1).max(128).optional(),
      mineOnly: z.boolean().optional(),
      environment: z.string().min(1).max(128).optional(),
    },
    factory(originalFactory, { config }) {
      const filter = filterFromConfig(config);
      return originalFactory({
        name: `checkstack-overview-${entry.name}`,
        title: entry.homeTitle,
        description: `Checkstack: ${entry.homeTitle} across every system you can access`,
        components: async () => {
          const Section = await entry.load();
          return { Content: () => <Section filter={filter} bare /> };
        },
      });
    },
  }),
);

/**
 * The default overview page at `/checkstack/overview` (change it with the page's
 * `path` config), with a sidebar entry. It composes
 * the sections attached to its `sections` input; disable it
 * (`page:checkstack/overview: false`) to build your own page from the
 * components instead. `groupId` and `mineOnly` in its config narrow every
 * section; a section's own config wins.
 */
const overviewPage = PageBlueprint.makeWithOverrides({
  name: 'overview',
  inputs: {
    sections: createExtensionInput([
      coreExtensionData.reactElement,
      checkstackCardOrderDataRef.optional(),
      checkstackOverviewWidthDataRef.optional(),
    ]),
  },
  configSchema: {
    groupId: z.string().min(1).max(128).optional(),
    mineOnly: z.boolean().optional(),
    environment: z.string().min(1).max(128).optional(),
    intro: z.string().max(500).optional(),
  },
  factory(originalFactory, { inputs, config }) {
    const sections = inputs.sections.map(section => ({
      key: section.node.spec.id,
      element: section.get(coreExtensionData.reactElement),
      order: section.get(checkstackCardOrderDataRef),
      width: section.get(checkstackOverviewWidthDataRef),
    }));
    const filter = filterFromConfig(config);
    return originalFactory({
      path: '/checkstack/overview',
      title: 'Checkstack',
      icon: <RiHeartPulseLine />,
      routeRef: overviewRouteRef,
      loader: async () => {
        const { OverviewPage } = await import('./overview/OverviewPage');
        return <OverviewPage sections={sections} filter={filter} intro={config.intro} />;
      },
    });
  },
});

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
    title: 'Checkstack connection',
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
    ...overviewHomeWidgets,
    overviewPage,
    ...overviewSectionExtensions,
    setupPage,
    linkReviewPage,
    personalConnectionPage,
  ],
});

export default checkstackPlugin;
