import {
  ExtensionBoundary,
  coreExtensionData,
  createExtensionBlueprint,
} from '@backstage/frontend-plugin-api';
import { z } from 'zod';

import {
  checkstackCardOrderDataRef,
  checkstackOverviewWidthDataRef,
  type OverviewSectionWidth,
} from '../dataRefs';
import { filterFromConfig, type OverviewFilter } from './filter';

/** The id of the default overview page; sections attach to its `sections` input. */
export const CHECKSTACK_OVERVIEW_PAGE_ID = 'page:checkstack/overview';

/** What an overview section loader receives from the extension's config. */
export interface OverviewSectionLoaderArgs {
  /** The section's own filter from app-config; the page's filter fills the rest. */
  filter?: OverviewFilter;
}

/**
 * The blueprint of an overview section: an extension that attaches to the
 * overview page's `sections` input.
 *
 * The built-in sections use it, and so can an integrator to add their own:
 *
 * ```tsx
 * OverviewSectionBlueprint.make({
 *   name: 'my-section',
 *   params: {
 *     order: 25,
 *     loader: async ({ filter }) => <MySection filter={filter} />,
 *   },
 * });
 * ```
 *
 * Every section takes `order`, `width` (`half` or `full`), `groupId` and
 * `mineOnly` from its app-config `config`, or can be disabled with `false`.
 */
export const OverviewSectionBlueprint = createExtensionBlueprint({
  kind: 'overview-section',
  attachTo: { id: CHECKSTACK_OVERVIEW_PAGE_ID, input: 'sections' },
  output: [
    coreExtensionData.reactElement,
    checkstackCardOrderDataRef.optional(),
    checkstackOverviewWidthDataRef.optional(),
  ],
  dataRefs: {
    order: checkstackCardOrderDataRef,
    width: checkstackOverviewWidthDataRef,
  },
  configSchema: {
    order: z.number().optional(),
    width: z.enum(['half', 'full']).optional(),
    groupId: z.string().min(1).max(128).optional(),
    mineOnly: z.boolean().optional(),
    environment: z.string().min(1).max(128).optional(),
  },
  *factory(
    params: {
      /** Loads the section's element. */
      loader: (args: OverviewSectionLoaderArgs) => Promise<JSX.Element>;
      /** Lower comes first. Defaults to the order the sections attached in. */
      order?: number;
      /** The default width; `full` spans the whole row. Defaults to `half`. */
      width?: OverviewSectionWidth;
    },
    { node, config },
  ) {
    const filter = filterFromConfig(config);
    yield coreExtensionData.reactElement(
      ExtensionBoundary.lazy(node, () => params.loader({ filter })),
    );
    const order = config.order ?? params.order;
    if (order !== undefined) yield checkstackCardOrderDataRef(order);
    yield checkstackOverviewWidthDataRef(config.width ?? params.width ?? 'half');
  },
});
