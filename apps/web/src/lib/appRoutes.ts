import type { HistoryPanelMode, NavRoute } from '../types/navigation';

export const MASCOT_LAB_PATH = '/mascot-lab';
export const HISTORY_VIEW_PATH = '/history';
export const CHAT_PATH_PREFIX = '/chat/';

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
  sessionId: string | null;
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

export function chatPath(sessionId: string): string {
  return `${CHAT_PATH_PREFIX}${encodeURIComponent(sessionId)}`;
}

function workspaceLocation(
  route: NavRoute,
  historyExpanded = false,
  sessionId: string | null = null
): WorkspaceLocation {
  const resolvedSessionId =
    route === 'home' && !historyExpanded ? sessionId : null;
  return {
    kind: 'workspace',
    route,
    historyExpanded,
    sessionId: resolvedSessionId,
    path:
      historyExpanded
        ? HISTORY_VIEW_PATH
        : resolvedSessionId
          ? chatPath(resolvedSessionId)
          : ROUTE_PATHS[route],
  };
}

function decodeSessionId(rawId: string): string | null {
  if (!rawId || rawId.includes('/')) return null;
  try {
    return decodeURIComponent(rawId);
  } catch {
    return null;
  }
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
  if (pathname === '/chat') {
    return { location: workspaceLocation('home'), redirectTo: '/' };
  }
  if (pathname.startsWith(CHAT_PATH_PREFIX)) {
    const sessionId = decodeSessionId(pathname.slice(CHAT_PATH_PREFIX.length));
    if (sessionId) {
      return {
        location: workspaceLocation('home', false, sessionId),
        redirectTo: null,
      };
    }
    return { location: workspaceLocation('home'), redirectTo: '/' };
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
  historyExpanded = false,
  sessionId: string | null = null
): string {
  return workspaceLocation(route, historyExpanded, sessionId).path;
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
