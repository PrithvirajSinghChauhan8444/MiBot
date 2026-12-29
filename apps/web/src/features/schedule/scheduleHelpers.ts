import type { CourseAssignment, ScheduleEvent, TodoTask } from '../../types/memory';
import {
  addDays,
  compareDue,
  dueUrgency,
  formatTimeOfDay,
  isSameDay,
  parseClockTime,
  parseDue,
  splitTimeRange,
  startOfDay,
  type DueUrgency,
} from '../../lib/datetime.ts';
import type { PositionedEvent, WeekDay } from '../daily/calendarModel';

export interface VisibleHourRange {
  startHour: number;
  endHour: number;
  totalHours: number;
  expandedEarly: boolean;
  expandedLate: boolean;
}

const DEFAULT_START_HOUR = 8;
const DEFAULT_END_HOUR = 21;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Computes the vertical hour window for the week timeline so standard waking
 * hours fit inside the viewport without scrolling, while automatically expanding
 * whenever an event falls earlier or later.
 */
export function computeVisibleHourRange(
  days: WeekDay[],
  nowHour: number,
  forceFullDay = false
): VisibleHourRange {
  if (forceFullDay) {
    return {
      startHour: 0,
      endHour: 24,
      totalHours: 24,
      expandedEarly: true,
      expandedLate: true,
    };
  }

  let startHour = DEFAULT_START_HOUR;
  let endHour = DEFAULT_END_HOUR;

  for (const day of days) {
    if (day.isToday) {
      if (nowHour < startHour) startHour = Math.max(0, Math.floor(nowHour));
      if (nowHour + 1 > endHour) endHour = Math.min(24, Math.ceil(nowHour + 1));
    }
    for (const ev of day.events) {
      if (ev.allDay) continue;
      const evStart = Math.max(0, Math.floor(ev.startHour));
      const evEnd = Math.min(24, Math.ceil(ev.startHour + ev.durationHours));
      if (evStart < startHour) startHour = evStart;
      if (evEnd > endHour) endHour = evEnd;
    }
  }

  return {
    startHour,
    endHour,
    totalHours: Math.max(1, endHour - startHour),
    expandedEarly: startHour < DEFAULT_START_HOUR,
    expandedLate: endHour > DEFAULT_END_HOUR,
  };
}

export type ActionQueueItem =
  | {
      key: string;
      kind: 'task';
      urgency: DueUrgency;
      dueValue?: string;
      task: TodoTask;
    }
  | {
      key: string;
      kind: 'coursework';
      urgency: DueUrgency;
      dueValue?: string;
      assignment: CourseAssignment;
    };

const URGENCY_RANK: Record<DueUrgency, number> = {
  overdue: 0,
  today: 1,
  tomorrow: 2,
  soon: 3,
  later: 4,
  none: 5,
};

/**
 * Merges open tasks and open coursework into a single urgency-sorted queue so
 * the user sees every pending obligation without scanning multiple boxes.
 */
export function buildActionQueue(
  tasks: TodoTask[],
  assignments: CourseAssignment[],
  now: Date
): ActionQueueItem[] {
  const items: ActionQueueItem[] = [];

  for (const task of tasks) {
    if (task.completed) continue;
    const dueValue = task.due ?? task.dueLabel;
    const urgency = dueUrgency(parseDue(dueValue, now), now);
    items.push({
      key: `task:${task.id}`,
      kind: 'task',
      urgency,
      dueValue,
      task,
    });
  }

  for (const assignment of assignments) {
    if (assignment.submitted) continue;
    const dueValue = assignment.due ?? assignment.dueLabel;
    const parsedDue = parseDue(dueValue, now);
    if (!parsedDue) continue;
    const urgency = dueUrgency(parsedDue, now);
    items.push({
      key: `coursework:${assignment.id}`,
      kind: 'coursework',
      urgency,
      dueValue,
      assignment,
    });
  }

  return items.sort((a, b) => {
    const rankDiff = URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency];
    if (rankDiff !== 0) return rankDiff;
    const dueDiff = compareDue(a.dueValue, b.dueValue, now);
    if (dueDiff !== 0) return dueDiff;
    const titleA = a.kind === 'task' ? a.task.title : a.assignment.title;
    const titleB = b.kind === 'task' ? b.task.title : b.assignment.title;
    return titleA.localeCompare(titleB);
  });
}

export interface AssignmentBuckets {
  active: CourseAssignment[];
  undated: CourseAssignment[];
  archived: CourseAssignment[];
  submitted: CourseAssignment[];
}

