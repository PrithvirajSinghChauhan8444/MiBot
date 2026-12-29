import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Archive,
  ArrowUpRight,
  Pin,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Checkbox';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import { springOrInstant, SPRING_LAYOUT } from '../../lib/motion';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { SessionFilterTab } from '../../types/chat';
import { HistoryHeader } from './HistoryHeader';
import { HistorySearch } from './HistorySearch';

const FILTER_TABS: { id: SessionFilterTab; label: string }[] = [
 { id: 'all', label: 'All conversations' },
 { id: 'needs_approval', label: 'Needs approval' },
 { id: 'active', label: 'Active' },
 { id: 'archived', label: 'Archived' },
];

export const ExpandedHistoryView: React.FC = () => {
  const prefersReducedMotion = useReducedMotion();
  const {
    helpers,
    sessions,
    activeSessionId,
    selectSession,
    createNewChat,
    historyMode,
    setHistoryMode,
    historySearch,
    setHistorySearch,
    historyFilterTab,
    setHistoryFilterTab,
    helperFilter,
    setHelperFilter,
    checkedSessionIds,
    toggleSessionChecked,
    clearCheckedSessions,
    archiveSessions,
    deleteSessions,
    togglePinSession,
  } = useWorkspace();

  const filtered = sessions.filter((session) => {
    const matchesSearch =
      !historySearch.trim() ||
      session.title.toLowerCase().includes(historySearch.toLowerCase()) ||
      session.preview.toLowerCase().includes(historySearch.toLowerCase());

    const matchesTab =
      historyFilterTab === 'all'
        ? session.status !== 'archived'
        : historyFilterTab === 'active'
        ? session.status === 'active' || session.status === 'completed'
        : session.status === historyFilterTab;

    const matchesHelper =
      helperFilter === 'all' || session.helpers.includes(helperFilter);

    return matchesSearch && matchesTab && matchesHelper;
  });

  return (
    <section className="me2-history-page flex min-h-0 flex-1 flex-col bg-surface-subtle">
      <div className="border-b border-line bg-surface">
        <div className="mx-auto max-w-5xl">
          <HistoryHeader
            mode={historyMode}
            totalCount={filtered.length}
            onToggleExpand={() => setHistoryMode('compact')}
            onCollapse={() => setHistoryMode('collapsed')}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {FILTER_TABS.map((tab) => {
                const active = historyFilterTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setHistoryFilterTab(tab.id)}
                    className={`relative isolate rounded-full px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      active
                        ? 'text-white'
                        : 'bg-surface-muted text-ink-secondary hover:bg-surface-switch hover:text-ink'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="me2-history-filter-pill"
                        aria-hidden="true"
                        className="absolute inset-0 -z-10 rounded-full bg-[var(--route-accent)]"
                        transition={springOrInstant(prefersReducedMotion, SPRING_LAYOUT)}
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Filter by specialist helper"
                value={helperFilter}
                onChange={(e) => setHelperFilter(e.target.value as typeof helperFilter)}
                className="h-8 rounded-xl border border-line bg-surface-card px-2.5 text-xs font-medium text-ink focus:border-line-focus focus:outline-none"
              >
                <option value="all">All helpers</option>
                {helpers.filter((h) => h.id !== 'auto').map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>

              <Button variant="primary" size="sm" onClick={createNewChat}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                New chat
              </Button>
            </div>
          </div>

          <HistorySearch
            query={historySearch}
            onQueryChange={setHistorySearch}
            checkedCount={checkedSessionIds.length}
            onArchiveChecked={() => archiveSessions(checkedSessionIds)}
            onDeleteChecked={() => deleteSessions(checkedSessionIds)}
            onClearChecked={clearCheckedSessions}
          />
        </div>
      </div>

      <div className="me2-scroll flex-1 overflow-y-auto px-3 py-3 sm:px-4 lg:px-4 lg:py-4">
        <div className="mx-auto max-w-5xl">
 {filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line-strong bg-surface p-10 text-center">
              <h3 className="text-sm font-semibold text-ink">
                No matching conversations
              </h3>
              <p className="mt-1 text-xs text-ink-secondary">
                Try clearing your search filter or start a fresh chat with Me2.
              </p>
              <div className="mt-4">
                <Button variant="primary" size="sm" onClick={createNewChat}>
                  Create new chat
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
 {filtered.map((session) => {
                const isChecked = checkedSessionIds.includes(session.id);
                const isActive = activeSessionId === session.id;
                return (
                  <div
                    key={session.id}
                    className={`flex flex-col justify-between rounded-2xl border bg-surface p-4 transition-all ${
                      isActive
                        ? 'border-[var(--route-accent)] shadow-[0_6px_18px_rgba(18,21,28,0.06)]'
                        : 'border-line hover:border-line-strong'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <Checkbox
                            checked={isChecked}
                            onChange={() => toggleSessionChecked(session.id)}
                            label={`Select ${session.title}`}
                            checkClassName="h-3 w-3"
                            strokeWidth={2.5}
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border cursor-pointer ${
                              isChecked
                                ? 'border-[var(--route-accent)] bg-[var(--route-accent)] text-white'
                                : 'border-line-strong bg-surface hover:border-line-focus'
                            }`}
                          />

                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-semibold text-ink">
 {session.title}
                            </h3>
                            <span className="text-[14px] tabular-nums text-ink-muted">
                              Updated {session.updatedAtLabel} · {session.messages.length || session.messageCount || 0} messages
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
 {session.status === 'needs_approval' && (
                            <Badge tone="amber">
                              <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                              Needs OK
                            </Badge>
                          )}
 {session.status === 'archived' && (
                            <Badge tone="neutral">Archived</Badge>
                          )}
                        </div>
                      </div>

                      <p className="mt-2.5 line-clamp-2 text-[16px] leading-relaxed text-ink-secondary">
 {session.preview}
                      </p>

 {session.previewCard && (
                        <div className="mt-3 rounded-xl border border-line bg-surface-card px-3 py-2 text-xs">
                          <div className="font-semibold text-ink">
 {session.previewCard.title}
                          </div>
                          <div className="text-[14px] text-ink-secondary">
 {session.previewCard.subtitle}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-3">
                      <div className="flex flex-wrap items-center gap-1.5">
 {session.helpers.map((h) => (
                          <HelperAvatar key={h} helperId={h} size="xs" showLabel />
                        ))}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => togglePinSession(session.id)}
                          title={session.pinned ? 'Unpin' : 'Pin session'}
                          aria-label={session.pinned ? 'Unpin session' : 'Pin session'}
                          className={`me2-pressable inline-flex h-7 w-7 items-center justify-center rounded-lg cursor-pointer ${
                            session.pinned
                              ? 'bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)]'
                              : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
                          }`}
                        >
                          <Pin className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => archiveSessions([session.id])}
                          title="Archive session"
                          aria-label="Archive session"
                          className="me2-pressable inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSessions([session.id])}
                          title="Delete session"
                          aria-label="Delete session"
                          className="me2-pressable inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-rose-soft hover:text-rose-ink cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => selectSession(session.id)}
                        >
                          Open
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
