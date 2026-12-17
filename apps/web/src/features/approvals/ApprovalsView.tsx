import React, { useState } from 'react';
import { Bell, Calendar, CheckCheck, Mail, ShieldCheck } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { useWorkspace } from '../../state/WorkspaceContext';
import {
  getMessageApprovals,
  type ApprovalRequest,
} from '../../types/chat';
import { ApprovalQueueItem } from './ApprovalQueueItem';

interface PendingItem {
  sessionId: string;
  sessionTitle: string;
  approval: ApprovalRequest;
}

type FeedFilter = 'all' | 'unread' | 'inbox';

export const ApprovalsView: React.FC = () => {
  const {
    sessions,
    resolveApproval,
    selectSession,
    notifications,
    unreadNotificationCount,
    markAllNotificationsRead,
    markNotificationRead,
    submitPrompt,
  } = useWorkspace();

  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');

  const pendingItems: PendingItem[] = [];
  for (const session of sessions) {
    for (const msg of session.messages) {
      for (const approval of getMessageApprovals(msg)) {
        if (approval.status === 'pending') {
          pendingItems.push({
            sessionId: session.id,
            sessionTitle: session.title,
            approval,
          });
        }
      }
    }
  }

  const visibleNotifications = notifications.filter((notif) => {
    if (feedFilter === 'unread') return notif.unread;
    if (feedFilter === 'inbox') return notif.kind === 'inbox';
    return true;
  });

  return (
    <section className="flex h-full min-h-0 flex-1 flex-col overflow-hidden px-4 py-4 sm:px-6 lg:px-7 lg:py-5">
      <div className="mx-auto flex h-full min-h-0 w-full max-w-[1200px] flex-col gap-3.5">
        {/* Header */}
        <header className="me2-animate-stagger flex shrink-0 flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#14171F] sm:text-2xl">
              Notifications &amp; Approvals
            </h1>
            <p className="mt-0.5 text-xs text-[#767C8E]">
              Review paused actions before Me2 makes changes, plus proactive inbox alerts.
            </p>
          </div>
          {unreadNotificationCount > 0 && (
            <Button variant="secondary" size="sm" onClick={markAllNotificationsRead}>
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Mark all read
            </Button>
          )}
        </header>

        {/* Split-Pane Layout (Zero Page Scroll) */}
        <div
          className="me2-animate-stagger grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12"
          style={{ animationDelay: '45ms' }}
        >
          {/* Left: 1-Click Approvals */}
          <Card
            padding="md"
            className="flex min-h-0 flex-col overflow-hidden bg-white lg:col-span-5"
          >
            <div className="flex shrink-0 items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#14171F]">
                Waiting for your 1-click OK
              </h2>
              <Badge tone={pendingItems.length > 0 ? 'amber' : 'emerald'}>
                {pendingItems.length} pending
              </Badge>
            </div>

            <div className="me2-scroll mt-3 min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-0.5">
              {pendingItems.length === 0 ? (
                <div className="flex items-start gap-3 rounded-2xl border border-dashed border-[#E6E6F0] bg-[#F7F7FB] p-4">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E6F6EE] text-[#116B45]">
                    <ShieldCheck className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-[#14171F]">
                      No actions waiting right now
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#767C8E]">
                      Whenever Me2 stages an email, file move, or form submission, it appears here for one-click sign-off.
                    </p>
                  </div>
                </div>
              ) : (
                pendingItems.map((item) => (
                  <ApprovalQueueItem
                    key={item.approval.id}
                    sessionTitle={item.sessionTitle}
                    approval={item.approval}
                    onApprove={(secret) =>
                      resolveApproval(item.sessionId, item.approval.id, 'approved', secret)
                    }
                    onDecline={() =>
                      resolveApproval(item.sessionId, item.approval.id, 'declined')
                    }
                    onOpenSession={() => selectSession(item.sessionId)}
                  />
                ))
              )}
            </div>
          </Card>

          {/* Right: Proactive Activity Feed */}
          <Card
            padding="md"
            className="flex min-h-0 flex-col overflow-hidden bg-white lg:col-span-7"
          >
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[#14171F]">
                  Proactive activity feed
                </h2>
                <Badge tone="neutral">{visibleNotifications.length}</Badge>
              </div>

              <div className="inline-flex rounded-full border border-[#E6E6F0] bg-[#F7F7FB] p-0.5">
                {(['all', 'unread', 'inbox'] as FeedFilter[]).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFeedFilter(tab)}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize transition-all cursor-pointer ${
                      feedFilter === tab
                        ? 'bg-white text-[#14171F] shadow-[0_1px_2px_rgba(20,23,31,0.06)]'
                        : 'text-[#767C8E] hover:text-[#14171F]'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            <div className="me2-scroll mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
              {visibleNotifications.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#E6E6F0] bg-[#F7F7FB] px-4 py-6 text-center text-xs text-[#767C8E]">
                  No notifications in this view.
                </div>
              ) : (
                visibleNotifications.map((notif) => (
                  <div
                    key={notif.id}
                    className={`me2-interactive-row flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-3 py-2.5 ${
                      notif.unread
                        ? 'border-[#DDD9FB] bg-[#F8F7FE]/60'
                        : 'border-[#F0F0F7] bg-[#FAFAFD]'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                          notif.kind === 'inbox'
                            ? 'bg-[#E8F3FF] text-[#1D5BA3]'
                            : notif.kind === 'calendar'
                            ? 'bg-[#E6F6EE] text-[#116B45]'
                            : 'bg-[#FEF3DC] text-[#9A5D07]'
                        }`}
                      >
                        {notif.kind === 'inbox' ? (
                          <Mail className="h-4 w-4" />
                        ) : notif.kind === 'calendar' ? (
                          <Calendar className="h-4 w-4" />
                        ) : (
                          <Bell className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold text-[#14171F]">
                            {notif.title}
                          </span>
                          {notif.unread && (
                            <span
                              className="h-2 w-2 shrink-0 rounded-full bg-[#5B4AE6]"
                              aria-label="Unread"
                            />
                          )}
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-[#767C8E]">
                          {notif.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-[11px] tabular-nums text-[#767C8E]">
                        {notif.timeAgo}
                      </span>
                      {notif.sessionId ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            markNotificationRead(notif.id);
                            selectSession(notif.sessionId!);
                          }}
                        >
                          Open
                        </Button>
                      ) : (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            markNotificationRead(notif.id);
                            submitPrompt(
                              `Follow up on "${notif.title}": ${notif.description}`,
                              'productivity'
                            );
                          }}
                        >
                          Handle
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>
    </section>
  );
};
