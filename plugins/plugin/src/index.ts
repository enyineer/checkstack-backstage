// @checkstack/backstage-plugin
//
// The Checkstack frontend plugin (New Frontend System). Install it with
// `yarn add` and it is discovered automatically; configure only
// `checkstack.baseUrl`.

export { default, checkstackPlugin } from './plugin';
export {
  CheckstackDeniedError,
  CheckstackNotConnectedError,
  checkstackApiFactory,
  checkstackApiRef,
  type CheckstackApi,
} from './api/client';
export { ConnectCheckstack } from './surfaces/ConnectCheckstack';
export { EntityCheckstackCard } from './surfaces/EntityCheckstackCard';
export { checkstackCardOrderDataRef, checkstackOverviewWidthDataRef } from './dataRefs';
export type { OverviewSectionWidth } from './dataRefs';
export { overviewRouteRef } from './plugin';
export {
  CHECKSTACK_OVERVIEW_PAGE_ID,
  OverviewSectionBlueprint,
  type OverviewSectionLoaderArgs,
} from './overview/blueprint';
export {
  OverviewPage,
  type OverviewPageProps,
  type OverviewPageSection,
} from './overview/OverviewPage';
export {
  OverviewSectionCard,
  type OverviewSectionCardProps,
} from './overview/OverviewSectionCard';
export { OverviewFleetHealthSection } from './overview/FleetHealthSection';
export {
  OverviewSystemsSection,
  SYSTEMS_PAGE_SIZE,
  type OverviewSystemsSectionProps,
} from './overview/SystemsSection';
export { OverviewProblemsSection } from './overview/ProblemsSection';
export { OverviewAnomaliesSection } from './overview/AnomaliesSection';
export { OverviewIncidentsSection } from './overview/IncidentsSection';
export { OverviewMaintenanceSection } from './overview/MaintenanceSection';
export { OverviewSloSection } from './overview/SloSection';
export type { OverviewSectionProps } from './overview/shared';
export {
  OverviewFilterProvider,
  describeFilter,
  useOverviewFilter,
  type OverviewFilter,
} from './overview/filter';
export {
  useOverviewSection,
  type OverviewSectionState,
  type UseOverviewSectionOptions,
  type UseOverviewSectionResult,
} from './overview/useOverviewSection';
export {
  useOverviewAccess,
  type OverviewAccessState,
  type UseOverviewAccessResult,
} from './overview/useOverviewAccess';
export {
  EntityCheckstackTab,
  type EntityCheckstackTabProps,
} from './entity/EntityCheckstackTab';
export { EntityHealthCard } from './entity/HealthCard';
export { EntityProblemsCard } from './entity/ProblemsCard';
export { EntityIncidentsCard } from './entity/IncidentsCard';
export { EntitySloCard } from './entity/SloCard';
export type { EntityCardProps } from './entity/context';
export {
  useCheckstackSection,
  type SectionState,
  type SectionWidgetState,
  type UseCheckstackSectionOptions,
  type UseCheckstackSectionResult,
} from './entity/useCheckstackSection';
export { SECTION_WIDGET_IDS } from './entity/sectionData';
export { HOME_WIDGETS, HomeWidgetContent } from './surfaces/HomeWidgets';
export { LinkReviewView } from './surfaces/LinkReviewView';
export { PersonalConnection } from './surfaces/PersonalConnection';
export { SetupCheckerPage } from './surfaces/SetupCheckerPage';
export { WidgetBody, WidgetCard, WidgetFooter } from './surfaces/WidgetCard';
export { useEntityLinks, entityRefFrom } from './surfaces/useEntityLinks';
export { useWidgetSurface, type ResolvedWidget } from './surfaces/useWidgetSurface';
export { WidgetRenderer, type WidgetRendererProps } from './renderer/WidgetRenderer';
export {
  BarChart,
  Divider,
  Gauge,
  HeatStrip,
  KeyValueList,
  Sparkline,
  StatusDot,
  TimeSeries,
  ToneBadge,
  WidgetList,
  WidgetTable,
} from './renderer/primitives';
export { renderMarkdown } from './renderer/markdown';
export { hasIcon, resolveIcon } from './renderer/icons';
export {
  deriveWidgetViewState,
  type WidgetViewInput,
  type WidgetViewState,
  type WidgetViewStatus,
} from './renderer/state';
export {
  formatAbsoluteTime,
  formatBytes,
  formatDuration,
  formatRelativeTime,
  formatValue,
  isWidgetDataEmpty,
  normalizeBars,
  normalizeHeatCells,
  normalizeListItems,
  normalizeSparkline,
  normalizeTableRows,
  normalizeTimeSeries,
  parseBindingPath,
  resolveBinding,
  resolvePath,
  resolveThresholdTone,
  toArray,
  toNumber,
  type ResolvedBar,
  type ResolvedCell,
  type ResolvedListItem,
  type ResolvedPoint,
} from './renderer/resolve';
