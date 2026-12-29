import React from 'react';
import { Bell, Inbox, ShieldAlert, ShieldCheck } from 'lucide-react';
import { ApprovalQueueItem } from './ApprovalQueueItem';
import { NotificationFeedItem } from './NotificationFeedItem';
import { NotificationFilterTabs } from './NotificationFilterTabs';
import type { NotificationsLayoutProps } from './notificationsViewTypes';

export const DigestNotificationsLayout: React.FC<NotificationsLayoutProps> = ({
  pendingItems,
  visibleNotifications,
  feedFilter,
  filterCounts,
  onFeedFilterChange,
  onApprove,
  onDecline,
  onOpenApprovalSession,
  onOpenNotification,
  onHandleNotification,
}) => {
  const stats = [
    {
      id: 'approvals',
      label: 'Awaiting approval',
      value: pendingItems.length,
      detail: pendingItems.length > 0 ? 'Need your OK' : 'All clear',
      tone: pendingItems.length > 0 ? 'review' : 'safe',
      Icon: pendingItems.length > 0 ? ShieldAlert : ShieldCheck,
    },
    {
      id: 'unread',
      label: 'Unread alerts',
      value: filterCounts.unread,
      detail: filterCounts.unread > 0 ? 'New since last check' : 'All read',
      tone: 'unread',
      Icon: Bell,
    },
    {
      id: 'inbox',
      label: 'Inbox alerts',
      value: filterCounts.inbox,
      detail: 'Mail watcher updates',
      tone: 'neutral',
      Icon: Inbox,
    },
    {
      id: 'all',
      label: 'All updates',
      value: filterCounts.all,
      detail: 'In the activity feed',
      tone: 'neutral',
      Icon: Bell,
    },
  ];

  return (
    <div className="me2-animate-stagger flex min-h-0 flex-1 flex-col gap-4">
      <div className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(({ id, label, value, detail, tone, Icon }) => (
          <div key={id} className="me2-notif-stat">
            <span
              className={`me2-notif-stat__icon me2-notif-stat__icon--${tone}`}
              aria-hidden="true"
            >
              <Icon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="me2-notif-stat__label">{label}</div>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
                <span className="me2-notif-stat__value">{value}</span>
                <span className="text-[11px] text-[var(--notif-ink-muted)]">
                  {detail}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
        <section
          className="me2-notif-panel lg:col-span-5"
          aria-labelledby="digest-approvals-heading"
        >
          <div className="me2-notif-panel__header">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="digest-approvals-heading"
                className="me2-notif-panel__title"
              >
                Approval queue
              </h2>
              <span
                className={`me2-notif-badge me2-notif-badge--${
                  pendingItems.length > 0 ? 'amber' : 'emerald'
                }`}
              >
                {pendingItems.length} pending
              </span>
            </div>
            <p className="me2-notif-panel__description">
              Dense review cards; open details only when you need them.
            </p>
          </div>
          <div className="me2-notif-panel__body me2-scroll space-y-2.5">
            {pendingItems.length === 0 ? (
              <div className="me2-notif-empty me2-notif-empty--compact">
                <span className="me2-notif-empty__icon" aria-hidden="true">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[var(--notif-ink)]">
                    No actions waiting
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--notif-ink-muted)]">
                    Paused steps appear here for sign-off.
                  </p>
                </div>
              </div>
            ) : (
              pendingItems.map((item) => (
                <ApprovalQueueItem
                  key={item.approval.id}
                  sessionTitle={item.sessionTitle}
                  approval={item.approval}
                  compact
                  onApprove={(secret) => onApprove(item, secret)}
                  onDecline={() => onDecline(item)}
                  onOpenSession={() => onOpenApprovalSession(item)}
                />
              ))
            )}
          </div>
        </section>

        <section
          className="me2-notif-panel lg:col-span-7"
          aria-labelledby="digest-activity-heading"
        >
          <div className="me2-notif-panel__header">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="digest-activity-heading"
                  className="me2-notif-panel__title"
                >
                  Activity digest
                </h2>
                <span className="me2-notif-badge me2-notif-badge--neutral">
                  {visibleNotifications.length}
                </span>
              </div>
              <NotificationFilterTabs
                value={feedFilter}
                counts={filterCounts}
                onChange={onFeedFilterChange}
              />
            </div>
            <p className="me2-notif-panel__description">
              One-line summaries for fast scanning; open or handle when needed.
            </p>
          </div>
          <div className="me2-notif-panel__body me2-scroll space-y-2.5">
            {visibleNotifications.length === 0 ? (
              <div className="me2-notif-empty me2-notif-empty--compact me2-notif-empty--centered">
                <div>
                  <p className="text-sm font-semibold text-[var(--notif-ink)]">
                    No notifications in this view
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--notif-ink-muted)]">
                    Try another filter to see your activity.
                  </p>
                </div>
              </div>
            ) : (
              visibleNotifications.map((notif) => (
                <NotificationFeedItem
                  key={notif.id}
                  notification={notif}
                  compact
                  onOpen={() => onOpenNotification(notif)}
                  onHandle={() => onHandleNotification(notif)}
                />
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
