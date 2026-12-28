import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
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
import type { DaemonInfo } from '../../types/daemons';
import type { ConfigTab, NavRoute } from '../../types/navigation';
import { SidebarAccountFlyout } from './SidebarAccountFlyout';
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
  const [desktopIndicatorY, setDesktopIndicatorY] = useState<number | null>(null);
  const [hoverIndicator, setHoverIndicator] = useState<{
    y: number;
    round: boolean;
    visible: boolean;
  } | null>(null);
  const [notchHeight, setNotchHeight] = useState<number>(500);
  const [cachedDaemons, setCachedDaemons] = useState<DaemonInfo[] | null>(null);
  const handleCacheDaemons = useCallback((list: DaemonInfo[]) => {
    setCachedDaemons(list);
  }, []);
  const asideRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const activeDesktopBtnRef = useRef<HTMLButtonElement | null>(null);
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
      const activeBtn = activeDesktopBtnRef.current;
      if (!activeBtn || !showActiveRoute || !contentEl) {
        setDesktopIndicatorY(null);
        return;
      }
      const contentRect = contentEl.getBoundingClientRect();
      const btnRect = activeBtn.getBoundingClientRect();
      const centerOffset = btnRect.top - contentRect.top + (btnRect.height - 40) / 2;
      setDesktopIndicatorY(Math.round(centerOffset));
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
  }, [isDrawer, activeRoute, historyMode, showActiveRoute]);

  const updateHoverIndicator = (
    btn: HTMLButtonElement | null,
    round = false
  ) => {
    if (isDrawer || !btn) return;
    const aside = asideRef.current;
    if (!aside) return;
    const asideRect = aside.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    const centerOffset = Math.round(
      btnRect.top - asideRect.top + (btnRect.height - 40) / 2
    );
    setHoverIndicator({ y: centerOffset, round, visible: true });
  };

  const hideHoverIndicator = () => {
    setHoverIndicator((prev) => (prev ? { ...prev, visible: false } : null));
  };

  const clearFlyoutTimers = () => {
    if (flyoutOpenTimerRef.current !== null) {
      window.clearTimeout(flyoutOpenTimerRef.current);
      flyoutOpenTimerRef.current = null;
    }
    if (flyoutCloseTimerRef.current !== null) {
      window.clearTimeout(flyoutCloseTimerRef.current);
      flyoutCloseTimerRef.current = null;
    }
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

  const openFlyout = (kind: FlyoutKind, source: 'hover' | 'click') => {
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
    beginFlyoutRetract();
  }, [activeRoute, historyMode]);

  useEffect(() => {
    if (!flyout) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      const insideQuick = Object.values(quickAnchorsRef.current).some((el) =>
        el?.contains(target)
      );
      const insideAny =
        insideQuick ||
        recentsAnchorRef.current?.contains(target) ||
        moreWrapRef.current?.contains(target) ||
        accountAnchorRef.current?.contains(target) ||
        morphShellRef.current?.contains(target);
      if (!insideAny) {
        beginFlyoutRetract();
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

  const handleFlyoutPointerEnter =
    (kind: FlyoutKind) => (event: React.PointerEvent<HTMLDivElement>) => {
      if (isDrawer || event.pointerType === 'touch') return;
      if (flyoutCloseTimerRef.current !== null) {
        window.clearTimeout(flyoutCloseTimerRef.current);
        flyoutCloseTimerRef.current = null;
      }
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
      }, 65);
    };

  const handleFlyoutPointerLeave = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isDrawer || event.pointerType === 'touch') return;
    if (flyoutOpenTimerRef.current !== null) {
      window.clearTimeout(flyoutOpenTimerRef.current);
      flyoutOpenTimerRef.current = null;
    }
    if (flyoutCloseTimerRef.current !== null) {
      window.clearTimeout(flyoutCloseTimerRef.current);
    }
    flyoutCloseTimerRef.current = window.setTimeout(() => {
      flyoutCloseTimerRef.current = null;
      const activeElement = document.activeElement;
      const typingInPanel =
        activeElement instanceof HTMLInputElement &&
        (recentsAnchorRef.current?.contains(activeElement) ||
          morphShellRef.current?.contains(activeElement));
      if (typingInPanel) return;
      beginFlyoutRetract();
      if (!asideHoveredRef.current) {
        hideHoverIndicator();
      }
    }, 220);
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

  const handleNewChat = () => {
    closeFlyout();
    createNewChat();
    onCloseMobile?.();
  };

  const handleNavClick = (route: NavRoute) => {
    closeFlyout();
    if (historyMode === 'expanded') {
      setHistoryMode('compact');
    }
    setActiveRoute(route);
    onCloseMobile?.();
  };

  const handleSelectHistorySession = (sessionId: string) => {
    closeFlyout();
    selectSession(sessionId);
    onCloseMobile?.();
  };

  const handleOpenSettings = (tab?: ConfigTab) => {
    closeFlyout();
    if (historyMode === 'expanded') {
      setHistoryMode('compact');
    }
    if (tab) {
      setConfigTab(tab);
    }
    setActiveRoute('config');
    onCloseMobile?.();
  };

  const handleToggleHistoryView = () => {
    closeFlyout();
    setHistoryMode(historyMode === 'expanded' ? 'compact' : 'expanded');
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
        ref={(el) => {
          if (!isDrawer && active) {
            activeDesktopBtnRef.current = el;
          }
          if (hasQuickWidget) {
            quickButtonsRef.current[item.id as QuickWidgetRoute] = el;
          }
        }}
        type="button"
        onClick={() => handleNavClick(item.id)}
        onPointerEnter={(e) => updateHoverIndicator(e.currentTarget)}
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
        onPointerEnter={handleFlyoutPointerEnter(widgetRoute)}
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
        ref={(el) => {
          moreButtonRef.current = el;
          if (!isDrawer && activeToolItem) {
            activeDesktopBtnRef.current = el;
          }
        }}
        type="button"
        onClick={() => toggleFlyout('more')}
        onPointerEnter={(e) => updateHoverIndicator(e.currentTarget)}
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
          onSelectRoute={handleNavClick}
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

  const indicatorStyle: React.CSSProperties =
    desktopIndicatorY !== null
      ? {
          transform: `translate3d(-50%, ${desktopIndicatorY}px, 0)`,
          opacity: 1,
        }
      : { opacity: 0 };

  const hoverStyle: React.CSSProperties = hoverIndicator
    ? {
        transform: `translate3d(-50%, ${hoverIndicator.y}px, 0) scale(${
          hoverIndicator.visible ? (hoverIndicator.round ? 0.96 : 1) : 0.88
        })`,
        opacity: hoverIndicator.visible ? 1 : 0,
      }
    : {
        transform: 'translate3d(-50%, 0, 0) scale(0.88)',
        opacity: 0,
      };

  return (
    <>
      {!isDrawer && (
        <button
          type="button"
          onClick={() => handleNavClick('home')}
          className="me2-brand-corner me2-sidebar__tip"
          aria-label="Me2 — go to Home"
        >
          <span className="me2-sidebar__brand-orb">
            <Me2Emblem variant="mark" className="h-full w-full" />
          </span>
          <span className="me2-brand-corner__tooltip" aria-hidden="true">
            Me2 · Home
          </span>
        </button>
      )}

      <aside
        ref={asideRef}
        className="me2-sidebar"
        data-expanded={isDrawer ? 'true' : 'false'}
        data-variant={variant}
        data-flyout={flyout ?? 'none'}
        data-more-open={moreOpen ? 'true' : 'false'}
        onPointerEnter={() => {
          asideHoveredRef.current = true;
        }}
        onPointerLeave={() => {
          asideHoveredRef.current = false;
          if (!flyout) hideHoverIndicator();
        }}
        aria-label="Primary sidebar"
      >
        {isDrawer ? (
          <div className="me2-sidebar__surface" aria-hidden="true" />
        ) : (
          <SidebarNotchSurface height={notchHeight} />
        )}

        <div ref={contentRef} className="me2-sidebar__content">
          {!isDrawer && (
            <>
              <span
                className="me2-sidebar__hover-square"
                data-round={hoverIndicator?.round ? 'true' : 'false'}
                style={hoverStyle}
                aria-hidden="true"
              />
              <span
                className="me2-sidebar__active-square"
                style={indicatorStyle}
                aria-hidden="true"
              />
            </>
          )}
          {isDrawer && (
            <header className="me2-sidebar__header">
              <button
                type="button"
                onClick={() => handleNavClick('home')}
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
                  onClick={handleNewChat}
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
              aria-label="Main navigation"
              className="me2-sidebar__nav me2-sidebar__rail-nav"
            >
              {renderNavButton(workspaceItems[0])}

              <button
                type="button"
                onClick={handleNewChat}
                onPointerEnter={(e) => updateHoverIndicator(e.currentTarget)}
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
                onPointerEnter={handleFlyoutPointerEnter('recents')}
                onPointerLeave={handleFlyoutPointerLeave}
              >
                <button
                  ref={recentsButtonRef}
                  type="button"
                  onClick={() => toggleFlyout('recents')}
                  onPointerEnter={(e) => updateHoverIndicator(e.currentTarget)}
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
          <div
            ref={accountAnchorRef}
            className="me2-sidebar__flyout-anchor me2-sidebar__account-anchor"
            data-open={accountOpen ? 'true' : 'false'}
            onPointerEnter={handleFlyoutPointerEnter('account')}
            onPointerLeave={handleFlyoutPointerLeave}
          >
            <button
              ref={(el) => {
                accountButtonRef.current = el;
                if (!isDrawer && isConfigActive) {
                  activeDesktopBtnRef.current = el;
                }
              }}
              type="button"
              onClick={() => handleOpenSettings()}
              onPointerEnter={(e) => updateHoverIndicator(e.currentTarget, true)}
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
              onSelectRoute={handleNavClick}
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
              onSelectTab={(tab) => handleOpenSettings(tab)}
              onClose={closeFlyout}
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
