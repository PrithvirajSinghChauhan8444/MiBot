import type { HistoryPanelMode, NavRoute } from '../types/navigation';

export const MASCOT_LAB_PATH = '/mascot-lab';
export const HISTORY_VIEW_PATH = '/history';

const ROUTE_PATHS: Record<NavRoute, string> = {
  home: '/',
  daily: '/daily',
  schedule: '/schedule',
  artifacts: '/artifacts',
  approvals: '/approvals',
  helpers: '/helpers',
  memory: '/memory',
  integrations: '/integrations',
  evals: '/evals',
  daemons: '/daemons',
  config: '/config',
};

const PATH_ROUTES: Record<string, NavRoute> = Object.fromEntries(
  (Object.entries(ROUTE_PATHS) as Array<[NavRoute, string]>).map(
    ([route, routePath]) => [routePath, route]
  )
) as Record<string, NavRoute>;

export interface WorkspaceLocation {
  kind: 'workspace';
  route: NavRoute;
  historyExpanded: boolean;
  path: string;
}

export interface MascotLabLocation {
  kind: 'mascot-lab';
  path: string;
}

export type AppLocation = WorkspaceLocation | MascotLabLocation;

export interface ResolvedAppLocation {
  location: AppLocation;
  redirectTo: string | null;
}

export interface AppHistoryState {
  route: NavRoute;
  historyMode: HistoryPanelMode;
}

function normalizePathname(pathname: string): string {
  const trimmed = pathname.trim();
  if (!trimmed || trimmed === '/') return '/';
  const withLeadingSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeadingSlash.replace(/\/+$/, '') || '/';
}

function parseLegacyHashPath(hash: string): string | null {
  if (!hash.startsWith('#/')) return null;
  return normalizePathname(hash.slice(1));
}

function workspaceLocation(
  route: NavRoute,
  historyExpanded = false
): WorkspaceLocation {
  return {
    kind: 'workspace',
    route,
    historyExpanded,
    path: historyExpanded ? HISTORY_VIEW_PATH : ROUTE_PATHS[route],
  };
}

function resolvePath(pathname: string): ResolvedAppLocation {
  if (pathname === MASCOT_LAB_PATH) {
    return {
      location: { kind: 'mascot-lab', path: MASCOT_LAB_PATH },
      redirectTo: null,
    };
  }
  if (pathname === HISTORY_VIEW_PATH) {
    return { location: workspaceLocation('home', true), redirectTo: null };
  }
  if (pathname === '/home') {
    return { location: workspaceLocation('home'), redirectTo: '/' };
  }
  const route = PATH_ROUTES[pathname];
  if (route) {
    return { location: workspaceLocation(route), redirectTo: null };
  }
  return { location: workspaceLocation('home'), redirectTo: '/' };
}

export function resolveAppLocation(
  pathname: string,
  hash = ''
): ResolvedAppLocation {
  const legacyHashPath = parseLegacyHashPath(hash);
  if (legacyHashPath) {
    const resolved = resolvePath(legacyHashPath);
    return { location: resolved.location, redirectTo: resolved.location.path };
  }

  const normalized = normalizePathname(pathname);
  const resolved = resolvePath(normalized);
  const needsSlashNormalization = normalized !== pathname && pathname !== '';
  return {
    location: resolved.location,
    redirectTo:
      resolved.redirectTo ?? (needsSlashNormalization ? resolved.location.path : null),
  };
}

export function workspacePath(
  route: NavRoute,
  historyExpanded = false
): string {
  return workspaceLocation(route, historyExpanded).path;
}

export function buildHistoryState(
  route: NavRoute,
  historyMode: HistoryPanelMode
): AppHistoryState {
  return { route, historyMode };
}

export function historyStateForLocation(location: AppLocation): AppHistoryState {
  if (location.kind === 'mascot-lab') {
    return buildHistoryState('home', 'compact');
  }
  return buildHistoryState(
    location.route,
    location.historyExpanded ? 'expanded' : 'compact'
  );
}
