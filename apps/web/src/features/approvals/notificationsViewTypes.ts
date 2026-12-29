import type { ApprovalRequest } from '../../types/chat';
import type { NotificationItem } from '../../types/memory';

export type FeedFilter = 'all' | 'unread' | 'inbox';

export interface PendingApprovalItem {
  sessionId: string;
  sessionTitle: string;
  approval: ApprovalRequest;
}

export interface ApprovalItemActions {
  onApprove: (item: PendingApprovalItem, secret?: string) => void;
  onDecline: (item: PendingApprovalItem) => void;
  onOpenApprovalSession: (item: PendingApprovalItem) => void;
}

export interface NotificationFeedActions {
  onOpenNotification: (notification: NotificationItem) => void;
  onHandleNotification: (notification: NotificationItem) => void;
}

export interface NotificationsLayoutProps
  extends ApprovalItemActions,
    NotificationFeedActions {
  pendingItems: PendingApprovalItem[];
  visibleNotifications: NotificationItem[];
  feedFilter: FeedFilter;
  filterCounts: Record<FeedFilter, number>;
  onFeedFilterChange: (filter: FeedFilter) => void;
}
