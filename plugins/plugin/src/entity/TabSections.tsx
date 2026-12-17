import { useEntity } from '@backstage/plugin-catalog-react';
import type { Entity } from '@backstage/catalog-model';
import { Fragment } from 'react';
import type { ReactNode } from 'react';

/** One section attached to the Checkstack tab. */
export interface TabSection {
  /** A stable key (the attached extension's id). */
  key: string;
  element: ReactNode;
  /** The entity filter the section declared; absent means "always". */
  filter?: (entity: Entity) => boolean;
  /** Lower comes first. Sections without an order keep their attach order, last. */
  order?: number;
}

/**
 * Render the sections attached to the Checkstack tab: filtered against the
 * entity, then ordered. The sort is stable, so sections with the same (or no)
 * `order` keep the order Backstage attached them in.
 */
export function TabSections({ sections }: { sections: readonly TabSection[] }) {
  const { entity } = useEntity();
  const visible = sections
    .map((section, index) => ({ section, index }))
    .filter(({ section }) => (section.filter ? section.filter(entity) : true))
    .sort(
      (a, b) =>
        (a.section.order ?? Number.MAX_SAFE_INTEGER) -
          (b.section.order ?? Number.MAX_SAFE_INTEGER) || a.index - b.index,
    );
  return (
    <>
      {visible.map(({ section }) => (
        <Fragment key={section.key}>{section.element}</Fragment>
      ))}
    </>
  );
}
