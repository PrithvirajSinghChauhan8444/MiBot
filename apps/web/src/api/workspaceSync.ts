import { apiRequest, getAuthToken } from './client';
import { createRequestCache, type RequestCache } from './requestCache';
import { createScopedStorageCache } from './scopedStorageCache';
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
  'teal',
  'purple',
  'pink',
  'orange',
  'red',
];

function normalizeColor(raw: string | undefined, idx: number): CalendarColorName {
  if (raw && VALID_COLORS.includes(raw as CalendarColorName)) {
    return raw as CalendarColorName;
  }
  return VALID_COLORS[idx % VALID_COLORS.length];
}

const WORKSPACE_CACHE_MS = 60_000;
const WORKSPACE_STORAGE_KEY = 'me2_workspace_sync_v1';
const WORKSPACE_STORAGE_MAX_AGE = 24 * 60 * 60 * 1000;
let cacheToken: string | undefined;
let workspaceCache = createRequestCache<WorkspaceSyncSnapshot>(WORKSPACE_CACHE_MS);
let pendingSync: Promise<WorkspaceSyncSnapshot> | undefined;

function authScopeFingerprint(): string {
  const token = getAuthToken() ?? 'cookie-session';
  let hash = 2166136261;
  for (let index = 0; index < token.length; index += 1) {
    hash = Math.imul(hash ^ token.charCodeAt(index), 16777619);
  }
  return (hash >>> 0).toString(36);
}

const persistedWorkspaceCache =
  createScopedStorageCache<WorkspaceSyncSnapshot>(
    () => (typeof window === 'undefined' ? undefined : window.sessionStorage),
    WORKSPACE_STORAGE_KEY,
    WORKSPACE_STORAGE_MAX_AGE,
    authScopeFingerprint
  );

export function readCachedWorkspaceSync(): WorkspaceSyncSnapshot | undefined {
  const snapshot = persistedWorkspaceCache.read();
  if (snapshot) workspaceCacheFor(getAuthToken()).set(snapshot);
  return snapshot;
}

function storeWorkspaceSnapshot(snapshot: WorkspaceSyncSnapshot): void {
  persistedWorkspaceCache.write(snapshot);
}

function workspaceCacheFor(token: string | undefined): RequestCache<WorkspaceSyncSnapshot> {
  if (cacheToken !== token) {
    cacheToken = token;
    workspaceCache = createRequestCache<WorkspaceSyncSnapshot>(WORKSPACE_CACHE_MS);
  }
  return workspaceCache;
}

export async function getWorkspaceSync(force = false): Promise<WorkspaceSyncSnapshot> {
  return workspaceCacheFor(getAuthToken()).get(
    () => apiRequest<WorkspaceSyncSnapshot>('/api/workspace/sync').then((snapshot) => {
      storeWorkspaceSnapshot(snapshot);
      return snapshot;
    }),
    force
  );
}

export function triggerWorkspaceSync(): Promise<WorkspaceSyncSnapshot> {
  if (pendingSync) return pendingSync;
  pendingSync = apiRequest<WorkspaceSyncSnapshot>('/api/workspace/sync', {
    method: 'POST',
  }).then((snapshot) => {
    workspaceCacheFor(getAuthToken()).set(snapshot);
    storeWorkspaceSnapshot(snapshot);
    return snapshot;
  }).finally(() => {
    pendingSync = undefined;
  });
  return pendingSync;
}

export async function updateSyncedTaskStatus(
  id: string,
  completed: boolean
): Promise<void> {
  await apiRequest('/api/workspace/tasks', {
    method: 'PATCH',
    body: { id, completed },
  });
  workspaceCacheFor(getAuthToken()).invalidate();
  persistedWorkspaceCache.clear();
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
    endIso: ev.end || undefined,
  };
}

export function mapSyncedTaskToTodo(task: BackendSyncedTaskItem): TodoTask {
  return {
    id: task.id,
    title: task.title,
    due: task.due || task.due_label || undefined,
    dueLabel: task.due_label || undefined,
    listName: task.list_name || 'Google Tasks',
    completed: task.completed,
    account: task.account,
    source: 'google_tasks',
    notes: task.notes,
  };
}

export function mapSyncedAssignment(
  item: BackendSyncedAssignmentItem
): CourseAssignment {
  return {
    id: item.id,
    courseName: item.course_name,
    title: item.title,
    due: item.due_label || undefined,
    dueLabel: item.due_label || undefined,
    submitted: item.status === 'submitted',
    points: item.points,
    account: item.account,
  };
}

export function formatSyncedAtLabel(
  iso?: string | null,
  now: Date = new Date()
): string {
  if (!iso) return 'Sync workspace';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Synced';
  const diffSec = Math.max(0, Math.round((now.getTime() - parsed.getTime()) / 1000));
  if (diffSec < 60) return 'Synced just now';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `Synced ${diffMin}m ago`;
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) return `Synced ${diffHours}h ago`;
  return `Synced ${parsed.toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
}
