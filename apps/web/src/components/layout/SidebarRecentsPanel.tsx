import React from 'react';
import {
  ChevronRight,
  Maximize2,
  Minimize2,
  Pin,
  Search,
  X,
} from 'lucide-react';
import type { ChatSession } from '../../types/chat';
import type { HistoryPanelMode, NavRoute } from '../../types/navigation';

interface SidebarRecentsPanelProps {
  sessions: ChatSession[];
  activeSessionId: string | null;
  activeRoute: NavRoute;
  historyMode: HistoryPanelMode;
  search: string;
  onSearchChange: (value: string) => void;
  onToggleHistoryView: (triggerElement?: HTMLElement | null) => void;
  onSelectSession: (
    sessionId: string,
    triggerElement?: HTMLElement | null
  ) => void;
  limit?: number;
}

export const SidebarRecentsPanel: React.FC<SidebarRecentsPanelProps> = ({
  sessions,
  activeSessionId,
  activeRoute,
  historyMode,
  search,
  onSearchChange,
  onToggleHistoryView,
  onSelectSession,
  limit,
}) => {
  const displayedSessions =
    limit !== undefined ? sessions.slice(0, limit) : sessions;

  return (
  <section className="me2-sidebar__recents" aria-label="Recent chats">
    <div className="me2-sidebar__recents-head">
      <span className="me2-sidebar__recents-title">Recents</span>
      <div className="me2-sidebar__recents-actions">
        <span className="me2-sidebar__count">{sessions.length}</span>
        <button
          type="button"
          onClick={(event) => onToggleHistoryView(event.currentTarget)}
          title={
            historyMode === 'expanded'
              ? 'Collapse chat history'
              : 'Expand chat history'
          }
          aria-label={
            historyMode === 'expanded'
              ? 'Collapse chat history'
              : 'Expand chat history'
          }
          aria-pressed={historyMode === 'expanded'}
          className="me2-sidebar__icon-button"
        >
          {historyMode === 'expanded' ? (
            <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>
    </div>

    <div className="me2-sidebar__search">
      <Search className="me2-sidebar__search-icon" aria-hidden="true" />
      <input
        type="search"
        value={search}
        onChange={(event) => onSearchChange(event.target.value)}
        placeholder="Search chats"
        aria-label="Search chat history"
        className="me2-sidebar__search-input"
      />
      {search && (
        <button
          type="button"
          onClick={() => onSearchChange('')}
          aria-label="Clear chat search"
          title="Clear search"
          className="me2-sidebar__search-clear"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>

    <div className="me2-sidebar__recents-list">
      {displayedSessions.length === 0 ? (
        <div className="me2-sidebar__empty">No matching chats.</div>
      ) : (
        displayedSessions.map((session) => {
          const isActive =
            activeSessionId === session.id &&
            activeRoute === 'home' &&
            historyMode !== 'expanded';
          return (
            <button
              key={session.id}
              type="button"
              onClick={(event) => onSelectSession(session.id, event.currentTarget)}
              data-active={isActive ? 'true' : 'false'}
              className="me2-sidebar__session"
            >
              <span className="me2-sidebar__session-title-row">
                <span className="me2-sidebar__session-title">
                  {session.title}
                </span>
                <span className="me2-sidebar__session-meta">
                  {session.status === 'needs_approval' && (
                    <span
                      className="me2-sidebar__session-dot"
                      title="Needs 1-click approval"
                      role="img"
                      aria-label="Needs approval"
                    />
                  )}
                  {session.pinned && (
                    <Pin
                      className="me2-sidebar__session-pin"
                      aria-hidden="true"
                    />
                  )}
                </span>
              </span>
              <span className="me2-sidebar__session-preview">
                {session.preview}
              </span>
            </button>
          );
        })
      )}
    </div>

    {sessions.length > 0 && (
      <button
        type="button"
        onClick={(event) => onToggleHistoryView(event.currentTarget)}
        className="me2-sidebar__view-all"
      >
        <span>
          {historyMode === 'expanded'
            ? 'Collapse history'
            : `View all ${sessions.length} chats`}
        </span>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    )}
  </section>
  );
};
