import type { CalendarColorName, ScheduleEvent } from '../../types/memory';
import {
  addDays,
  expandRecurrence,
  isAllDayRange,
  isSameDay,
  parseDue,
  parseTimeRange,
  startOfDay,
} from '../../lib/datetime';

export interface PositionedEvent {
  /** Unique per occurrence, not per backend item. */
  id: string;
  eventId: string;
  title: string;
  /** Day this entry should be drawn on. */
  date: Date;
  occurrenceStart: Date;
  allDay: boolean;
  continuesBefore: boolean;
  continuesAfter: boolean;
  startHour: number;
  durationHours: number;
  timeRange: string;
  location?: string;
  calendarName: string;
  color: CalendarColorName;
  source: 'local' | 'google_calendar';
  recurrence?: string;
  kind: 'event' | 'schedule' | 'alarm';
}

export interface LaidOutEvent {
  event: PositionedEvent;
  lane: number;
  lanes: number;
}

export interface WeekDay {
  date: Date;
  inMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  events: PositionedEvent[];
}

export interface MonthCell {
  date: Date;
  inMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  events: PositionedEvent[];
}

function eventBaseDate(event: ScheduleEvent): Date | null {
  if (event.startIso) {
    const parsed = new Date(event.startIso);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return parseDue(event.dayLabel)?.date ?? null;
}

function eventEndDate(event: ScheduleEvent): Date | null {
  if (!event.endIso) return null;
  const parsed = new Date(event.endIso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function makeEntry(
  event: ScheduleEvent,
  occurrenceStart: Date,
  date: Date,
  allDay: boolean,
  startHour: number,
  durationHours: number
): PositionedEvent {
  const occurrenceKey = occurrenceStart.toISOString();
  const dayKey = date.toDateString();
  return {
    id: `${event.id}@${occurrenceKey}@${dayKey}`,
    eventId: event.id,
    title: event.title,
    date: startOfDay(date),
    occurrenceStart,
    allDay,
    continuesBefore: !isSameDay(date, occurrenceStart),
    continuesAfter: false,
    startHour,
    durationHours,
    timeRange: event.timeRange,
    location: event.location,
    calendarName: event.calendarName,
    color: event.color ?? 'blue',
    source: event.source ?? 'local',
    recurrence: event.recurrence,
    kind: event.kind ?? 'event',
  };
}

/**
 * Turns backend schedule items into drawable occurrences: recurrence is
 * expanded, multi-day events are repeated on every day they cover, and
 * all-day items are separated from the timed grid.
 */
export function buildCalendarEntries(
  events: ScheduleEvent[],
  rangeStart: Date,
  rangeEnd: Date
): PositionedEvent[] {
  const entries: PositionedEvent[] = [];

  for (const event of events) {
    const base = eventBaseDate(event);
    if (!base) continue;

    const allDay = event.allDay || isAllDayRange(event.timeRange);
    const layout = parseTimeRange(event.timeRange);
    let startHour = layout?.startHour ?? base.getHours() + base.getMinutes() / 60;
    let durationHours = layout?.durationHours ?? 1;

    if (event.startIso && event.endIso) {
      const start = new Date(event.startIso);
      const end = new Date(event.endIso);
      if (!Number.isNaN(end.getTime()) && end.getTime() > start.getTime()) {
        startHour = start.getHours() + start.getMinutes() / 60;
        durationHours = Math.min(
          12,
          Math.max(0.25, (end.getTime() - start.getTime()) / 3_600_000)
        );
      }
    }

    const occurrences = event.recurrence
      ? expandRecurrence({
          start: base,
          expr: event.recurrence,
          rangeStart,
          rangeEnd,
          limit: 80,
        })
      : [base];

    const end = eventEndDate(event);
    for (const occurrence of occurrences) {
      const spansDays =
        end !== null && end.getTime() > occurrence.getTime() && !isSameDay(end, occurrence);
      if (spansDays && end) {
        for (
          let day = startOfDay(occurrence);
          day.getTime() <= end.getTime();
          day = addDays(day, 1)
        ) {
          if (day.getTime() < rangeStart.getTime()) continue;
          if (day.getTime() > rangeEnd.getTime()) break;
          const entry = makeEntry(
            event,
            occurrence,
            day,
            true,
            startHour,
            durationHours
          );
          entry.continuesAfter = !isSameDay(day, end);
          entries.push(entry);
        }
        continue;
      }
      entries.push(
        makeEntry(
          event,
          occurrence,
          startOfDay(occurrence),
          allDay,
          startHour,
          durationHours
        )
      );
    }
  }

  return entries.sort((a, b) => {
    const byDay = a.date.getTime() - b.date.getTime();
    if (byDay !== 0) return byDay;
    if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
    return a.startHour - b.startHour || a.title.localeCompare(b.title);
  });
}

export function entriesForDay(
  entries: PositionedEvent[],
  day: Date
): PositionedEvent[] {
  return entries.filter((entry) => isSameDay(entry.date, day));
}

/**
 * Splits overlapping timed events into side-by-side lanes so nothing hides
 * underneath anything else in the week grid.
 */
export function layoutDayEvents(events: PositionedEvent[]): LaidOutEvent[] {
  const timed = events.filter((event) => !event.allDay);
  const sorted = [...timed].sort(
    (a, b) => a.startHour - b.startHour || b.durationHours - a.durationHours
  );
  const laidOut: LaidOutEvent[] = [];
  let cluster: PositionedEvent[] = [];
  let clusterEnd = -Infinity;

  const flushCluster = () => {
    const laneEnds: number[] = [];
    const placed = cluster.map((event) => {
      const end = event.startHour + event.durationHours;
      let lane = laneEnds.findIndex((laneEnd) => laneEnd <= event.startHour + 0.001);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(end);
      } else {
        laneEnds[lane] = end;
      }
      return { event, lane };
    });
    for (const item of placed) {
      laidOut.push({ ...item, lanes: laneEnds.length });
    }
    cluster = [];
  };

  for (const event of sorted) {
    if (cluster.length > 0 && event.startHour >= clusterEnd - 0.001) {
      flushCluster();
      clusterEnd = -Infinity;
    }
    cluster.push(event);
    clusterEnd = Math.max(clusterEnd, event.startHour + event.durationHours);
  }
  if (cluster.length > 0) flushCluster();
  return laidOut;
}

export function weekDaysFor(
  anchor: Date,
  entries: PositionedEvent[],
  today: Date
): WeekDay[] {
  const monday = addDays(startOfDay(anchor), -((anchor.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays(monday, index);
    return {
      date,
      inMonth: date.getMonth() === anchor.getMonth(),
      isToday: isSameDay(date, today),
      isSelected: isSameDay(date, anchor),
      events: entriesForDay(entries, date),
    };
  });
}

export function monthCellsFor(
  anchor: Date,
  entries: PositionedEvent[],
  today: Date
): MonthCell[] {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const leading = (first.getDay() + 6) % 7;
  const gridStart = addDays(first, -leading);
  return Array.from({ length: 42 }, (_, index) => {
    const date = addDays(gridStart, index);
    return {
      date,
      inMonth: date.getMonth() === anchor.getMonth(),
      isToday: isSameDay(date, today),
      isSelected: isSameDay(date, anchor),
      events: entriesForDay(entries, date),
    };
  });
}

export function dayViewEntries(
  entries: PositionedEvent[],
  day: Date
): PositionedEvent[] {
  return entriesForDay(entries, day).sort((a, b) => {
    if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
    return a.startHour - b.startHour;
  });
}
