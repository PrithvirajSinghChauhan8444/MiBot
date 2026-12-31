import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useReducedMotion } from 'framer-motion';
import {
  ChevronDown,
  ChevronsUpDown,
  History,
  LayoutGrid,
  Plus,
  X,
} from 'lucide-react';
import { Me2Emblem } from '../ui/Me2Emblem';
import { useWorkspace } from '../../state/WorkspaceContext';
import {
  captureMorphRect,
  DOCK_FLOW_SPRING,
  INSTANT_TRANSITION,
  type MorphRect,
} from '../../lib/motion';
import { preloadRouteView } from '../../lib/routeLoaders';
import { measureDockCenterY } from './dockLensGeometry';
import type { DaemonInfo } from '../../types/daemons';
import type { ConfigTab, NavRoute } from '../../types/navigation';
import { SidebarAccountFlyout } from './SidebarAccountFlyout';
import { AskAgentTrigger } from './AskAgentTrigger';
import {
  buildWorkspaceNavItems,
  formatSafetyLabel,
  getInitials,
  TOOL_NAV_ITEMS,
  type NavItemConfig,
} from './sidebarConfig';
import { SidebarMoreFlyout } from './SidebarMoreFlyout';
import { SidebarMorphFlyout } from './SidebarMorphFlyout';
import { getFlyoutDirection, type FlyoutKind } from './sidebarMorphGeometry';
import {
  SidebarNotchSurface,
} from './SidebarNotchSurface';
import {
  isQuickWidgetRoute,
  SidebarQuickWidget,
  type QuickWidgetRoute,
} from './SidebarQuickWidget';
import { SidebarRecentsPanel } from './SidebarRecentsPanel';

interface SidebarNavProps {
  onCloseMobile?: () => void;
  variant?: 'desktop' | 'drawer';
  onRouteMorphRequest?: (fromRect: MorphRect, targetKey: string) => void;
}

interface NavPillStyle extends React.CSSProperties {
  '--active-index': number;
}

const SidebarTooltip: React.FC<{ label: string }> = ({ label }) => (
  <span className="me2-sidebar__tooltip" aria-hidden="true">
    {label}
  </span>
);

