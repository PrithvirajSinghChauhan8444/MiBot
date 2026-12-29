import type { HelperId } from '../types/agent';
import type { HistoryPanelMode, NavRoute } from '../types/navigation';

const ROUTE_HELPER_IDS: Partial<Record<NavRoute, HelperId>> = {
  daily: 'productivity',
  schedule: 'productivity',
  artifacts: 'system',
  memory: 'memory',
  integrations: 'config',
  config: 'config',
};

export function resolveRouteHelperId(route: NavRoute): HelperId {
  return ROUTE_HELPER_IDS[route] ?? 'auto';
}

export function shouldShowFloatingChat(
  route: NavRoute,
  historyMode: HistoryPanelMode
): boolean {
  return route !== 'home' || historyMode === 'expanded';
}