/**
 * Splits coursework into current/active deadlines, no-deadline work, stale
 * past-due (>30d) items, and submitted work so undated or historical items do
 * not bury current priorities.
 */
export function splitAssignmentsByRecency(
  assignments: CourseAssignment[],
  now: Date,
  staleDays = 30
): AssignmentBuckets {
  const active: CourseAssignment[] = [];
  const undated: CourseAssignment[] = [];
  const archived: CourseAssignment[] = [];
  const submitted: CourseAssignment[] = [];
  const cutoffMs = now.getTime() - staleDays * DAY_MS;

  for (const item of assignments) {
    if (item.submitted) {
      submitted.push(item);
      continue;
    }
    const parsed = parseDue(item.due ?? item.dueLabel, now);
    if (!parsed) {
      undated.push(item);
    } else if (parsed.date.getTime() < cutoffMs) {
      archived.push(item);
    } else {
      active.push(item);
    }
  }

  const byDueAsc = (a: CourseAssignment, b: CourseAssignment) =>
    compareDue(a.due ?? a.dueLabel, b.due ?? b.dueLabel, now);
  const byDueDesc = (a: CourseAssignment, b: CourseAssignment) =>
    compareDue(b.due ?? b.dueLabel, a.due ?? a.dueLabel, now);

  active.sort(byDueAsc);
  undated.sort((a, b) => a.title.localeCompare(b.title));
  archived.sort(byDueDesc);
  submitted.sort(byDueDesc);

  return { active, undated, archived, submitted };
}

/**
 * Returns chronological calendar entries from today onward (plus any recent
 * items inside the active week), deduplicated per occurrence so multi-day
 * events only show once in summary lists.
 */