export const SidebarNav: React.FC<SidebarNavProps> = ({
  onCloseMobile,
  variant = 'desktop',
  onRouteMorphRequest,
}) => {
  const {
    activeRoute,
    setActiveRoute,
    createNewChat,
    setHistoryMode,
    historyMode,
    pendingApprovalCount,
    unreadNotificationCount,
    sessions,
    activeSessionId,
    selectSession,
    historySearch,
    setHistorySearch,
    config,
    configTab,
    setConfigTab,
  } = useWorkspace();

  const isDrawer = variant === 'drawer';
  const sidebarUid = useId();
  const moreMenuId = `me2-sidebar-more-${sidebarUid}`;
  const recentsPanelId = `me2-sidebar-recents-${sidebarUid}`;
  const accountMenuId = `me2-sidebar-account-${sidebarUid}`;

  const [flyout, setFlyout] = useState<FlyoutKind | null>(null);
  const [renderedFlyout, setRenderedFlyout] = useState<{
    kind: FlyoutKind;
    closing: boolean;
  } | null>(null);
  const [flyoutDirection, setFlyoutDirection] = useState<-1 | 0 | 1>(0);
  const [notchHeight, setNotchHeight] = useState<number>(500);
  const [hoveredDockSlot, setHoveredDockSlot] = useState<string | null>(null);
  const [cachedDaemons, setCachedDaemons] = useState<DaemonInfo[] | null>(null);
  const handleCacheDaemons = useCallback((list: DaemonInfo[]) => {
    setCachedDaemons(list);
  }, []);
  const prefersReducedMotion = useReducedMotion();
  const lensY = useMotionValue(0);
  const activeAnchorY = useMotionValue(0);
  const lensAnimationRef = useRef<ReturnType<typeof animate> | null>(null);
  const anchorAnimationRef = useRef<ReturnType<typeof animate> | null>(null);
  const dockInitializedRef = useRef(false);
  const asideRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const railNavRef = useRef<HTMLElement>(null);
  const recentsAnchorRef = useRef<HTMLDivElement>(null);
  const recentsButtonRef = useRef<HTMLButtonElement>(null);
  const moreWrapRef = useRef<HTMLDivElement>(null);
  const morePanelRef = useRef<HTMLDivElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const accountAnchorRef = useRef<HTMLDivElement>(null);
  const accountPanelRef = useRef<HTMLDivElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const quickAnchorsRef = useRef<Partial<Record<QuickWidgetRoute, HTMLDivElement | null>>>({});
  const quickButtonsRef = useRef<Partial<Record<QuickWidgetRoute, HTMLButtonElement | null>>>({});
  const morphShellRef = useRef<HTMLDivElement>(null);
  const flyoutOpenTimerRef = useRef<number | null>(null);
  const flyoutCloseTimerRef = useRef<number | null>(null);
  const flyoutExitTimerRef = useRef<number | null>(null);
  const flyoutSourceRef = useRef<'hover' | 'click' | null>(null);
  const asideHoveredRef = useRef(false);

  const badgeCount = pendingApprovalCount + unreadNotificationCount;
  const safetyLabel = formatSafetyLabel(config.safetyMode);
  const initials = getInitials(config.userName);

  const workspaceItems = buildWorkspaceNavItems(badgeCount);
  const toolItems = TOOL_NAV_ITEMS;

  const showActiveRoute = historyMode !== 'expanded';
  const activeDrawerIndex = showActiveRoute
    ? workspaceItems.findIndex((item) => item.id === activeRoute)
    : -1;
  const activeToolItem = showActiveRoute
    ? toolItems.find((item) => item.id === activeRoute)
    : undefined;
  const isConfigActive = showActiveRoute && activeRoute === 'config';

  const drawerPillStyle: NavPillStyle = {
    '--active-index': Math.max(activeDrawerIndex, 0),
    opacity: activeDrawerIndex >= 0 ? 1 : 0,
  };

  const moreLabel = activeToolItem ? activeToolItem.label : 'Workspace tools';
  const MoreIcon = activeToolItem ? activeToolItem.icon : LayoutGrid;
  const moreOpen = flyout === 'more';
  const recentsOpen = flyout === 'recents';
  const accountOpen = flyout === 'account';
  const moreRendered = renderedFlyout?.kind === 'more';
  const flyoutState: 'open' | 'closing' = renderedFlyout?.closing ? 'closing' : 'open';

  let activeDockSlot: string | null = null;
  if (showActiveRoute) {
    if (activeRoute === 'home') {
      activeDockSlot = 'home';
    } else if (activeRoute === 'config') {
      activeDockSlot = 'profile';
    } else if (isQuickWidgetRoute(activeRoute)) {
      activeDockSlot = activeRoute;
    } else if (activeToolItem) {
      activeDockSlot = 'more';
    }
  }
  const liveFlyout = renderedFlyout && !renderedFlyout.closing;
  const flyoutDockSlot = liveFlyout
    ? renderedFlyout.kind === 'account'
      ? 'profile'
      : renderedFlyout.kind
    : null;
  const lensTargetSlot = hoveredDockSlot ?? flyoutDockSlot ?? activeDockSlot;
  const isLensOnActive =
    lensTargetSlot !== null && lensTargetSlot === activeDockSlot;
  const lensState = isLensOnActive ? 'active' : 'hover';
  const activeAnchorVisible = activeDockSlot !== null && !isLensOnActive;

  const visibleSessions = sessions.filter((session) => {
    if (session.status === 'archived') return false;
    if (!historySearch.trim()) return true;
    const query = historySearch.toLowerCase();
    return (
      session.title.toLowerCase().includes(query) ||
      session.preview.toLowerCase().includes(query)
    );
  });

  useLayoutEffect(() => {
    if (isDrawer) return;
    const aside = asideRef.current;
    if (!aside) return;

    const measure = () => {
      const asideRect = aside.getBoundingClientRect();
      if (asideRect.height > 0) {
        setNotchHeight(Math.round(asideRect.height));
      }
      const contentEl = contentRef.current;
      if (!contentEl) return;

      const centerForSlot = (slot: string | null): number | null => {
        if (!slot) return null;
        const element = contentEl.querySelector<HTMLElement>(
          `[data-dock-slot="${slot}"]`
        );
        if (!element) return null;
        return measureDockCenterY(element, contentEl);
      };
      const nextLensY = centerForSlot(lensTargetSlot);
      const nextAnchorY = centerForSlot(activeDockSlot);
      const transition = prefersReducedMotion
        ? INSTANT_TRANSITION
        : DOCK_FLOW_SPRING;

      if (!dockInitializedRef.current) {
        if (nextLensY !== null) lensY.jump(nextLensY);
        if (nextAnchorY !== null) activeAnchorY.jump(nextAnchorY);
        dockInitializedRef.current = true;
        return;
      }

      if (nextLensY !== null) {
        lensAnimationRef.current?.stop();
        lensAnimationRef.current = animate(lensY, nextLensY, transition);
      }
      if (nextAnchorY !== null) {
        anchorAnimationRef.current?.stop();
        anchorAnimationRef.current = animate(
          activeAnchorY,
          nextAnchorY,
          transition
        );
      }
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(aside);
    if (contentRef.current) {
      observer.observe(contentRef.current);
    }
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [
    isDrawer,
    activeRoute,
    historyMode,
    showActiveRoute,
    activeDockSlot,
    lensTargetSlot,
    lensY,
    activeAnchorY,
    prefersReducedMotion,
  ]);

  useEffect(
    () => () => {
      lensAnimationRef.current?.stop();
      anchorAnimationRef.current?.stop();
    },
    []
  );

  const pickClosestDockSlot = (clientY: number): string | null => {
    const nav = railNavRef.current;
    if (!nav) return null;
    const items = Array.from(
      nav.querySelectorAll<HTMLElement>('[data-dock-item="true"]')
    );
    let closestSlot: string | null = null;
    let closestDistance = Number.POSITIVE_INFINITY;
    for (const item of items) {
      const slot = item.dataset.dockSlot;
      if (!slot) continue;
      const rect = item.getBoundingClientRect();
      if (rect.height <= 0) continue;
      const distance = Math.abs(rect.top + rect.height / 2 - clientY);
      if (distance < closestDistance) {
        closestDistance = distance;
        closestSlot = slot;
      }
    }
    return closestSlot;
  };

  const handleRailPointerTrack = (clientY: number) => {
    if (isDrawer) return;
    const nextSlot = pickClosestDockSlot(clientY);
    setHoveredDockSlot((previous) =>
      previous === nextSlot ? previous : nextSlot
    );
  };

  const clearFlyoutCloseTimer = () => {
    if (flyoutCloseTimerRef.current !== null) {
      window.clearTimeout(flyoutCloseTimerRef.current);
      flyoutCloseTimerRef.current = null;
    }
  };

  const clearFlyoutTimers = () => {
    if (flyoutOpenTimerRef.current !== null) {
      window.clearTimeout(flyoutOpenTimerRef.current);
      flyoutOpenTimerRef.current = null;
    }
    clearFlyoutCloseTimer();
    if (flyoutExitTimerRef.current !== null) {
      window.clearTimeout(flyoutExitTimerRef.current);
      flyoutExitTimerRef.current = null;
    }
  };

  const beginFlyoutRetract = () => {
    flyoutSourceRef.current = null;
    setFlyout(null);
    if (flyoutExitTimerRef.current !== null) {
      window.clearTimeout(flyoutExitTimerRef.current);
    }
    setRenderedFlyout((prev) =>
      prev ? { kind: prev.kind, closing: true } : null
    );
    flyoutExitTimerRef.current = window.setTimeout(() => {
      flyoutExitTimerRef.current = null;
      setRenderedFlyout(null);
    }, 210);
  };

  const closeFlyout = () => {
    clearFlyoutTimers();
    beginFlyoutRetract();
  };

  const closeFlyoutImmediately = () => {
    clearFlyoutTimers();
    flyoutSourceRef.current = null;
    setFlyout(null);
    setRenderedFlyout(null);
  };

  const captureRouteOrigin = (
    targetRoute: string,
    triggerElement?: HTMLElement | null
  ): MorphRect | null => {
    const shell = morphShellRef.current;
    const liveFlyout = renderedFlyout && !renderedFlyout.closing;
    const clickedInsideShell = Boolean(
      shell && triggerElement && shell.contains(triggerElement)
    );
    if (
      shell &&
      liveFlyout &&
      (renderedFlyout.kind === targetRoute || clickedInsideShell)
    ) {
      return captureMorphRect(shell, 18);
    }
    if (triggerElement) {
      return captureMorphRect(triggerElement, 12);
    }
    return null;
  };

  const openFlyout = (kind: FlyoutKind, source: 'hover' | 'click') => {
    clearFlyoutCloseTimer();
    if (flyoutExitTimerRef.current !== null) {
      window.clearTimeout(flyoutExitTimerRef.current);
      flyoutExitTimerRef.current = null;
    }
    const prevKind = flyout ?? renderedFlyout?.kind ?? null;
    setFlyoutDirection(getFlyoutDirection(prevKind, kind));
    flyoutSourceRef.current = source;
    setFlyout(kind);
    setRenderedFlyout({ kind, closing: false });
  };

  useEffect(() => {
    if (!flyout) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!asideRef.current?.contains(target)) {
        closeFlyout();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const trigger =
        flyout === 'more'
          ? moreButtonRef.current
          : flyout === 'account'
          ? accountButtonRef.current
          : flyout === 'recents'
          ? recentsButtonRef.current
          : quickButtonsRef.current[flyout];
      beginFlyoutRetract();
      trigger?.focus();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [flyout]);

  useEffect(() => {
    if (!onCloseMobile) return;

    const handleDrawerEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !flyout) {
        onCloseMobile();
      }
    };

    document.addEventListener('keydown', handleDrawerEscape);
    return () => document.removeEventListener('keydown', handleDrawerEscape);
  }, [flyout, onCloseMobile]);

  useEffect(() => () => clearFlyoutTimers(), []);

  const scheduleHoverFlyoutClose = () => {
    if (isDrawer) return;
    if (flyoutOpenTimerRef.current !== null) {
      window.clearTimeout(flyoutOpenTimerRef.current);
      flyoutOpenTimerRef.current = null;
    }
    clearFlyoutCloseTimer();

    const attemptClose = () => {
      flyoutCloseTimerRef.current = null;
      // View transitions retarget pointer events, so wait until the theme
      // reveal finishes before trusting hover state.
      if (document.documentElement.dataset.themeTransition) {
        flyoutCloseTimerRef.current = window.setTimeout(attemptClose, 150);
        return;
      }
      // Keep the preview open only while the pointer is actually on the
      // preview card, not merely anywhere inside the sidebar. Hovering a
      // different rail item retargets immediately; hovering a non-preview
      // control (Home, New chat, Ask) dismisses the previous preview.
      if (morphShellRef.current?.matches(':hover')) {
        return;
      }
      const activeElement = document.activeElement;
      const typingInPanel =
        activeElement instanceof HTMLInputElement &&
        (recentsAnchorRef.current?.contains(activeElement) ||
          morphShellRef.current?.contains(activeElement));
      if (typingInPanel) return;
      beginFlyoutRetract();
      if (!asideHoveredRef.current) {
        setHoveredDockSlot(null);
      }
    };

    flyoutCloseTimerRef.current = window.setTimeout(attemptClose, 280);
  };

  const handleFlyoutPointerEnter =
    (kind: FlyoutKind) => (event: React.PointerEvent<HTMLDivElement>) => {
      if (isDrawer || event.pointerType === 'touch') return;
      if (isQuickWidgetRoute(kind)) {
        preloadRouteView(kind);
      } else if (kind === 'account') {
        preloadRouteView('config');
      } else if (kind === 'recents') {
        preloadRouteView('expanded-history');
      }
      clearFlyoutCloseTimer();
      if (flyout === kind) return;
      if (flyout !== null || renderedFlyout !== null) {
        openFlyout(kind, 'hover');
        return;
      }
      if (flyoutOpenTimerRef.current !== null) {
        window.clearTimeout(flyoutOpenTimerRef.current);
      }
      flyoutOpenTimerRef.current = window.setTimeout(() => {
        flyoutOpenTimerRef.current = null;
        openFlyout(kind, 'hover');
      }, 25);
    };

  const handleFlyoutPointerLeave = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isDrawer || event.pointerType === 'touch') return;
    scheduleHoverFlyoutClose();
  };

  const toggleFlyout = (kind: FlyoutKind) => {
    clearFlyoutTimers();
    if (flyout !== kind) {
      openFlyout(kind, 'click');
      return;
    }
    if (flyoutSourceRef.current === 'hover') {
      flyoutSourceRef.current = 'click';
      return;
    }
    closeFlyout();
  };

  const handleNewChat = (triggerElement?: HTMLElement | null) => {
    const currentKey =
      historyMode === 'expanded' ? 'expanded-history' : activeRoute;
    const origin =
      currentKey !== 'home' ? captureRouteOrigin('home', triggerElement) : null;
    closeFlyoutImmediately();
    if (origin) {
      onRouteMorphRequest?.(origin, 'home');
    }
    createNewChat();
    onCloseMobile?.();
  };

  const handleNavClick = (
    route: NavRoute,
    triggerElement?: HTMLElement | null
  ) => {
    const targetKey = route;
    const currentKey =
      historyMode === 'expanded' ? 'expanded-history' : activeRoute;
    const origin =
      targetKey !== currentKey
        ? captureRouteOrigin(route, triggerElement)
        : null;
    preloadRouteView(targetKey);
    closeFlyoutImmediately();
    if (origin) {
      onRouteMorphRequest?.(origin, targetKey);
    }
    if (historyMode === 'expanded') {
      setHistoryMode('compact');
    }
    setActiveRoute(route);
    onCloseMobile?.();
  };

  const handleSelectHistorySession = (
    sessionId: string,
    triggerElement?: HTMLElement | null
  ) => {
    const currentKey =
      historyMode === 'expanded' ? 'expanded-history' : activeRoute;
    const origin =
      currentKey !== 'home' ? captureRouteOrigin('home', triggerElement) : null;
    preloadRouteView('home');
    closeFlyoutImmediately();
    if (origin) {
      onRouteMorphRequest?.(origin, 'home');
    }
    selectSession(sessionId);
    onCloseMobile?.();
  };

  const handleOpenSettings = (
    tab?: ConfigTab,
    triggerElement?: HTMLElement | null
  ) => {
    const targetKey = 'config';
    const currentKey =
      historyMode === 'expanded' ? 'expanded-history' : activeRoute;
    const origin =
      targetKey !== currentKey
        ? captureRouteOrigin('config', triggerElement)
        : null;
    preloadRouteView('config');
    closeFlyoutImmediately();
    if (origin) {
      onRouteMorphRequest?.(origin, targetKey);
    }
    if (historyMode === 'expanded') {
      setHistoryMode('compact');
    }
    if (tab) {
      setConfigTab(tab);
    }
    setActiveRoute('config');
    onCloseMobile?.();
  };

  const handleToggleHistoryView = (triggerElement?: HTMLElement | null) => {
    const nextMode = historyMode === 'expanded' ? 'compact' : 'expanded';
    const currentKey =
      historyMode === 'expanded' ? 'expanded-history' : activeRoute;
    const targetKey = nextMode === 'expanded' ? 'expanded-history' : activeRoute;
    const origin =
      targetKey !== currentKey
        ? captureRouteOrigin(activeRoute, triggerElement)
        : null;
    preloadRouteView(targetKey);
    closeFlyoutImmediately();
    if (origin) {
      onRouteMorphRequest?.(origin, targetKey);
    }
    setHistoryMode(nextMode);
    onCloseMobile?.();
  };

  const handleFlyoutTriggerKeyDown =
    (
      kind: FlyoutKind,
      panelRef: React.RefObject<HTMLDivElement | null>
    ) =>
    (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      if (flyout !== kind) {
        openFlyout(kind, 'click');
        return;
      }
      const menuButtons = Array.from(
        panelRef.current?.querySelectorAll<HTMLButtonElement>('button, a') ?? []
      );
      if (menuButtons.length === 0) return;
      const target =
        event.key === 'ArrowDown'
          ? menuButtons[0]
          : menuButtons[menuButtons.length - 1];
      target.focus();
    };

  const renderNavButton = (item: NavItemConfig) => {
    const Icon = item.icon;
    const active = showActiveRoute && activeRoute === item.id;
    const hasQuickWidget = !isDrawer && isQuickWidgetRoute(item.id);

    const buttonEl = (
      <button
        key={hasQuickWidget ? undefined : item.id}
        ref={
          hasQuickWidget
            ? (el) => {
                quickButtonsRef.current[item.id as QuickWidgetRoute] = el;
              }
            : undefined
        }
        type="button"
        data-dock-item={hasQuickWidget ? undefined : 'true'}
        data-dock-slot={hasQuickWidget ? undefined : item.id}
        onClick={(event) => handleNavClick(item.id, event.currentTarget)}
        onPointerEnter={() => {
          preloadRouteView(item.id);
          if (!isDrawer && !hasQuickWidget && (flyout || renderedFlyout)) {
            closeFlyout();
          }
        }}
        onFocus={() => {
          preloadRouteView(item.id);
          if (hasQuickWidget && active) {
            clearFlyoutTimers();
            if (flyout || renderedFlyout) {
              beginFlyoutRetract();
            }
          }
        }}
        aria-current={active ? 'page' : undefined}
        aria-label={
          item.badge !== undefined
            ? `${item.label}, ${item.badge} items need attention`
            : item.label
        }
        className="me2-sidebar__item me2-sidebar__tip"
      >
        <Icon
          className="me2-sidebar__icon"
          strokeWidth={active ? 2.15 : 1.75}
          aria-hidden="true"
        />
        <span className="me2-sidebar__item-label">{item.label}</span>
        {item.badge !== undefined && (
          <span className="me2-sidebar__badge">{item.badge}</span>
        )}
        {!hasQuickWidget && <SidebarTooltip label={item.label} />}
      </button>
    );

    if (!hasQuickWidget) {
      return buttonEl;
    }

    const widgetRoute = item.id as QuickWidgetRoute;
    const widgetOpen = flyout === widgetRoute;

    return (
      <div
        key={item.id}
        ref={(el) => {
          quickAnchorsRef.current[widgetRoute] = el;
        }}
        className="me2-sidebar__flyout-anchor me2-sidebar__quick-anchor"
        data-open={widgetOpen ? 'true' : 'false'}
        data-dock-item="true"
        data-dock-slot={widgetRoute}
        onPointerEnter={(event) => {
          if (active && showActiveRoute) {
            clearFlyoutTimers();
            if (flyout || renderedFlyout) {
              beginFlyoutRetract();
            }
            return;
          }
          handleFlyoutPointerEnter(widgetRoute)(event);
        }}
        onPointerLeave={handleFlyoutPointerLeave}
      >
        {buttonEl}
      </div>
    );
  };

  const renderMoreWrap = (placement: 'above' | 'right') => (
    <div
      ref={moreWrapRef}
      className="me2-sidebar__more-wrap"
      data-open={moreOpen ? 'true' : 'false'}
      data-dock-item={isDrawer ? undefined : 'true'}
      data-dock-slot={isDrawer ? undefined : 'more'}
      onPointerEnter={handleFlyoutPointerEnter('more')}
      onPointerLeave={handleFlyoutPointerLeave}
    >
      {isDrawer && (
        <span
          className="me2-sidebar__nav-pill"
          style={{ opacity: activeToolItem && !moreOpen ? 1 : 0 }}
          aria-hidden="true"
        />
      )}
      <button
        ref={moreButtonRef}
        type="button"
        onClick={() => toggleFlyout('more')}
        onKeyDown={handleFlyoutTriggerKeyDown('more', morePanelRef)}
        aria-expanded={moreOpen}
        aria-haspopup="true"
        aria-controls={moreMenuId}
        aria-current={activeToolItem ? 'page' : undefined}
        aria-label={moreLabel}
        className="me2-sidebar__item me2-sidebar__more-button me2-sidebar__tip"
      >
        <MoreIcon
          className="me2-sidebar__icon"
          strokeWidth={activeToolItem ? 2.15 : 1.75}
          aria-hidden="true"
        />
        <span className="me2-sidebar__item-label">{moreLabel}</span>
        <ChevronDown className="me2-sidebar__more-chevron" aria-hidden="true" />
        <SidebarTooltip label={moreLabel} />
      </button>

      {isDrawer && moreRendered && (
        <SidebarMoreFlyout
          key="more"
          menuId={moreMenuId}
          panelRef={morePanelRef}
          placement={placement}
          state={flyoutState}
          items={toolItems}
          activeRoute={activeRoute}
          showActiveRoute={showActiveRoute}
          onSelectRoute={(route, triggerElement) =>
            handleNavClick(route, triggerElement)
          }
        />
      )}
    </div>
  );

  const renderRecents = () => (
    <SidebarRecentsPanel
      sessions={visibleSessions}
      activeSessionId={activeSessionId}
      activeRoute={activeRoute}
      historyMode={historyMode}
      search={historySearch}
      onSearchChange={setHistorySearch}
      onToggleHistoryView={handleToggleHistoryView}
      onSelectSession={handleSelectHistorySession}
    />
  );

  return (
    <>
      <aside
        ref={asideRef}
        className="me2-sidebar"
        data-expanded={isDrawer ? 'true' : 'false'}
        data-variant={variant}
        data-flyout={flyout ?? 'none'}
        data-more-open={moreOpen ? 'true' : 'false'}
        data-lens-on-active={
          !isDrawer ? (isLensOnActive ? 'true' : 'false') : undefined
        }
        onPointerEnter={() => {
          asideHoveredRef.current = true;
          clearFlyoutCloseTimer();
        }}
        onPointerLeave={() => {
          asideHoveredRef.current = false;
          setHoveredDockSlot(null);
          if (!flyout) {
            return;
          }
          scheduleHoverFlyoutClose();
        }}
        aria-label="Primary sidebar"
        onPointerMove={clearFlyoutCloseTimer}
      >
        {isDrawer ? (
          <div className="me2-sidebar__surface" aria-hidden="true" />
        ) : (
          <SidebarNotchSurface height={notchHeight} />
        )}

        <div ref={contentRef} className="me2-sidebar__content">
          {!isDrawer && (
            <>
              <motion.span
                className="me2-sidebar__active-anchor"
                data-visible={activeAnchorVisible ? 'true' : 'false'}
                style={{
                  y: activeAnchorY,
                  opacity: activeAnchorVisible ? 1 : 0,
                }}
                aria-hidden="true"
              />
              <motion.span
                className="me2-sidebar__dock-lens"
                data-state={lensState}
                data-visible={lensTargetSlot ? 'true' : 'false'}
                style={{
                  y: lensY,
                  opacity: lensTargetSlot ? 1 : 0,
                }}
                aria-hidden="true"
              />
            </>
          )}
          {isDrawer && (
            <header className="me2-sidebar__header">
              <button
                type="button"
                onClick={(event) => handleNavClick('home', event.currentTarget)}
                className="me2-sidebar__brand me2-sidebar__tip"
                aria-label="Me2 — go to Home"
              >
                <span className="me2-sidebar__brand-orb">
                  <Me2Emblem variant="mark" className="h-full w-full" />
                </span>
                <span className="me2-sidebar__brand-copy">
                  <span className="me2-sidebar__brand-name">Me2</span>
                  <span className="me2-sidebar__brand-sub">Workspace</span>
                </span>
              </button>

              {onCloseMobile && (
                <button
                  type="button"
                  onClick={onCloseMobile}
                  aria-label="Close navigation"
                  title="Close navigation"
                  className="me2-sidebar__toggle"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </header>
          )}

          {isDrawer ? (
            <>
              <div className="me2-sidebar__quick">
                <button
                  type="button"
                  onClick={(event) => handleNewChat(event.currentTarget)}
                  aria-label="New chat"
                  className="me2-sidebar__new-chat me2-sidebar__tip"
                >
                  <span className="me2-sidebar__new-chat-icon">
                    <Plus
                      className="h-[18px] w-[18px]"
                      strokeWidth={2.2}
                      aria-hidden="true"
                    />
                  </span>
                  <span className="me2-sidebar__new-chat-label">New chat</span>
                </button>
              </div>

              <div className="me2-sidebar__scroll">
                <div className="me2-sidebar__section-label" aria-hidden="true">
                  Workspace
                </div>

                <nav aria-label="Main navigation" className="me2-sidebar__nav">
                  <span
                    className="me2-sidebar__nav-pill"
                    style={drawerPillStyle}
                    aria-hidden="true"
                  />
                  {workspaceItems.map(renderNavButton)}
                </nav>

                {renderMoreWrap('above')}
                {renderRecents()}
              </div>
            </>
          ) : (
            <nav
              ref={railNavRef}
              aria-label="Main navigation"
              className="me2-sidebar__nav me2-sidebar__rail-nav"
              onPointerEnter={(event) => {
                if (event.pointerType === 'touch') return;
                handleRailPointerTrack(event.clientY);
              }}
              onPointerMove={(event) => {
                if (event.pointerType === 'touch') return;
                handleRailPointerTrack(event.clientY);
              }}
              onPointerLeave={() => setHoveredDockSlot(null)}
            >
              {renderNavButton(workspaceItems[0])}

              <button
                type="button"
                data-dock-item="true"
                data-dock-slot="new-chat"
                onClick={(event) => handleNewChat(event.currentTarget)}
                onPointerEnter={() => {
                  if (flyout || renderedFlyout) {
                    closeFlyout();
                  }
                }}
                aria-label="New chat"
                className="me2-sidebar__item me2-sidebar__tip"
              >
                <Plus
                  className="me2-sidebar__icon"
                  strokeWidth={1.85}
                  aria-hidden="true"
                />
                <SidebarTooltip label="New chat" />
              </button>

              <div
                ref={recentsAnchorRef}
                className="me2-sidebar__flyout-anchor me2-sidebar__recents-anchor"
                data-open={recentsOpen ? 'true' : 'false'}
                data-dock-item="true"
                data-dock-slot="recents"
                onPointerEnter={handleFlyoutPointerEnter('recents')}
                onPointerLeave={handleFlyoutPointerLeave}
              >
                <button
                  ref={recentsButtonRef}
                  type="button"
                  onClick={() => toggleFlyout('recents')}
                  aria-label="Recent chats"
                  aria-expanded={recentsOpen}
                  aria-haspopup="true"
                  aria-controls={recentsPanelId}
                  className="me2-sidebar__item me2-sidebar__tip"
                >
                  <History
                    className="me2-sidebar__icon"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <SidebarTooltip label="Recent chats" />
                </button>
              </div>

              {workspaceItems.slice(1).map(renderNavButton)}
              {renderMoreWrap('right')}
            </nav>
          )}

        <footer className="me2-sidebar__footer">
          {!isDrawer && (
            <AskAgentTrigger
              variant="dock"
              onPointerEnter={() => {
                setHoveredDockSlot(null);
                if (flyout || renderedFlyout) {
                  closeFlyout();
                }
              }}
            />
          )}
          <div
            ref={accountAnchorRef}
            className="me2-sidebar__flyout-anchor me2-sidebar__account-anchor"
            data-open={accountOpen ? 'true' : 'false'}
            onPointerEnter={handleFlyoutPointerEnter('account')}
            onPointerLeave={handleFlyoutPointerLeave}
          >
            <button
              ref={accountButtonRef}
              type="button"
              data-dock-slot={isDrawer ? undefined : 'profile'}
              onClick={(event) => handleOpenSettings(undefined, event.currentTarget)}
              onPointerEnter={() => {
                preloadRouteView('config');
                if (!isDrawer) setHoveredDockSlot('profile');
              }}
              onFocus={() => preloadRouteView('config')}
              onPointerLeave={() => {
                if (!isDrawer) {
                  setHoveredDockSlot((previous) =>
                    previous === 'profile' ? null : previous
                  );
                }
              }}
              onKeyDown={handleFlyoutTriggerKeyDown('account', accountPanelRef)}
              aria-current={isConfigActive ? 'page' : undefined}
              aria-expanded={!isDrawer ? accountOpen : undefined}
              aria-haspopup={!isDrawer ? 'true' : undefined}
              aria-controls={!isDrawer ? accountMenuId : undefined}
              aria-label={`${config.userName}, ${safetyLabel}. Open settings`}
              className="me2-sidebar__profile me2-sidebar__tip"
            >
              <span className="me2-sidebar__avatar">
                {initials}
                <span className="me2-sidebar__presence" aria-hidden="true" />
              </span>
              <span className="me2-sidebar__profile-copy">
                <span className="me2-sidebar__profile-name">
                  {config.userName}
                </span>
                <span className="me2-sidebar__profile-meta">
                  Settings · {safetyLabel}
                </span>
              </span>
              <ChevronsUpDown
                className="me2-sidebar__profile-chevron"
                aria-hidden="true"
              />
              <SidebarTooltip label={`${config.userName} · Settings`} />
            </button>
          </div>
        </footer>
      </div>

      {!isDrawer && renderedFlyout && (
        <SidebarMorphFlyout
          flyoutKind={renderedFlyout.kind}
          flyoutState={flyoutState}
          direction={flyoutDirection}
          asideRef={asideRef}
          anchorElement={
            renderedFlyout.kind === 'recents'
              ? recentsAnchorRef.current
              : renderedFlyout.kind === 'more'
              ? moreWrapRef.current
              : renderedFlyout.kind === 'account'
              ? accountAnchorRef.current
              : quickAnchorsRef.current[renderedFlyout.kind] ?? null
          }
          shellRef={morphShellRef}
          onPointerEnter={(event) => {
            if (isDrawer || event.pointerType === 'touch') return;
            if (flyoutCloseTimerRef.current !== null) {
              window.clearTimeout(flyoutCloseTimerRef.current);
              flyoutCloseTimerRef.current = null;
            }
            if (renderedFlyout.closing) {
              openFlyout(renderedFlyout.kind, 'hover');
            }
          }}
          onPointerLeave={handleFlyoutPointerLeave}
        >
          {renderedFlyout.kind === 'recents' && (
            <div
              id={recentsPanelId}
              className="me2-sidebar__recents-flyout me2-sidebar__flyout--embedded"
              role="region"
              aria-label="Recent chats"
            >
              {renderRecents()}
            </div>
          )}
          {renderedFlyout.kind === 'more' && (
            <SidebarMoreFlyout
              menuId={moreMenuId}
              panelRef={morePanelRef}
              placement="right"
              embedded
              items={toolItems}
              activeRoute={activeRoute}
              showActiveRoute={showActiveRoute}
              onSelectRoute={(route, triggerElement) =>
                handleNavClick(route, triggerElement)
              }
            />
          )}
          {renderedFlyout.kind === 'account' && (
            <SidebarAccountFlyout
              menuId={accountMenuId}
              panelRef={accountPanelRef}
              state={flyoutState}
              userName={config.userName}
              userHandle={config.userHandle}
              safetyLabel={safetyLabel}
              activeRoute={activeRoute}
              configTab={configTab}
              showActiveRoute={showActiveRoute}
              onSelectTab={(tab, triggerElement) =>
                handleOpenSettings(tab, triggerElement)
              }
            />
          )}
          {isQuickWidgetRoute(renderedFlyout.kind) && (
            <SidebarQuickWidget
              route={renderedFlyout.kind}
              state={flyoutState}
              cachedDaemons={cachedDaemons}
              onCacheDaemons={handleCacheDaemons}
              onOpenRoute={(route) => handleNavClick(route)}
            />
          )}
        </SidebarMorphFlyout>
      )}
    </aside>
    </>
  );
};
