import { apiRequest } from './client';
import { formatRelativeTimeLabel } from './mappers';
import type { NotificationItem } from '../types/memory';

export interface BackendNotification {
  id: string;
  kind: 'approval' | 'inbox' | 'calendar' | 'system';
  title: string;
  description: string;
  created_at: string;
  unread: boolean;
  session_id?: string;
}

export async function listNotifications(): Promise<NotificationItem[]> {
  const res = await apiRequest<{ notifications: BackendNotification[] }>(
    '/api/notifications'
  );
  return (res.notifications ?? []).map((item) => ({
    id: item.id,
    kind: item.kind || 'system',
    title: item.title,
    description: item.description,
    timeAgo: formatRelativeTimeLabel(item.created_at),
    unread: item.unread,
    sessionId: item.session_id,
  }));
}

export async function markNotificationsRead(input: {
  id?: string;
  all?: boolean;
}): Promise<void> {
  await apiRequest('/api/notifications/read', {
    method: 'POST',
    body: input,
  });
}
