import { createExtensionDataRef } from '@backstage/frontend-plugin-api';

/**
 * The sort key of a Checkstack card inside the Checkstack tab (lower first).
 * An extension that attaches to the tab's `cards` input can provide it to be
 * placed among the Checkstack cards; the cards read it from `order` in config.
 * The overview page's `sections` input reads the same ref.
 */
export const checkstackCardOrderDataRef = createExtensionDataRef<number>().with({
  id: 'checkstack.card-order',
});

/** How wide a section is on the overview page grid. */
export type OverviewSectionWidth = 'half' | 'full';

/** The width an overview section provides; `full` spans the whole row. */
export const checkstackOverviewWidthDataRef = createExtensionDataRef<OverviewSectionWidth>().with({
  id: 'checkstack.overview-width',
});
