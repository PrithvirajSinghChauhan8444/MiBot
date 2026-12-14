import { apiRequest } from './client';
import type { CalendarColorName, ScheduleEvent } from '../types/memory';

export interface BackendScheduledItem {
  id: string;
  name: string;
  description?: string;
  kind: string;
  trigger_type: string;
  status: string;
  schedule_expr?: string;
  next_run_at?: string;
  last_run_at?: string;
  created_at: string;
}

export interface SchedulesListResponse {
  items: BackendScheduledItem[];
}

export async function listSchedules(): Promise<BackendScheduledItem[]> {
  const res = await apiRequest<SchedulesListResponse>('/api/schedules');
  return res.items ?? [];
}

export async function createScheduleItem(input: {
  name: string;
  description?: string;
  kind?: string;
  scheduleExpr?: string;
  prompt?: string;
  soundEnabled?: boolean;
}): Promise<BackendScheduledItem> {
  return apiRequest<BackendScheduledItem>('/api/schedules', {
    method: 'POST',
    body: {
      name: input.name,
      description: input.description,
      kind: input.kind ?? 'schedule',
      schedule_expr: input.scheduleExpr ?? '@daily',
      prompt: input.prompt ?? `Reminder: ${input.name}`,
      sound_enabled: input.soundEnabled ?? false,
    },
  });
}

export async function deleteScheduleItem(id: string): Promise<void> {
  await apiRequest(`/api/schedules?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function triggerScheduleItem(id: string): Promise<void> {
  await apiRequest('/api/schedules/trigger', {
    method: 'POST',
    body: { id },
  });
}

export function mapScheduledItemToEvent(
  item: BackendScheduledItem,
  index = 0
): ScheduleEvent {
  const colors: CalendarColorName[] = ['blue', 'green', 'purple', 'orange', 'red'];
  const parsedTime = item.next_run_at
    ? new Date(item.next_run_at).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : item.schedule_expr || 'Scheduled';
  const dayLabel = item.next_run_at
    ? new Date(item.next_run_at).toLocaleDateString([], {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      })
    : 'Recurring';

  return {
    id: item.id,
    title: item.name,
    timeRange: item.description || parsedTime,
    dayLabel,
    calendarName: item.kind === 'alarm' ? 'Alarms' : 'Assistant Schedule',
    color: colors[index % colors.length],
  };
}
