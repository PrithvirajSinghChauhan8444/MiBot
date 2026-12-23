import React, { useState } from 'react';
import {
  Activity,
  Bell,
  Brain,
  CalendarDays,
  ChevronRight,
  ChevronsUpDown,
  Cpu,
  FolderArchive,
  Home,
  LayoutGrid,
  Maximize2,
  Pin,
  Plug,
  Plus,
  Search,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { Me2Emblem } from '../ui/Me2Emblem';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { NavRoute } from '../../types/navigation';

interface SidebarNavProps {
  onCloseMobile?: () => void;
  variant?: 'desktop' | 'drawer';
}

const RECENT_CHAT_LIMIT = 7;

const SIDEBAR_SURFACE = {
  desktop: 'w-full bg-transparent px-3.5 py-4 pr-[52px]',
  drawer:
 'me2-sidebar-drawer m-3 h-[calc(100%-1.5rem)] w-[282px] max-w-[calc(100vw-1.5rem)] shrink-0 rounded-[24px] border border-[#383838] px-3.5 py-4 shadow-[0_24px_60px_-18px_rgba(20,23,31,0.28)]',
} as const;

interface NavItemConfig {
  id: NavRoute;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  badge?: number;
}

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
    setConfigTab,
  } = useWorkspace();

  const [moreOpen, setMoreOpen] = useState(false);

  const badgeCount = pendingApprovalCount + unreadNotificationCount;

  const safetyLabel =
    config.safetyMode === 'supervised'
      ? 'Supervised'
      : config.safetyMode === 'read_only'
      ? 'Read-Only'
      : 'Auto-Safe';

  const initials =
    config.userName
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'ME';

  const handleNavClick = (route: NavRoute) => {
    setMoreOpen(false);
    if (historyMode === 'expanded') {
      setHistoryMode('compact');
    }
    if (route === 'home') {
      createNewChat();
    } else {
      setActiveRoute(route);
    }
    onCloseMobile?.();
  };

  const handleSelectHistorySession = (sessionId: string) => {
    selectSession(sessionId);
    onCloseMobile?.();
  };

  const handleOpenProfile = () => {
    if (historyMode === 'expanded') {
      setHistoryMode('compact');
    }
    setConfigTab('safety');
    setActiveRoute('config');
    onCloseMobile?.();
  };

  const workspaceItems: NavItemConfig[] = [
 { id: 'home', label: 'Home', icon: Home },
 { id: 'schedule', label: 'Schedule', icon: CalendarDays },
 { id: 'artifacts', label: 'Artifacts & Files', icon: FolderArchive },
 {
      id: 'approvals',
      label: 'Notifications',
      icon: Bell,
      badge: badgeCount > 0 ? badgeCount : undefined,
    },
    { id: 'daemons', label: 'Daemons', icon: Cpu },
  ];

  const systemItems: NavItemConfig[] = [
 { id: 'memory', label: 'Memory Vault', icon: Brain },
 { id: 'helpers', label: 'All Helpers', icon: Sparkles },
 { id: 'integrations', label: 'Connections', icon: Plug },
 { id: 'evals', label: 'Evals', icon: Activity },
 { id: 'config', label: 'Settings', icon: Settings },
  ];


  const visibleSessions = sessions.filter((s) => {
    if (s.status === 'archived') return false;
    if (!historySearch.trim()) return true;
    const q = historySearch.toLowerCase();
    return (
      s.title.toLowerCase().includes(q) || s.preview.toLowerCase().includes(q)
    );
  });

  const renderStaticHeader = (label: string, trailing?: React.ReactNode) => (
    <div className="flex items-center justify-between px-3 pt-2 pb-1.5">
      <span className="text-[15px] font-medium tracking-[0.01em] text-[#A2A2A2]">
 {label}
      </span>
 {trailing}
    </div>
  );

  const renderNavButton = (item: NavItemConfig) => {
    const Icon = item.icon;
    const active = activeRoute === item.id && historyMode !== 'expanded';
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleNavClick(item.id)}
        aria-current={active ? 'page' : undefined}
        className={`flex w-full items-center gap-2.5 rounded-[13px] px-2.5 py-2 text-[17px] transition-all duration-150 active:scale-[0.98] cursor-pointer ${
          active
            ? 'border border-[#383838] bg-[#1D1D1D] font-semibold text-[#F5F5F5] shadow-[0_6px_20px_rgba(var(--route-accent-rgb),0.18)] '
            : 'border border-transparent font-medium text-[#C4C4C4] hover:translate-x-[2px] hover:border-[#383838] hover:bg-[#1D1D1D] hover:text-[#F5F5F5] '
        }`}
      >
        <Icon
          className={`h-[17px] w-[17px] shrink-0 transition-colors ${
            active ? 'text-[var(--route-accent)]' : 'text-[#B0B0B0]'
          }`}
          strokeWidth={active ? 2.1 : 1.8}
          aria-hidden="true"
        />
        <span className="flex-1 truncate text-left">{item.label}</span>

 {item.badge !== undefined && (
          <span className="ml-1 inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-[var(--route-accent)] px-1.5 text-[13px] font-semibold tabular-nums text-white shadow-[0_2px_6px_rgba(var(--route-accent-rgb),0.32)]">
 {item.badge}
          </span>
        )}
      </button>
    );
  };

  return (
    <aside
      className={`relative flex flex-col overflow-hidden ${
        variant === 'desktop' ? 'h-full' : 'h-[calc(100%-1.5rem)]'
      } ${SIDEBAR_SURFACE[variant]}`}
    >
 {/* Brand Header */}
      <div className="relative flex items-center justify-between px-2.5 pt-1 pb-4">
        <button
          type="button"
          onClick={() => handleNavClick('home')}
          className="flex items-center gap-2.5 text-left cursor-pointer"
        >
          <Me2Emblem variant="mark" className="h-8 w-8" />
          <span className="text-[21px] font-bold tracking-[-0.02em] text-[#F5F5F5]">
            Me2
          </span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              if (historyMode === 'expanded') {
                setHistoryMode('compact');
              }
              createNewChat();
              onCloseMobile?.();
            }}
            title="New chat"
            aria-label="New chat"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--route-accent)] text-white shadow-[0_4px_14px_rgba(var(--route-accent-rgb),0.38)] transition-all hover:bg-[var(--route-accent-ink)] active:scale-95 cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>

 {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#C4C4C4] transition-colors hover:bg-[#1D1D1D] lg:hidden cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

 {/* Primary navigation (fixed) */}
      <div className="shrink-0 pb-4">
        <nav aria-label="Main navigation" className="space-y-1">
 {workspaceItems.map(renderNavButton)}
        </nav>
      </div>

 {/* Recents — only this list scrolls */}
      <div className="flex min-h-0 flex-1 flex-col border-t border-[#2E2E2E] pt-3">
 {renderStaticHeader(
 'Recents',
          <div className="flex items-center gap-1">
            <span className="rounded-full bg-[#1D1D1D] px-2 py-0.5 text-[13px] font-semibold tabular-nums text-[#A8B2C1]">
 {visibleSessions.length}
            </span>
            <button
              type="button"
              onClick={() => {
                setHistoryMode(
                  historyMode === 'expanded' ? 'compact' : 'expanded'
                );
                onCloseMobile?.();
              }}
              title="Expand chat history"
              aria-label="Expand chat history"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#B0B0B0] transition-colors hover:bg-[#1D1D1D] hover:text-[#F5F5F5] cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="relative mb-3 px-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[#A2A2A2]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={historySearch}
            onChange={(e) => setHistorySearch(e.target.value)}
            placeholder="Search chats"
            aria-label="Search chat history"
            className="h-9 w-full rounded-[11px] border border-[#383838] bg-[#1D1D1D] pr-2.5 pl-8 text-[15px] text-[#F5F5F5] placeholder:text-[#B0B0B0] transition-colors focus:bg-[#222222] focus:outline-none focus:ring-1 focus:ring-[var(--route-accent-ring)]"
          />
        </div>

        <div className="me2-scroll min-h-0 flex-1 space-y-1 overflow-y-auto pr-1 pb-2">
 {visibleSessions.length === 0 ? (
            <div className="rounded-2xl px-3 py-5 text-center text-[15px] text-[#A2A2A2]">
              No matching chats.
            </div>
          ) : (
            visibleSessions.slice(0, RECENT_CHAT_LIMIT).map((session) => {
              const isActive =
                activeSessionId === session.id &&
                activeRoute === 'home' &&
                historyMode !== 'expanded';
              return (
                <button
                  key={session.id}
                  type="button"
                  onClick={() => handleSelectHistorySession(session.id)}
                  className={`group flex w-full flex-col rounded-[12px] px-3 py-2.5 text-left transition-all duration-150 cursor-pointer ${
                    isActive
                      ? 'border border-[#383838] bg-[#1D1D1D] shadow-[0_4px_16px_rgba(var(--route-accent-rgb),0.14)] '
                      : 'border border-transparent hover:border-[#383838] hover:bg-[#1D1D1D] '
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1.5">
                    <span className="truncate text-[16px] font-semibold text-[#F5F5F5]">
 {session.title}
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
 {session.status === 'needs_approval' && (
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-[#403315]"
                          title="Needs 1-click approval"
                        />
                      )}
 {session.pinned && (
                        <Pin
                          className="h-3 w-3 text-[#A2A2A2]"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  </div>
                  <p className="mt-0.5 w-full truncate text-[14px] text-[#A2A2A2]">
 {session.preview}
                  </p>
                </button>
              );
            })
          )}

 {visibleSessions.length > RECENT_CHAT_LIMIT && (
            <button
              type="button"
              onClick={() => {
                setHistoryMode(
                  historyMode === 'expanded' ? 'compact' : 'expanded'
                );
                onCloseMobile?.();
              }}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[14px] font-medium text-[#A2A2A2] transition-colors hover:bg-[#1D1D1D] hover:text-[#F5F5F5] cursor-pointer"
            >
              <span>View all {visibleSessions.length} chats</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

 {/* Secondary destinations tucked into a compact menu */}
      <div className="relative mt-1 border-t border-[#2E2E2E] pt-2">
        {moreOpen && (
          <nav
            aria-label="More destinations"
            className="absolute bottom-full left-0 z-30 mb-2 w-full rounded-2xl border border-[#3A3A3A] bg-[#1C1C1C] p-1.5 shadow-[0_18px_44px_-14px_rgba(0,0,0,0.95)]"
          >
            {systemItems.map((item) => {
              const Icon = item.icon;
              const active = activeRoute === item.id && historyMode !== 'expanded';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[16px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#222222] font-semibold text-[#F5F5F5]'
                      : 'font-medium text-[#C4C4C4] hover:bg-[#212121] hover:text-[#F5F5F5]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-[var(--route-accent)]' : 'text-[#A2A2A2]'
                    }`}
                    strokeWidth={active ? 2 : 1.8}
                    aria-hidden="true"
                  />
                  <span className="flex-1 truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        )}

        <button
          type="button"
          onClick={() => setMoreOpen((prev) => !prev)}
          aria-expanded={moreOpen}
          aria-haspopup="true"
          className="flex w-full items-center gap-2.5 rounded-[13px] border border-transparent px-2.5 py-2 text-left text-[17px] font-medium text-[#C4C4C4] transition-colors hover:border-[#383838] hover:bg-[#1D1D1D] hover:text-[#F5F5F5] cursor-pointer"
        >
          <LayoutGrid
            className="h-[17px] w-[17px] shrink-0 text-[#B0B0B0]"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span className="flex-1 truncate">More</span>
          {systemItems.some((item) => item.id === activeRoute) && (
            <span
              className="h-1.5 w-1.5 rounded-full bg-[var(--route-accent)]"
              aria-hidden="true"
            />
          )}
        </button>
      </div>

 {/* Account / profile — pinned to the bottom */}
      <div className="relative mt-1 border-t border-[var(--route-accent)]/[0.07] pt-2.5">
        <button
          type="button"
          onClick={handleOpenProfile}
          title={`${config.userName} · ${safetyLabel}`}
          className="group flex w-full items-center gap-2.5 rounded-[16px] border border-[#383838] bg-[#1D1D1D] p-2 pr-2.5 text-left shadow-[0_8px_22px_-8px_rgba(20,23,31,0.16)]  transition-all hover:bg-[#1D1D1D] cursor-pointer"
        >
          <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--route-accent-soft)] text-[15px] font-bold text-[var(--route-accent-ink)]">
 {initials}
            <span
              className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full border-2 border-[#383838] bg-[#5FD3A4]"
              aria-hidden="true"
            />
          </span>

          <span className="min-w-0 flex-1">
            <span className="block truncate text-[16px] font-semibold leading-tight text-[#F5F5F5]">
 {config.userName}
            </span>
            <span className="mt-0.5 block truncate text-[14px] leading-tight text-[#A2A2A2]">
 {safetyLabel} · {config.userHandle}
            </span>
          </span>

          <ChevronsUpDown
            className="h-4 w-4 shrink-0 text-[#A2A2A2] transition-colors group-hover:text-[#F5F5F5]"
            aria-hidden="true"
          />
        </button>
      </div>
    </aside>
  );
};
