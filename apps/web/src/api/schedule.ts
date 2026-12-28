import { apiRequest } from './client';
import type { CalendarColorName, ScheduleEvent } from '../types/memory';
import {
  addDays,
  expandRecurrence,
  formatRelativeDayLabel,
  formatTimeOfDay,
  parseDue,
  parseTimeRange,
  startOfDay,
} from '../lib/datetime';

export interface BackendScheduledItem {
  id: string;
  name: string;
  description?: string;
  prompt?: string;
  kind: string;
  trigger_type: string;
  status: string;
  schedule_expr?: string;
  run_at?: string;
  one_shot?: boolean;
  metadata?: Record<string, string>;
  next_run_at?: string;
  last_run_at?: string;
  run_count?: number;
  last_status?: string;
  last_error?: string;
  last_output?: string;
  created_at: string;
}

export interface BackendScheduleRunRecord {
  id: number;
  item_id: string;
  item_name: string;
  kind: string;
  session_id?: string;
  status: string;
  notified: boolean;
  output_summary?: string;
  error_message?: string;
  defer_reason?: string;
  duration_ms: number;
  executed_at: string;
}

export interface SchedulesListResponse {
  items: BackendScheduledItem[];
}

export async function listSchedules(): Promise<BackendScheduledItem[]> {
  const res = await apiRequest<SchedulesListResponse>('/api/schedules');
  return res.items ?? [];
}

export async function listScheduleHistory(
  limit = 20
): Promise<BackendScheduleRunRecord[]> {
  const res = await apiRequest<{ history?: BackendScheduleRunRecord[] }>(
    `/api/schedules/history?limit=${limit}`
  );
  return res.history ?? [];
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
  'teal',
  'purple',
  'pink',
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

/**
 * Turns the composer's day + time labels into a concrete ISO timestamp.
 * Returns undefined when the value has no date or the moment already passed,
 * so the form can show a validation error instead of silently scheduling a
 * daily reminder for the past.
 */
export function resolveEventRunAt(
  dayLabel: string,
  timeRange: string
): string | undefined {
  const parsedDay = parseDue(dayLabel);
  if (!parsedDay) return undefined;

  const target = startOfDay(parsedDay.date);
  const range = parseTimeRange(timeRange);
  if (range) {
    const hour = Math.floor(range.startHour);
    const minute = Math.round((range.startHour - hour) * 60);
    target.setHours(hour, minute, 0, 0);
  } else if (parsedDay.hasTime) {
    target.setHours(parsedDay.date.getHours(), parsedDay.date.getMinutes(), 0, 0);
  } else {
    // All-day / no time: keep it inside the day instead of 09:00 in the past.
    target.setHours(23, 59, 0, 0);
  }

  if (target.getTime() <= Date.now()) return undefined;
  return target.toISOString();
}

export function mapScheduledItemToEvent(
  item: BackendScheduledItem,
  index = 0
): ScheduleEvent {
  const meta = item.metadata ?? {};
  const runAtRaw = item.next_run_at || item.run_at;
  const parsedRunAt = runAtRaw ? new Date(runAtRaw) : null;
  const runAt =
    parsedRunAt && !Number.isNaN(parsedRunAt.getTime()) ? parsedRunAt : null;
  // A recurring item without next_run_at still deserves a real slot: compute
  // its next cron occurrence instead of printing "@daily" where a time goes.
  const fallbackOccurrence =
    !runAt && item.schedule_expr
      ? (expandRecurrence({
          start: new Date(),
          expr: item.schedule_expr,
          rangeStart: new Date(),
          rangeEnd: addDays(new Date(), 366),
          limit: 1,
        })[0] ?? null)
      : null;
  const effectiveRunAt = runAt ?? fallbackOccurrence;

  return {
    id: item.id,
    title: item.name,
    timeRange:
      meta.time_range ||
      (effectiveRunAt
        ? formatTimeOfDay(effectiveRunAt)
        : item.schedule_expr || 'Anytime'),
    dayLabel:
      meta.day_label ||
      (effectiveRunAt
        ? formatRelativeDayLabel(new Date(), effectiveRunAt)
        : 'Recurring'),
    calendarName:
      meta.calendar_name ||
      (item.kind === 'alarm' ? 'Alarms' : 'Assistant Schedule'),
    color: normalizeCalendarColor(meta.color, index),
    location: meta.location || undefined,
    source: 'local',
    startIso: effectiveRunAt ? effectiveRunAt.toISOString() : undefined,
    allDay: meta.time_range === 'All day',
    recurrence: item.schedule_expr || undefined,
    kind:
      item.kind === 'alarm' ? 'alarm' : item.one_shot ? 'event' : 'schedule',
  };
}
