import React, { lazy, Suspense } from 'react';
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
import { MobileHeader } from './MobileHeader';
import { SidebarNav } from './SidebarNav';
import { WorkspaceLoading } from './WorkspaceLoading';

const ApprovalsView = lazy(() => import('../../features/approvals/ApprovalsView').then((m) => ({ default: m.ApprovalsView })));
const ArtifactsView = lazy(() => import('../../features/artifacts/ArtifactsView').then((m) => ({ default: m.ArtifactsView })));
const ConfigView = lazy(() => import('../../features/config/ConfigView').then((m) => ({ default: m.ConfigView })));
const DaemonsView = lazy(() => import('../../features/daemons/DaemonsView').then((m) => ({ default: m.DaemonsView })));
const EvalsView = lazy(() => import('../../features/evals/EvalsView').then((m) => ({ default: m.EvalsView })));
const HelpersView = lazy(() => import('../../features/helpers/HelpersView').then((m) => ({ default: m.HelpersView })));
const ExpandedHistoryView = lazy(() => import('../../features/history/ExpandedHistoryView').then((m) => ({ default: m.ExpandedHistoryView })));
const IntegrationsView = lazy(() => import('../../features/integrations/IntegrationsView').then((m) => ({ default: m.IntegrationsView })));
const MemoryVaultView = lazy(() => import('../../features/memory/MemoryVaultView').then((m) => ({ default: m.MemoryVaultView })));
const ScheduleView = lazy(() => import('../../features/schedule/ScheduleView').then((m) => ({ default: m.ScheduleView })));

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
    activeRoute === 'home' && historyMode !== 'expanded' && !activeSession;

  const welcomeAccentColor = resolveAgentMascotDesign(
    config.agentAppearance,
    selectedHelper === 'auto' ? 'manager' : selectedHelper,
    getBotAccent(selectedHelper)
  ).color;

  const showStreamBanner =
    !USE_MOCKS && (streamStatus === 'reconnecting' || streamStatus === 'offline');

  const viewKey =
    historyMode === 'expanded' ? 'expanded-history' : activeRoute;

  const showFloatingChat = shouldShowFloatingChat(activeRoute, historyMode);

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
      style={routeThemeStyle(theme, resolvedTheme)}
    >
      <MobileHeader />

      <div className="me2-route-shell relative flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Left Dock — compact icon rail with hover flyouts */}
        <div
          className="me2-sidebar-slot relative z-30 hidden shrink-0 lg:flex"
          style={
            showWelcomeBackdrop
              ? ({ '--dock-accent': welcomeAccentColor } as React.CSSProperties)
              : undefined
          }
        >
          <SidebarNav />
        </div>

        {/* Fluid Center Workspace — glass window floating beside the rail */}
        <main className="me2-main-window relative z-20 flex min-w-0 flex-1 flex-col overflow-hidden">
          {showWelcomeBackdrop && (
            <div
              aria-hidden="true"
              style={{ '--stage-accent': welcomeAccentColor } as React.CSSProperties}
              className="pointer-events-none absolute inset-0 z-0 isolate overflow-hidden rounded-[inherit]"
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
          <div className="relative z-10 flex min-h-0 flex-1">
            <div
              key={viewKey}
              className="me2-animate-view flex min-w-0 flex-1 flex-col overflow-hidden"
            >
              <Suspense fallback={<WorkspaceLoading />}>
 {renderCenterSurface()}
              </Suspense>
            </div>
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
            />
          </div>
        </div>
      )}
    </div>
  );
};
