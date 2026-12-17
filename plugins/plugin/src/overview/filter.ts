import type { WidgetFilter } from '@checkstack/backstage-plugin-common';
import { createContext, useContext } from 'react';

/**
 * The filter an overview narrows its systems with.
 *
 * It can only narrow what the viewer's Checkstack account may already read, it
 * never widens it: a group the viewer cannot see matches nothing, and a viewer
 * with no readable system gets no overview at all.
 */
export type OverviewFilter = WidgetFilter;

const OverviewFilterContext = createContext<OverviewFilter | undefined>(undefined);

/** Provided by the overview page so every section follows the page's filter. */
export const OverviewFilterProvider = OverviewFilterContext.Provider;

/**
 * The effective filter of a section: its own props win over the page's filter,
 * field by field, so one section can narrow further (or switch `mineOnly` off)
 * without losing the page's group.
 */
export function useOverviewFilter({
  filter,
}: {
  filter?: OverviewFilter;
}): OverviewFilter | undefined {
  const inherited = useContext(OverviewFilterContext);
  const merged: OverviewFilter = {
    groupId: filter?.groupId ?? inherited?.groupId,
    mineOnly: filter?.mineOnly ?? inherited?.mineOnly,
  };
  return merged.groupId || merged.mineOnly ? merged : undefined;
}

/** A short, honest description of an active filter ("your teams' systems"). */
export function describeFilter({ filter }: { filter?: OverviewFilter }): string | undefined {
  if (!filter) return undefined;
  const parts: string[] = [];
  if (filter.mineOnly) parts.push("systems your teams own or follow");
  if (filter.groupId) parts.push('one Checkstack group');
  return parts.length > 0 ? parts.join(' in ') : undefined;
}

/**
 * A filter from extension config: only the fields that were set, so a section
 * that sets nothing inherits the page's filter and one that sets `mineOnly:
 * false` switches it off for itself.
 */
export function filterFromConfig({
  groupId,
  mineOnly,
}: {
  groupId?: string;
  mineOnly?: boolean;
}): OverviewFilter | undefined {
  if (groupId === undefined && mineOnly === undefined) return undefined;
  return { groupId, mineOnly };
}
