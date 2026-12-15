import { apiRequest } from './client';
import type {
  CalendarColorName,
  CourseAssignment,
  ScheduleEvent,
  TodoTask,
} from '../types/memory';

export interface BackendSyncedCalendarEvent {
  id: string;
  account: string;
  calendar_name: string;
  title: string;
  start: string;
  end: string;
  day_label: string;
  time_range: string;
  location?: string;
  color: string;
  source: string;
}

export interface BackendSyncedTaskItem {
  id: string;
  account: string;
  title: string;
  due?: string;
  due_label: string;
  notes?: string;
  list_name: string;
  completed: boolean;
  source: string;
}

export interface BackendSyncedAssignmentItem {
  id: string;
  account: string;
  course_name: string;
  title: string;
  due_label: string;
  status: string;
  points?: number;
}

export interface SyncedEmailSummary {
  id: string;
  account: string;
  from: string;
  subject: string;
  snippet: string;
  date: string;
  unread: boolean;
}

export interface AccountSyncResult {
  account: string;
  email: string;
  alias: string;
  calendar_ok: boolean;
  tasks_ok: boolean;
  mail_ok: boolean;
  classroom_ok: boolean;
  errors: string[];
}

export interface WorkspaceSyncSnapshot {
  synced_at: string;
  accounts: AccountSyncResult[];
  events: BackendSyncedCalendarEvent[];
  tasks: BackendSyncedTaskItem[];
  assignments: BackendSyncedAssignmentItem[];
  emails: SyncedEmailSummary[];
}

const VALID_COLORS: CalendarColorName[] = [
  'blue',
  'green',
  'purple',
  'orange',
  'red',
];

function normalizeColor(raw: string | undefined, idx: number): CalendarColorName {
  if (raw && VALID_COLORS.includes(raw as CalendarColorName)) {
    return raw as CalendarColorName;
  }
  return VALID_COLORS[idx % VALID_COLORS.length];
}

export async function getWorkspaceSync(): Promise<WorkspaceSyncSnapshot> {
  return apiRequest<WorkspaceSyncSnapshot>('/api/workspace/sync');
}

export async function triggerWorkspaceSync(): Promise<WorkspaceSyncSnapshot> {
  return apiRequest<WorkspaceSyncSnapshot>('/api/workspace/sync', {
    method: 'POST',
  });
}

export function mapSyncedEventToScheduleEvent(
  ev: BackendSyncedCalendarEvent,
  index = 0
): ScheduleEvent {
  return {
    id: ev.id,
    title: ev.title,
    timeRange: ev.time_range,
    dayLabel: ev.day_label,
    calendarName: ev.calendar_name,
    location: ev.location || undefined,
    color: normalizeColor(ev.color, index),
    account: ev.account,
    source: 'google_calendar',
    startIso: ev.start,
  };
}

export function mapSyncedTaskToTodo(task: BackendSyncedTaskItem): TodoTask {
  return {
    id: task.id,
    title: task.title,
    dueLabel: task.due_label || 'No due date',
    listName: task.list_name || 'Google Tasks',
    completed: task.completed,
    account: task.account,
    source: 'google_tasks',
  };
}

export function mapSyncedAssignment(
  item: BackendSyncedAssignmentItem
): CourseAssignment {
  const status: CourseAssignment['status'] =
    item.status === 'submitted'
      ? 'submitted'
      : item.due_label === 'Today' || item.due_label === 'Tomorrow'
        ? 'due_soon'
        : 'upcoming';
  return {
    id: item.id,
    courseName: item.course_name,
    title: item.title,
    dueLabel: item.due_label,
    status,
  };
}

export function formatSyncedAtLabel(iso?: string): string {
  if (!iso) return 'Sync workspace';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Synced';
  const diffSec = Math.max(0, Math.round((Date.now() - parsed.getTime()) / 1000));
  if (diffSec < 60) return 'Synced just now';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `Synced ${diffMin}m ago`;
  return `Synced ${parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}