export function getUpcomingScheduleEvents(
  entries: PositionedEvent[],
  now: Date
): PositionedEvent[] {
  const todayStart = startOfDay(now).getTime();
  const seen = new Set<string>();
  const upcoming: PositionedEvent[] = [];

  for (const entry of entries) {
    if (entry.date.getTime() < todayStart) continue;
    const dedupeKey = `${entry.eventId}@${entry.occurrenceStart.toISOString()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    upcoming.push(entry);
  }

  return upcoming;
}

export interface PageSlice<T> {
  items: T[];
  page: number;
  totalPages: number;
}

export function paginateItems<T>(
  list: T[],
  requestedPage: number,
  pageSize: number
): PageSlice<T> {
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(list.length / safeSize));
  const page = Math.max(0, Math.min(requestedPage, totalPages - 1));
  const start = page * safeSize;
  return {
    items: list.slice(start, start + safeSize),
    page,
    totalPages,
  };
}

export interface WorkloadStats {
  openTasks: number;
  completedTasks: number;
  totalTasks: number;
  completionPercent: number;
  overdueTasks: number;
  openAssignments: number;
  undatedAssignments: number;
  overdueAssignments: number;
  dueSoonAssignments: number;
  upcomingAssignments: number;
  submittedAssignments: number;
  totalOverdue: number;
}

export function computeWorkloadStats(
  tasks: TodoTask[],
  assignments: CourseAssignment[],
  now: Date
): WorkloadStats {
  const openTasksList = tasks.filter((t) => !t.completed);
  const completedTasks = tasks.length - openTasksList.length;
  const overdueTasks = openTasksList.filter((t) => {
    const parsed = parseDue(t.due ?? t.dueLabel, now);
    return parsed ? dueUrgency(parsed, now) === 'overdue' : false;
  }).length;

  const openAssignmentsList = assignments.filter((a) => !a.submitted);
  const submittedAssignments = assignments.length - openAssignmentsList.length;
  let undatedAssignments = 0;
  let overdueAssignments = 0;
  let dueSoonAssignments = 0;
  let upcomingAssignments = 0;

  for (const item of openAssignmentsList) {
    const parsed = parseDue(item.due ?? item.dueLabel, now);
    if (!parsed) {
      undatedAssignments += 1;
      continue;
    }
    const urgency = dueUrgency(parsed, now);
    if (urgency === 'overdue') overdueAssignments += 1;
    else if (urgency === 'today' || urgency === 'tomorrow') {
      dueSoonAssignments += 1;
    } else {
      upcomingAssignments += 1;
    }
  }

  return {
    openTasks: openTasksList.length,
    completedTasks,
    totalTasks: tasks.length,
    completionPercent:
      tasks.length > 0 ? Math.round((completedTasks / tasks.length) * 100) : 0,
    overdueTasks,
    openAssignments:
      overdueAssignments + dueSoonAssignments + upcomingAssignments,
    undatedAssignments,
    overdueAssignments,
    dueSoonAssignments,
    upcomingAssignments,
    submittedAssignments,
    totalOverdue: overdueTasks + overdueAssignments,
  };
}

export interface DayFreeGap {
  startHour: number;
  endHour: number;
  durationHours: number;
}

/**
 * Finds open blocks >= 45 minutes between timed events on a given day so Day
 * view can offer one-click focus block scheduling.
 */
export function findDayFreeGaps(
  events: PositionedEvent[],
  dayStartHour = 8,
  dayEndHour = 21
): DayFreeGap[] {
  const timed = events
    .filter((ev) => !ev.allDay)
    .map((ev) => ({
      start: Math.max(dayStartHour, ev.startHour),
      end: Math.min(dayEndHour, ev.startHour + ev.durationHours),
    }))
    .filter((span) => span.end > span.start)
    .sort((a, b) => a.start - b.start);

  const gaps: DayFreeGap[] = [];
  let cursor = dayStartHour;

  for (const span of timed) {
    if (span.start - cursor >= 0.75) {
      gaps.push({
        startHour: cursor,
        endHour: span.start,
        durationHours: span.start - cursor,
      });
    }
    cursor = Math.max(cursor, span.end);
  }

  if (dayEndHour - cursor >= 0.75) {
    gaps.push({
      startHour: cursor,
      endHour: dayEndHour,
      durationHours: dayEndHour - cursor,
    });
  }

  return gaps;
}

export interface NextUpStatus {
  state: 'live' | 'next' | 'clear';
  event?: PositionedEvent;
  minutesDelta?: number;
  label: string;
}

/** Summarizes what is happening right now or next on today's calendar. */
export function findNextUpStatus(
  entries: PositionedEvent[],
  now: Date
): NextUpStatus {
  const nowHour = now.getHours() + now.getMinutes() / 60;
  const todaysTimed = entries
    .filter((ev) => !ev.allDay && isSameDay(ev.date, now))
    .sort((a, b) => a.startHour - b.startHour);

  for (const ev of todaysTimed) {
    const endHour = ev.startHour + ev.durationHours;
    if (nowHour >= ev.startHour && nowHour < endHour) {
      const minsLeft = Math.max(1, Math.round((endHour - nowHour) * 60));
      return {
        state: 'live',
        event: ev,
        minutesDelta: minsLeft,
        label: `Now · ${ev.title} (${formatDurationShort(minsLeft)} left)`,
      };
    }
    if (ev.startHour > nowHour) {
      const minsUntil = Math.max(1, Math.round((ev.startHour - nowHour) * 60));
      return {
        state: 'next',
        event: ev,
        minutesDelta: minsUntil,
        label: `Next in ${formatDurationShort(minsUntil)} · ${ev.title}`,
      };
    }
  }

  return {
    state: 'clear',
    label: todaysTimed.length > 0 ? 'Done for today' : 'Open schedule today',
  };
}

export function formatHourLabel(hour: number): string {
  if (hour === 0 || hour === 24) return '12 AM';
  if (hour === 12) return '12 PM';
  return hour > 12 ? `${hour - 12} PM` : `${hour} AM`;
}

export function formatDecimalHour(decimalHour: number): string {
  const wholeHour = Math.floor(decimalHour) % 24;
  const minutes = Math.round((decimalHour - Math.floor(decimalHour)) * 60);
  const sample = new Date(2026, 0, 1, wholeHour, minutes, 0, 0);
  return formatTimeOfDay(sample);
}

export function formatDurationShort(totalMinutes: number): string {
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

export interface CourseAccentToken {
  dot: string;
  badgeBg: string;
  badgeText: string;
  bar: string;
}

const COURSE_PALETTE: CourseAccentToken[] = [
  {
    dot: 'bg-[#4E7E4E] light:bg-[#3B6B3B]',
    badgeBg: 'bg-[#1A241B] light:bg-[#E1ECDD]',
    badgeText: 'text-[#A5CCA4] light:text-[#2D552D]',
    bar: 'bg-[#4E7E4E] light:bg-[#3B6B3B]',
  },
  {
    dot: 'bg-[#9A7190] light:bg-[#84577A]',
    badgeBg: 'bg-[#231B22] light:bg-[#EDE2EC]',
    badgeText: 'text-[#CFAEC8] light:text-[#663F5E]',
    bar: 'bg-[#9A7190] light:bg-[#84577A]',
  },
  {
    dot: 'bg-[#B0835A] light:bg-[#96653B]',
    badgeBg: 'bg-[#251E18] light:bg-[#F5E8DC]',
    badgeText: 'text-[#DBBC9E] light:text-[#6E4725]',
    bar: 'bg-[#B0835A] light:bg-[#96653B]',
  },
  {
    dot: 'bg-[#6F87AD] light:bg-[#4B648E]',
    badgeBg: 'bg-[#1A1F28] light:bg-[#E4E9F2]',
    badgeText: 'text-[#AFC2DE] light:text-[#354C73]',
    bar: 'bg-[#6F87AD] light:bg-[#4B648E]',
  },
];

/** Returns ISO 8601 week number (1-53) for displaying W44..W52 week badges. */
export function getIsoWeekNumber(date: Date): number {
  const utc = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  );
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  return Math.ceil(((utc.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
}

/** Deterministically assigns a course a distinct hue for quick visual scanning. */
export function getCourseAccent(courseName: string): CourseAccentToken {
  let hash = 2166136261;
  for (let i = 0; i < courseName.length; i += 1) {
    hash ^= courseName.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return COURSE_PALETTE[(hash >>> 0) % COURSE_PALETTE.length];
}

export interface DayItemMarkers {
  tasks: TodoTask[];
  assignments: CourseAssignment[];
  hasOverdue: boolean;
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

/**
 * Indexes dated tasks and coursework by YYYY-MM-DD so calendar cells can mark
 * tasks and Classroom deadlines alongside scheduled calendar events.
 */
export function buildDayMarkersMap(
  tasks: TodoTask[],
  assignments: CourseAssignment[],
  now: Date
): Map<string, DayItemMarkers> {
  const map = new Map<string, DayItemMarkers>();
  const ensure = (key: string): DayItemMarkers => {
    let entry = map.get(key);
    if (!entry) {
      entry = { tasks: [], assignments: [], hasOverdue: false };
      map.set(key, entry);
    }
    return entry;
  };

  for (const task of tasks) {
    if (task.completed) continue;
    const parsed = parseDue(task.due ?? task.dueLabel, now);
    if (!parsed) continue;
    const entry = ensure(dayKey(parsed.date));
    entry.tasks.push(task);
    if (dueUrgency(parsed, now) === 'overdue') entry.hasOverdue = true;
  }

  for (const item of assignments) {
    if (item.submitted) continue;
    const parsed = parseDue(item.due ?? item.dueLabel, now);
    if (!parsed) continue;
    const entry = ensure(dayKey(parsed.date));
    entry.assignments.push(item);
    if (dueUrgency(parsed, now) === 'overdue') entry.hasOverdue = true;
  }

  return map;
}

export function getDayMarkersForDate(
  map: Map<string, DayItemMarkers>,
  date: Date
): DayItemMarkers | undefined {
  return map.get(dayKey(date));
}

/**
 * Restores full timed event spans (the shared model caps a single segment at
 * 12h) and splits events crossing midnight so each day's timeline draws the
 * exact portion of the event that falls on it.
 */
export function expandScheduleEntrySpans(
  entries: PositionedEvent[],
  events: ScheduleEvent[]
): PositionedEvent[] {
  const eventById = new Map(events.map((event) => [event.id, event]));
  const expanded: PositionedEvent[] = [];

  for (const entry of entries) {
    if (entry.allDay) {
      expanded.push(entry);
      continue;
    }

    const raw = eventById.get(entry.eventId);
    let durationHours = 0;
    if (raw?.startIso && raw.endIso) {
      const startMs = new Date(raw.startIso).getTime();
      const endMs = new Date(raw.endIso).getTime();
      if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs > startMs) {
        durationHours = (endMs - startMs) / 3_600_000;
      }
    }
    if (durationHours === 0) {
      const [startLabel, endLabel] = splitTimeRange(entry.timeRange);
      const start = parseClockTime(startLabel);
      const end = parseClockTime(endLabel);
      if (start !== null && end !== null) {
        const clampedStart = Math.min(start, entry.startHour);
        durationHours = end <= clampedStart ? end + 24 - clampedStart : end - clampedStart;
      }
    }
    if (durationHours <= 0) {
      expanded.push(entry);
      continue;
    }

    const startHour = Math.min(23.75, Math.max(0, entry.startHour));
    const clampedDuration = Math.min(24 - startHour, Math.max(0.25, durationHours));
    expanded.push({ ...entry, startHour, durationHours: clampedDuration });

    const overflow = durationHours - clampedDuration;
    if (overflow > 0.01) {
      expanded.push({
        ...entry,
        id: `${entry.id}@midnight`,
        date: startOfDay(addDays(entry.date, 1)),
        startHour: 0,
        durationHours: Math.min(24, overflow),
        continuesBefore: true,
        continuesAfter: false,
      });
    }
  }

  return expanded;
}
