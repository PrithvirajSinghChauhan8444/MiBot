import React, { useMemo, useState } from 'react';
import { Bell, CheckCheck, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useWorkspace } from '../../state/WorkspaceContext';
import { getMessageApprovals } from '../../types/chat';
import { DigestNotificationsLayout } from './DigestNotificationsLayout';
import type {
  FeedFilter,
  PendingApprovalItem,
} from './notificationsViewTypes';
import './notificationsTheme.css';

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

  const pendingItems = useMemo(() => {
    const items: PendingApprovalItem[] = [];
    for (const session of sessions) {
      for (const msg of session.messages) {
        for (const approval of getMessageApprovals(msg)) {
          if (approval.status === 'pending') {
            items.push({
              sessionId: session.id,
              sessionTitle: session.title,
              approval,
            });
          }
        }
      }
    }
    return items;
  }, [sessions]);

  const filterCounts = useMemo<Record<FeedFilter, number>>(
    () => ({
      all: notifications.length,
      unread: unreadNotificationCount,
      inbox: notifications.filter((notif) => notif.kind === 'inbox').length,
    }),
    [notifications, unreadNotificationCount]
  );

  const visibleNotifications = useMemo(
    () =>
      notifications.filter((notif) => {
        if (feedFilter === 'unread') return notif.unread;
        if (feedFilter === 'inbox') return notif.kind === 'inbox';
        return true;
      }),
    [feedFilter, notifications]
  );

  const layoutProps = {
    pendingItems,
    visibleNotifications,
    feedFilter,
    filterCounts,
    onFeedFilterChange: setFeedFilter,
    onApprove: (
      item: PendingApprovalItem,
      secret?: string
    ) =>
      resolveApproval(
        item.sessionId,
        item.approval.id,
        'approved',
        secret
      ),
    onDecline: (item: PendingApprovalItem) =>
      resolveApproval(item.sessionId, item.approval.id, 'declined'),
    onOpenApprovalSession: (item: PendingApprovalItem) =>
      selectSession(item.sessionId),
    onOpenNotification: (notif: (typeof notifications)[number]) => {
      markNotificationRead(notif.id);
      if (notif.sessionId) selectSession(notif.sessionId);
    },
    onHandleNotification: (notif: (typeof notifications)[number]) => {
      markNotificationRead(notif.id);
      submitPrompt(
        `Follow up on "${notif.title}": ${notif.description}`,
        'productivity'
      );
    },
  };

  return (
    <section className="me2-notifications-page me2-scroll flex h-full min-h-0 flex-1 flex-col overflow-y-auto px-3 py-3 sm:px-4 lg:overflow-hidden lg:px-5 lg:py-4">
      <div className="mx-auto flex min-h-full w-full max-w-[1400px] flex-col gap-4 lg:h-full lg:min-h-0">
        <header className="me2-animate-stagger flex shrink-0 flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="me2-notif-mark" aria-hidden="true">
              <Bell className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="font-display text-[30px] font-semibold leading-none tracking-[-0.03em] text-[var(--notif-ink)] sm:text-[32px]">
                Notifications
              </h1>
              <p className="mt-1.5 max-w-[68ch] text-[13px] leading-relaxed text-[var(--notif-ink-secondary)]">
                Review paused actions before Me2 makes changes, plus proactive
                inbox and calendar alerts from your helpers.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pendingItems.length > 0 ? (
              <span className="me2-notif-chip me2-notif-chip--review">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                {pendingItems.length} awaiting approval
              </span>
            ) : (
              <span className="me2-notif-chip me2-notif-chip--safe">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                No approvals waiting
              </span>
            )}

            <span className="me2-notif-chip me2-notif-chip--unread">
              {unreadNotificationCount > 0 && (
                <span className="me2-notif-chip__dot" aria-hidden="true" />
              )}
              {unreadNotificationCount} unread
            </span>

            {unreadNotificationCount > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={markAllNotificationsRead}
                className="me2-notif-btn me2-notif-btn-secondary"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Mark all read
              </Button>
            )}
          </div>
        </header>

        <div className="me2-notif-layout flex min-h-0 flex-1 flex-col">
          <DigestNotificationsLayout {...layoutProps} />
        </div>
      </div>
    </section>
  );
};
