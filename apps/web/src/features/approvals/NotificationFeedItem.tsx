import React from 'react';
import {
  ArrowUpRight,
  Bell,
  CalendarDays,
  Mail,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import type { NotificationItem } from '../../types/memory';

interface NotificationFeedItemProps {
  notification: NotificationItem;
  onOpen: () => void;
  onHandle: () => void;
  compact?: boolean;
}

const KIND_META = {
  approval: { label: 'Approval', Icon: ShieldAlert },
  inbox: { label: 'Inbox', Icon: Mail },
  calendar: { label: 'Calendar', Icon: CalendarDays },
  system: { label: 'System', Icon: Bell },
} as const;

export const NotificationFeedItem: React.FC<NotificationFeedItemProps> = ({
  notification,
  onOpen,
  onHandle,
  compact = false,
}) => {
  const { label, Icon } = KIND_META[notification.kind] ?? KIND_META.system;
  const hasSession = Boolean(notification.sessionId);

  return (
    <article
      className={`me2-notif-row ${notification.unread ? 'is-unread' : ''} ${
        compact ? 'me2-notif-row--compact' : ''
      }`}
      aria-label={`${label} notification: ${notification.title}`}
    >
      <span className="me2-notif-kind-icon" aria-hidden="true">
        <Icon className="h-4 w-4" />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {notification.unread && (
            <span
              className="me2-notif-unread-dot"
              role="img"
              aria-label="Unread"
            />
          )}
          <span className="me2-notif-kind-label">{label}</span>
          <span className="ml-auto shrink-0 text-xs tabular-nums text-[var(--notif-ink-muted)]">
            {notification.timeAgo}
          </span>
        </div>

        <h3 className="mt-1.5 text-sm font-semibold leading-snug text-[var(--notif-ink)]">
          {notification.title}
        </h3>
        <p
          className={`mt-1 text-[13px] leading-relaxed text-[var(--notif-ink-secondary)] ${
            compact ? 'line-clamp-1' : 'line-clamp-2'
          }`}
        >
          {notification.description}
        </p>
      </div>

      <div className="me2-notif-row__action flex shrink-0 items-center sm:pt-5">
        <Button
          variant="secondary"
          size="sm"
          onClick={hasSession ? onOpen : onHandle}
          className="me2-notif-btn me2-notif-btn-secondary"
        >
          {hasSession ? (
            <>
              Open
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Handle
            </>
          )}
        </Button>
      </div>
    </article>
  );
};
