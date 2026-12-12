import {
  RiAlertLine,
  RiArrowRightSLine,
  RiCalendarLine,
  RiCheckLine,
  RiErrorWarningLine,
  RiExternalLinkLine,
  RiHeartPulseLine,
  RiInformationLine,
  RiLineChartLine,
  RiLinkM,
  RiPlugLine,
  RiSearchLine,
  RiServerLine,
  RiShieldCheckLine,
  RiTimeLine,
} from '@remixicon/react';
import type { ComponentType } from 'react';

/**
 * The icon set of the widget vocabulary. The vocabulary names an icon by string
 * (`{ "type": "icon", "name": "check-circle" }`); the host maps that name onto
 * a component from the same icon family BUI uses, so a widget never ships an
 * image or an SVG. An unknown name falls back to a neutral dot, never an error.
 */
const ICONS: Record<string, ComponentType<{ size?: number | string }>> = {
  'check-circle': RiCheckLine,
  check: RiCheckLine,
  success: RiCheckLine,
  'alert-triangle': RiAlertLine,
  warning: RiAlertLine,
  alert: RiAlertLine,
  'alert-circle': RiErrorWarningLine,
  danger: RiErrorWarningLine,
  error: RiErrorWarningLine,
  info: RiInformationLine,
  calendar: RiCalendarLine,
  clock: RiTimeLine,
  time: RiTimeLine,
  chart: RiLineChartLine,
  'chart-line': RiLineChartLine,
  link: RiLinkM,
  search: RiSearchLine,
  server: RiServerLine,
  shield: RiShieldCheckLine,
  'shield-check': RiShieldCheckLine,
  health: RiHeartPulseLine,
  'heart-pulse': RiHeartPulseLine,
  plug: RiPlugLine,
  external: RiExternalLinkLine,
  'arrow-right': RiArrowRightSLine,
};

/** The icon component for a vocabulary name, or `undefined` for an unknown one. */
export function resolveIcon({
  name,
}: {
  name: string;
}): ComponentType<{ size?: number | string }> | undefined {
  return ICONS[name];
}

/** Whether the host knows an icon name. */
export function hasIcon({ name }: { name: string }): boolean {
  return ICONS[name] !== undefined;
}
