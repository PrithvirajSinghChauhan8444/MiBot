import type {
  CourseAssignment,
  ScheduleEvent,
  TodoTask,
} from '../types/memory';
import {
  addDays,
  isSameDay,
  parseDue,
  startOfWeek,
} from '../lib/datetime';

export interface WeekActivityPoint {
  day: string;
  events: number;
  tasks: number;
  deadlines: number;
}

export const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface WeekActivityInput {
  scheduleEvents: ScheduleEvent[];
  tasks: TodoTask[];
  assignments: CourseAssignment[];
  now?: Date;
}

/**
 * Counts only items that actually fall inside the current Monday→Sunday week.
 * Everything is parsed from a real date; display labels are never matched.
 */
export function buildWeekActivity({
  scheduleEvents,
  tasks,
  assignments,
  now = new Date(),
}: WeekActivityInput): WeekActivityPoint[] {
  const points: WeekActivityPoint[] = WEEK_DAYS.map((day) => ({
    day,
    events: 0,
    tasks: 0,
    deadlines: 0,
  }));

  const monday = startOfWeek(now);
  const indexFor = (raw?: string): number | null => {
    const parsed = parseDue(raw, now);
    if (!parsed) return null;
    for (let i = 0; i < 7; i += 1) {
      if (isSameDay(parsed.date, addDays(monday, i))) return i;
    }
    return null;
  };

  for (const event of scheduleEvents) {
    const index = indexFor(event.startIso ?? event.dayLabel);
    if (index !== null) points[index].events += 1;
  }

  for (const task of tasks) {
    if (task.completed) continue;
    const index = indexFor(task.due ?? task.dueLabel);
    if (index !== null) points[index].tasks += 1;
  }

  for (const assignment of assignments) {
    if (assignment.submitted) continue;
    const index = indexFor(assignment.due ?? assignment.dueLabel);
    if (index !== null) points[index].deadlines += 1;
  }

  return points;
}
