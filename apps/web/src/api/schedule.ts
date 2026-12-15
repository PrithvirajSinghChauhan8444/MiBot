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
  run_at?: string;
  one_shot?: boolean;
  metadata?: Record<string, string>;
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
  runAt?: string;
  oneShot?: boolean;
  prompt?: string;
  soundEnabled?: boolean;
  metadata?: Record<string, string>;
}): Promise<BackendScheduledItem> {
  return apiRequest<BackendScheduledItem>('/api/schedules', {
    method: 'POST',
    body: {
      name: input.name,
      description: input.description,
      kind: input.kind ?? 'schedule',
      ...(input.runAt ? { run_at: input.runAt } : {}),
      ...(input.oneShot !== undefined ? { one_shot: input.oneShot } : {}),
      ...(input.scheduleExpr
        ? { schedule_expr: input.scheduleExpr }
        : input.runAt
          ? {}
          : { schedule_expr: '@daily' }),
      prompt: input.prompt ?? `Reminder: ${input.name}`,
      sound_enabled: input.soundEnabled ?? false,
      ...(input.metadata ? { metadata: input.metadata } : {}),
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

const VALID_CALENDAR_COLORS: CalendarColorName[] = [
  'blue',
  'green',
  'purple',
  'orange',
  'red',
];

function normalizeCalendarColor(
  raw: string | undefined,
  fallbackIndex: number
): CalendarColorName {
  if (raw && VALID_CALENDAR_COLORS.includes(raw as CalendarColorName)) {
    return raw as CalendarColorName;
  }
  return VALID_CALENDAR_COLORS[fallbackIndex % VALID_CALENDAR_COLORS.length];
}

export function resolveEventRunAt(
  dayLabel: string,
  timeRange: string
): string | undefined {
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const lower = dayLabel.trim().toLowerCase();
  if (lower.includes('tomorrow')) {
    base.setDate(base.getDate() + 1);
  } else {
    const dayMatch = lower.match(/\b(\d{1,2})\b/);
    if (dayMatch) {
      const targetDay = parseInt(dayMatch[1], 10);
      if (targetDay >= 1 && targetDay <= 31) {
        base.setDate(targetDay);
      }
    }
  }
  const startPart = timeRange.split(/[–-]/)[0]?.trim() ?? '';
  const timeMatch = startPart.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (timeMatch) {
    let hour = parseInt(timeMatch[1], 10);
    const min = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
    const period = timeMatch[3]?.toUpperCase();
    if (period === 'PM' && hour < 12) hour += 12;
    if (period === 'AM' && hour === 12) hour = 0;
    base.setHours(hour, min, 0, 0);
  } else {
    base.setHours(9, 0, 0, 0);
  }
  if (base.getTime() <= now.getTime()) {
    return undefined;
  }
  return base.toISOString();
}

export function mapScheduledItemToEvent(
  item: BackendScheduledItem,
  index = 0
): ScheduleEvent {
  const meta = item.metadata ?? {};
  const parsedTime = item.next_run_at
    ? new Date(item.next_run_at).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : item.schedule_expr || 'Scheduled';
  const parsedDay = item.next_run_at
    ? new Date(item.next_run_at).toLocaleDateString([], {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      })
    : 'Recurring';

  let fallbackTime = item.description || parsedTime;
  let fallbackDay = parsedDay;
  if (!meta.time_range && item.description?.includes('·')) {
    const [prefix, rest] = item.description.split('·').map((s) => s.trim());
    if (rest) fallbackTime = rest;
    if (!meta.day_label && prefix) fallbackDay = prefix;
  }

  return {
    id: item.id,
    title: item.name,
    timeRange: meta.time_range || fallbackTime,
    dayLabel: meta.day_label || fallbackDay,
    calendarName:
      meta.calendar_name ||
      (item.kind === 'alarm' ? 'Alarms' : 'Assistant Schedule'),
    color: normalizeCalendarColor(meta.color, index),
    location: meta.location || undefined,
  };
}
