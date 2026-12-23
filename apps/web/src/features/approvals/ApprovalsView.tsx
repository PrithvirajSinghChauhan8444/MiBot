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
    <section className="flex h-full min-h-0 flex-1 flex-col overflow-hidden px-3 py-3 sm:px-4 lg:px-4 lg:py-4">
      <div className="flex h-full min-h-0 w-full flex-col gap-3">
 {/* Header */}
        <header className="me2-animate-stagger flex shrink-0 flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#F5F5F5] sm:text-2xl">
              Notifications &amp; Approvals
            </h1>
            <p className="mt-0.5 text-xs text-[#A2A2A2]">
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
            className="flex min-h-0 flex-col overflow-hidden bg-[#181818] lg:col-span-5"
          >
            <div className="flex shrink-0 items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#F5F5F5]">
                Waiting for your 1-click OK
              </h2>
              <Badge tone={pendingItems.length > 0 ? 'amber' : 'emerald'}>
 {pendingItems.length} pending
              </Badge>
            </div>

            <div className="me2-scroll mt-3 min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-0.5">
 {pendingItems.length === 0 ? (
                <div className="flex items-start gap-3 rounded-2xl border border-dashed border-[#333333] bg-[#121212] p-4">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#10231C] text-[#5FD3A4]">
                    <ShieldCheck className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-[#F5F5F5]">
                      No actions waiting right now
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#A2A2A2]">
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
            className="flex min-h-0 flex-col overflow-hidden bg-[#181818] lg:col-span-7"
          >
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[#F5F5F5]">
                  Proactive activity feed
                </h2>
                <Badge tone="neutral">{visibleNotifications.length}</Badge>
              </div>

              <div className="inline-flex rounded-full border border-[#333333] bg-[#121212] p-0.5">
 {(['all', 'unread', 'inbox'] as FeedFilter[]).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFeedFilter(tab)}
                    className={`rounded-full px-2.5 py-0.5 text-[14px] font-semibold capitalize transition-all cursor-pointer ${
                      feedFilter === tab
                        ? 'bg-[var(--route-accent)] text-white shadow-[0_1px_2px_rgba(20,23,31,0.06)]'
                        : 'text-[#A2A2A2] hover:text-[#F5F5F5]'
                    }`}
                  >
 {tab}
                  </button>
                ))}
              </div>
            </div>

            <div className="me2-scroll mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
 {visibleNotifications.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#333333] bg-[#121212] px-4 py-6 text-center text-xs text-[#A2A2A2]">
                  No notifications in this view.
                </div>
              ) : (
                visibleNotifications.map((notif) => (
                  <div
                    key={notif.id}
                    className={`me2-interactive-row flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-3 py-2.5 ${
                      notif.unread
                        ? 'border-[var(--route-accent-border)] bg-[var(--route-accent-wash)]/60'
                        : 'border-[#222222] bg-[#161616]'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                          notif.kind === 'inbox'
                            ? 'bg-[#122234] text-[#7DB8F0]'
                            : notif.kind === 'calendar'
                            ? 'bg-[#10231C] text-[#5FD3A4]'
                            : 'bg-[#2A2011] text-[#F0B860]'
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
                          <span className="truncate text-xs font-semibold text-[#F5F5F5]">
 {notif.title}
                          </span>
 {notif.unread && (
                            <span
                              className="h-2 w-2 shrink-0 rounded-full bg-[var(--route-accent)]"
                              aria-label="Unread"
                            />
                          )}
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[14px] text-[#A2A2A2]">
 {notif.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-[14px] tabular-nums text-[#A2A2A2]">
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
