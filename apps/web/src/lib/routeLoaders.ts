import type { NavRoute } from '../types/navigation';

/**
 * Shared lazy route loaders. Preloading warms the exact module cache used by
 * React.lazy so the destination page is ready inside the opaque morph frame
 * from frame 1 instead of flashing a loading skeleton.
 */
export const loadApprovalsView = () => import('../features/approvals/ApprovalsView');
export const loadArtifactsView = () => import('../features/artifacts/ArtifactsView');
export const loadConfigView = () => import('../features/config/ConfigView');
export const loadDaemonsView = () => import('../features/daemons/DaemonsView');
export const loadEvalsView = () => import('../features/evals/EvalsView');
export const loadHelpersView = () => import('../features/helpers/HelpersView');
export const loadExpandedHistoryView = () =>
  import('../features/history/ExpandedHistoryView');
export const loadIntegrationsView = () =>
  import('../features/integrations/IntegrationsView');
export const loadMemoryVaultView = () => import('../features/memory/MemoryVaultView');
export const loadScheduleView = () => import('../features/schedule/ScheduleView');

export type PreloadableRouteKey =
  | NavRoute
  | 'expanded-history';

const ROUTE_LOADERS: Partial<Record<PreloadableRouteKey, () => Promise<unknown>>> = {
  approvals: loadApprovalsView,
  artifacts: loadArtifactsView,
  config: loadConfigView,
  daemons: loadDaemonsView,
  daily: loadScheduleView,
  evals: loadEvalsView,
  helpers: loadHelpersView,
  'expanded-history': loadExpandedHistoryView,
  integrations: loadIntegrationsView,
  memory: loadMemoryVaultView,
  schedule: loadScheduleView,
};

export const PRELOADABLE_ROUTE_KEYS = Object.keys(
  ROUTE_LOADERS
) as PreloadableRouteKey[];

const preloadedKeys = new Set<PreloadableRouteKey>();

export function preloadRouteView(key: string): void {
  const routeKey = key as PreloadableRouteKey;
  const loader = ROUTE_LOADERS[routeKey];
  if (!loader || preloadedKeys.has(routeKey)) return;
  preloadedKeys.add(routeKey);
  void loader().catch((error: unknown) => {
    preloadedKeys.delete(routeKey);
    console.error(`Failed to preload route module: ${routeKey}`, error);
  });
}
