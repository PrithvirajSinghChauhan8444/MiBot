import React, { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { AlertTriangle, WifiOff, X } from 'lucide-react';
import { USE_MOCKS } from '../../api/client';
import { resolveAgentMascotDesign } from '../mascot/mascotPresets';
import { getBotAccent } from '../../features/workspace/composerBots';
import { MainStage } from '../../features/workspace/MainStage';
import { RightChatPanel } from '../../features/workspace/RightChatPanel';
import { WelcomeHalftoneBackdrop } from '../../features/workspace/WelcomeHalftoneBackdrop';
import { resolveRouteTheme, routeThemeStyle } from '../../lib/routeThemes';
import { shouldShowFloatingChat } from '../../lib/routeAgents';
import { useThemeMode } from '../../state/appearance/ThemeContext';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { MorphRect } from '../../lib/motion';
import { MobileHeader } from './MobileHeader';
import { RouteMorphStage, type RouteMorphRequest } from './RouteMorphStage';
import { SidebarNav } from './SidebarNav';
import { WorkspaceLoading } from './WorkspaceLoading';

import {
  loadApprovalsView,
  loadArtifactsView,
  loadConfigView,
  loadDaemonsView,
  loadEvalsView,
  loadExpandedHistoryView,
  loadHelpersView,
  loadIntegrationsView,
  loadMemoryVaultView,
  loadScheduleView,
  PRELOADABLE_ROUTE_KEYS,
  preloadRouteView,
} from '../../lib/routeLoaders';

const ApprovalsView = lazy(() =>
  loadApprovalsView().then((m) => ({ default: m.ApprovalsView }))
);
const ArtifactsView = lazy(() =>
  loadArtifactsView().then((m) => ({ default: m.ArtifactsView }))
);
const ConfigView = lazy(() =>
  loadConfigView().then((m) => ({ default: m.ConfigView }))
);
const DaemonsView = lazy(() =>
  loadDaemonsView().then((m) => ({ default: m.DaemonsView }))
);
const EvalsView = lazy(() =>
  loadEvalsView().then((m) => ({ default: m.EvalsView }))
);
const HelpersView = lazy(() =>
  loadHelpersView().then((m) => ({ default: m.HelpersView }))
);
const ExpandedHistoryView = lazy(() =>
  loadExpandedHistoryView().then((m) => ({ default: m.ExpandedHistoryView }))
);
const IntegrationsView = lazy(() =>
  loadIntegrationsView().then((m) => ({ default: m.IntegrationsView }))
);
const MemoryVaultView = lazy(() =>
  loadMemoryVaultView().then((m) => ({ default: m.MemoryVaultView }))
);
const ScheduleView = lazy(() =>
  loadScheduleView().then((m) => ({ default: m.ScheduleView }))
);

function hexToRgbChannels(hex: string): string {
  const clean = hex.trim().replace('#', '');
  const normalized =
    clean.length === 3
      ? clean.split('').map((ch) => ch + ch).join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const value = Number.parseInt(normalized, 16);
  if (!Number.isFinite(value)) return '108, 140, 255';
  return `${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}`;
}

function buildHomeAccentStyle(accent: string, isLight: boolean): CSSProperties {
  const rgb = hexToRgbChannels(accent);
  if (isLight) {
    return {
      '--route-accent': accent,
      '--route-accent-base': accent,
      '--route-accent-ink': `color-mix(in srgb, ${accent} 64%, #14171f)`,
      '--route-accent-rgb': rgb,
      '--route-accent-soft': `color-mix(in srgb, ${accent} 12%, #ffffff)`,
      '--route-accent-soft-strong': `color-mix(in srgb, ${accent} 18%, #ffffff)`,
      '--route-accent-border': `color-mix(in srgb, ${accent} 34%, #ffffff)`,
      '--route-accent-border-soft': `color-mix(in srgb, ${accent} 20%, #ffffff)`,
      '--route-accent-border-strong': `color-mix(in srgb, ${accent} 50%, #ffffff)`,
      '--route-accent-wash': `color-mix(in srgb, ${accent} 6%, #ffffff)`,
      '--route-accent-wash-strong': `color-mix(in srgb, ${accent} 10%, #ffffff)`,
      '--route-accent-mid': accent,
      '--route-accent-ring': `color-mix(in srgb, ${accent} 30%, #ffffff)`,
    } as CSSProperties;
  }
  return {
    '--route-accent': accent,
    '--route-accent-base': accent,
    '--route-accent-ink': `color-mix(in srgb, ${accent} 78%, #f5f7fb)`,
    '--route-accent-rgb': rgb,
    '--route-accent-soft': `color-mix(in srgb, ${accent} 16%, #0b0e14)`,
    '--route-accent-soft-strong': `color-mix(in srgb, ${accent} 24%, #0b0e14)`,
    '--route-accent-border': `color-mix(in srgb, ${accent} 36%, #1b2030)`,
    '--route-accent-border-soft': `color-mix(in srgb, ${accent} 22%, #141824)`,
    '--route-accent-border-strong': `color-mix(in srgb, ${accent} 54%, #262c3d)`,
    '--route-accent-wash': `color-mix(in srgb, ${accent} 6%, #05060a)`,
    '--route-accent-wash-strong': `color-mix(in srgb, ${accent} 10%, #080a10)`,
    '--route-accent-mid': `color-mix(in srgb, ${accent} 72%, #ffffff)`,
    '--route-accent-ring': `color-mix(in srgb, ${accent} 34%, #2a3144)`,
  } as CSSProperties;
}

export const AppShell: React.FC = () => {
  const {
    activeRoute,
    historyMode,
    mobileNavOpen,
    setMobileNavOpen,
    backendError,
    clearBackendError,
    streamStatus,
    config,
    selectedHelper,
    activeSession,
  } = useWorkspace();

  const { resolvedTheme } = useThemeMode();
  const theme = resolveRouteTheme(activeRoute, historyMode);
  const showWelcomeBackdrop =
    activeRoute === 'home' && historyMode !== 'expanded';

  const welcomeAccentColor = resolveAgentMascotDesign(
    config.agentAppearance,
    selectedHelper === 'auto' ? 'manager' : selectedHelper,
    getBotAccent(selectedHelper)
  ).color;

  const homeAccentStyle = showWelcomeBackdrop
    ? buildHomeAccentStyle(welcomeAccentColor, resolvedTheme === 'light')
    : undefined;

  const showStreamBanner =
    !USE_MOCKS && (streamStatus === 'reconnecting' || streamStatus === 'offline');

  const viewKey =
    historyMode === 'expanded' ? 'expanded-history' : activeRoute;

  const [routeMorphRequest, setRouteMorphRequest] =
    useState<RouteMorphRequest | null>(null);
  const routeMorphIdRef = useRef(0);
  const viewKeyRef = useRef(viewKey);
  viewKeyRef.current = viewKey;
  const stageRef = useRef<HTMLDivElement>(null);

  const requestRouteMorph = useCallback(
    (fromRect: MorphRect, targetKey: string) => {
      if (targetKey === viewKeyRef.current) return;
      routeMorphIdRef.current += 1;
      setRouteMorphRequest({
        id: routeMorphIdRef.current,
        targetKey,
        fromRect,
      });
    },
    []
  );

  const releaseRouteMorph = useCallback((requestId: number) => {
    setRouteMorphRequest((previous) =>
      previous && previous.id === requestId ? null : previous
    );
  }, []);

  useEffect(() => {
    if (routeMorphRequest && routeMorphRequest.targetKey !== viewKey) {
      setRouteMorphRequest(null);
    }
  }, [routeMorphRequest, viewKey]);

  const activeMorphRequest =
    routeMorphRequest && routeMorphRequest.targetKey === viewKey
      ? routeMorphRequest
      : null;

  const showFloatingChat = shouldShowFloatingChat(activeRoute, historyMode);

  useEffect(() => {
    const preloadAllRoutes = () => {
      for (const key of PRELOADABLE_ROUTE_KEYS) {
        preloadRouteView(key);
      }
    };
    const idleCallback = window.requestIdleCallback;
    if (typeof idleCallback === 'function') {
      const idleId = idleCallback(preloadAllRoutes, { timeout: 1800 });
      return () => window.cancelIdleCallback(idleId);
    }
    const timeoutId = window.setTimeout(preloadAllRoutes, 900);
    return () => window.clearTimeout(timeoutId);
  }, []);

  const renderCenterSurface = () => {
    if (historyMode === 'expanded') {
      return <ExpandedHistoryView />;
    }

    switch (activeRoute) {
      case 'daily':
      case 'schedule':
        return <ScheduleView />;
      case 'artifacts':
        return <ArtifactsView />;
      case 'approvals':
        return <ApprovalsView />;
      case 'helpers':
        return <HelpersView />;
      case 'memory':
        return <MemoryVaultView />;
      case 'integrations':
        return <IntegrationsView />;
      case 'evals':
        return <EvalsView />;
      case 'daemons':
        return <DaemonsView />;
      case 'config':
        return <ConfigView />;
      case 'home':
      default:
        return <MainStage />;
    }
  };

  return (
    <div
      className="me2-route-root relative flex h-dvh w-full flex-col overflow-hidden"
      data-route-theme={theme.key}
      style={{ ...routeThemeStyle(theme, resolvedTheme), ...homeAccentStyle }}
    >
      <MobileHeader />

      <div className="me2-route-shell relative flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Left Dock — compact icon rail with hover flyouts */}
        <div
          className="me2-sidebar-slot relative z-[70] hidden shrink-0 lg:flex"
          style={
            showWelcomeBackdrop
              ? ({ '--dock-accent': welcomeAccentColor } as React.CSSProperties)
              : undefined
          }
        >
          <SidebarNav onRouteMorphRequest={requestRouteMorph} />
        </div>

        {/* Fluid Center Workspace — glass window floating beside the rail */}
        <main className="me2-main-window relative z-20 flex min-w-0 flex-1 flex-col overflow-hidden">
          {showWelcomeBackdrop && (
            <div
              aria-hidden="true"
              style={{ '--stage-accent': welcomeAccentColor } as React.CSSProperties}
              className={`me2-welcome-backdrop pointer-events-none absolute inset-0 z-0 isolate overflow-hidden rounded-[inherit]${
                activeSession ? ' me2-welcome-backdrop--thread' : ''
              }`}
            >
              <div className="me2-welcome-spotlight absolute inset-0" />
              <WelcomeHalftoneBackdrop
                accentColor={welcomeAccentColor}
                theme={resolvedTheme}
                agentKey={selectedHelper}
              />
              <div className="me2-welcome-glass-veil absolute inset-0" />
            </div>
          )}
 {(backendError || showStreamBanner) && (
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-elevated px-4 py-2 text-xs">
              <div className="flex min-w-0 items-center gap-2">
 {backendError ? (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-ink" aria-hidden="true" />
                    <span className="truncate font-medium text-rose-ink-strong" role="alert">
 {backendError}
                    </span>
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-ink" aria-hidden="true" />
                    <span className="font-medium text-amber-ink">
 {streamStatus === 'reconnecting'
                        ? 'Reconnecting live event stream…'
                        : 'Live event stream is offline.'}
                    </span>
                  </>
                )}
              </div>
 {backendError && (
                <button
                  type="button"
                  onClick={clearBackendError}
                  aria-label="Dismiss error"
                  className="me2-pressable inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-ink-secondary hover:bg-surface-hover hover:text-ink cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Dismiss</span>
                </button>
              )}
            </div>
          )}
          <div ref={stageRef} className="relative z-10 flex min-h-0 flex-1">
            <RouteMorphStage
              key={viewKey}
              morphRequest={activeMorphRequest}
              stageRef={stageRef}
              onRelease={releaseRouteMorph}
            >
              <Suspense fallback={<WorkspaceLoading />}>
 {renderCenterSurface()}
              </Suspense>
            </RouteMorphStage>
          </div>
 {showFloatingChat && <RightChatPanel />}
        </main>
      </div>

 {/* Mobile & Tablet Left Navigation Drawer */}
 {mobileNavOpen && (
        <div
          className="me2-animate-backdrop fixed inset-0 z-50 flex bg-black/70 backdrop-blur-[2px] lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        >
          <div
            className="me2-sidebar-drawer-shell me2-animate-drawer-left h-full"
            onClick={(e) => e.stopPropagation()}
          >
            <SidebarNav
              variant="drawer"
              onCloseMobile={() => setMobileNavOpen(false)}
              onRouteMorphRequest={requestRouteMorph}
            />
          </div>
        </div>
      )}
    </div>
  );
};
