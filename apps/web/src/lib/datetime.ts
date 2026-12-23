/**
 * Single source of truth for parsing, formatting, sorting and comparing the
 * date-ish strings that arrive from the backend (ISO dates, ISO datetimes,
 * "Today", "Tomorrow", "Mon, Jan 2", "Friday, 11:59 PM", cron aliases, ...).
 *
 * Nothing in the UI should compare or sort display labels directly; parse
 * them here once and format at render time.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const MONTHS: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

const WEEKDAYS: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const EMPTY_DUE_LABEL =
  /^(no due date|no date|none|n\/a|completed?|done|turned in|submitted)$/i;

export type DueUrgency =
  | 'overdue'
  | 'today'
  | 'tomorrow'
  | 'soon'
  | 'later'
  | 'none';

export interface ParsedDue {
  date: Date;
  /** False for date-only values, so we never invent a time. */
  hasTime: boolean;
}

export interface TimeRangeLayout {
  startHour: number;
  durationHours: number;
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function endOfDay(date: Date): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    23,
    59,
    0,
    0
  );
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function addMonths(date: Date, months: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function isSameMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

export function daysInMonth(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
}

/** Monday-first start of week (the calendar UI uses Mon→Sun). */
export function startOfWeek(date: Date): Date {
  const base = startOfDay(date);
  const offset = (base.getDay() + 6) % 7;
  return addDays(base, -offset);
}

export function formatMonthShort(date: Date): string {
  return MONTH_SHORT[date.getMonth()];
}

export function formatMonthLong(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'long' });
}

export function formatWeekdayShort(date: Date): string {
  return WEEKDAY_SHORT[date.getDay()];
}

export function formatTimeOfDay(date: Date): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatMonthDay(date: Date): string {
  return `${formatMonthShort(date)} ${date.getDate()}`;
}

export function formatMonthDayYear(date: Date, now: Date): string {
  return date.getFullYear() === now.getFullYear()
    ? formatMonthDay(date)
    : `${formatMonthDay(date)}, ${date.getFullYear()}`;
}

export function toDateInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function toTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function combineDateAndTime(
  dateValue: string,
  timeValue: string
): Date | null {
  if (!dateValue) return null;
  const [year, month, day] = dateValue.split('-').map(Number);
  if (!year || !month || !day) return null;
  const [hour, minute] = (timeValue || '00:00').split(':').map(Number);
  const combined = new Date(
    year,
    month - 1,
    day,
    Number.isFinite(hour) ? hour : 0,
    Number.isFinite(minute) ? minute : 0,
    0,
    0
  );
  return Number.isNaN(combined.getTime()) ? null : combined;
}

function extractTime(raw: string): { hour: number; minute: number } | null {
  const withPeriod = raw.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (withPeriod) {
    let hour = parseInt(withPeriod[1], 10) % 12;
    if (withPeriod[3].toLowerCase() === 'pm') hour += 12;
    return { hour, minute: withPeriod[2] ? parseInt(withPeriod[2], 10) : 0 };
  }
  const twentyFourHour = raw.match(/\b(\d{1,2}):(\d{2})\b/);
  if (twentyFourHour) {
    const hour = parseInt(twentyFourHour[1], 10);
    const minute = parseInt(twentyFourHour[2], 10);
    if (hour < 24 && minute < 60) return { hour, minute };
  }
  return null;
}

/**
 * Parses every due/start label the app can receive. Returns null when the
 * value carries no date (empty, "No due date", "Turned in", cron alias, ...).
 */
export function parseDue(
  raw: string | null | undefined,
  now: Date = new Date()
): ParsedDue | null {
  const value = raw?.trim();
  if (!value || EMPTY_DUE_LABEL.test(value)) return null;

  const isoDateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateOnly) {
    const date = new Date(
      parseInt(isoDateOnly[1], 10),
      parseInt(isoDateOnly[2], 10) - 1,
      parseInt(isoDateOnly[3], 10),
      23,
      59,
      0,
      0
    );
    return Number.isNaN(date.getTime()) ? null : { date, hasTime: false };
  }

  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : { date, hasTime: true };
  }

  const lower = value.toLowerCase();
  const time = extractTime(value);
  const atTime = (base: Date): Date => {
    const date = startOfDay(base);
    if (time) date.setHours(time.hour, time.minute, 0, 0);
    else date.setHours(23, 59, 0, 0);
    return date;
  };

  if (/\btoday\b/.test(lower)) {
    return { date: atTime(now), hasTime: time !== null };
  }
  if (/\btomorrow\b/.test(lower)) {
    return { date: atTime(addDays(now, 1)), hasTime: time !== null };
  }
  if (/\byesterday\b/.test(lower)) {
    return { date: atTime(addDays(now, -1)), hasTime: time !== null };
  }

  const monthDay = lower.match(
    /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:,?\s*(\d{4}))?/
  );
  if (monthDay) {
    const month = MONTHS[monthDay[1]];
    const day = parseInt(monthDay[2], 10);
    const explicitYear = monthDay[3] ? parseInt(monthDay[3], 10) : null;
    let candidate = new Date(
      explicitYear ?? now.getFullYear(),
      month,
      day
    );
    if (
      explicitYear === null &&
      candidate.getTime() < now.getTime() - 180 * DAY_MS
    ) {
      candidate = new Date(now.getFullYear() + 1, month, day);
    }
    return { date: atTime(candidate), hasTime: time !== null };
  }

  const weekdayMatch = lower.match(/\b(sun|mon|tue|wed|thu|fri|sat)/);
  if (weekdayMatch) {
    const target = WEEKDAYS[weekdayMatch[1]];
    let delta = (target - now.getDay() + 7) % 7;
    const candidateToday = atTime(now);
    if (delta === 0 && candidateToday.getTime() < now.getTime()) delta = 7;
    return {
      date: atTime(addDays(now, delta)),
      hasTime: time !== null,
    };
  }

  const bareNumber = value.match(/\b(\d{1,2})\b/);
  if (bareNumber) {
    const day = parseInt(bareNumber[1], 10);
    if (day >= 1 && day <= 31) {
      let year = now.getFullYear();
      let month = now.getMonth();
      if (day < now.getDate()) {
        month += 1;
        if (month > 11) {
          month = 0;
          year += 1;
        }
      }
      return { date: atTime(new Date(year, month, day)), hasTime: time !== null };
    }
  }

  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    return { date: parsed, hasTime: true };
  }
  return null;
}

export function dueUrgency(
  parsed: ParsedDue | null,
  now: Date = new Date()
): DueUrgency {
  if (!parsed) return 'none';
  if (parsed.date.getTime() < now.getTime()) return 'overdue';
  const today = startOfDay(now);
  if (isSameDay(parsed.date, today)) return 'today';
  if (isSameDay(parsed.date, addDays(today, 1))) return 'tomorrow';
  const days = Math.round((startOfDay(parsed.date).getTime() - today.getTime()) / DAY_MS);
  return days <= 7 ? 'soon' : 'later';
}

/** Short, glanceable label: "Overdue 2d", "Today", "Tomorrow", "Wed", "Dec 20". */
export function formatDueShort(
  parsed: ParsedDue | null,
  now: Date = new Date()
): string {
  if (!parsed) return '';
  const urgency = dueUrgency(parsed, now);
  if (urgency === 'overdue') {
    const hours = Math.max(
      1,
      Math.round((now.getTime() - parsed.date.getTime()) / (60 * 60 * 1000))
    );
    if (hours < 24) return 'Overdue';
    return `Overdue ${Math.floor(hours / 24)}d`;
  }
  if (urgency === 'today') return 'Today';
  if (urgency === 'tomorrow') return 'Tomorrow';
  if (urgency === 'soon') return formatWeekdayShort(parsed.date);
  return formatMonthDayYear(parsed.date, now);
}

/** Longer label for rows: "Wed, Dec 20 · 11:59 PM". */
export function formatDueAbsolute(parsed: ParsedDue): string {
  const day = parsed.date.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return parsed.hasTime ? `${day} · ${formatTimeOfDay(parsed.date)}` : day;
}

export function formatDueDetail(
  parsed: ParsedDue | null,
  now: Date = new Date()
): string {
  if (!parsed) return '';
  const short = formatDueShort(parsed, now);
  const absolute = formatDueAbsolute(parsed);
  return short && short !== absolute ? `${short} · ${absolute}` : absolute;
}

/** Sorts earliest first; items without a date go last. */
export function compareDue(
  a: string | null | undefined,
  b: string | null | undefined,
  now: Date = new Date()
): number {
  const left = parseDue(a, now);
  const right = parseDue(b, now);
  if (!left && !right) return 0;
  if (!left) return 1;
  if (!right) return -1;
  return left.date.getTime() - right.date.getTime();
}

/** Mirrors the backend's English relative day label. */
export function formatRelativeDayLabel(now: Date, target: Date): string {
  if (isSameDay(now, target)) return 'Today';
  if (isSameDay(addDays(now, 1), target)) return 'Tomorrow';
  if (isSameDay(addDays(now, -1), target)) return 'Yesterday';
  return target.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function splitTimeRange(timeRange: string): [string, string] {
  const parts = timeRange.split(/[–—-]/).map((part) => part.trim());
  return [parts[0] ?? timeRange, parts[1] ?? ''];
}

export function parseClockTime(value: string): number | null {
  const match = value.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!match) return null;
  let hour = parseInt(match[1], 10);
  const minute = match[2] ? parseInt(match[2], 10) : 0;
  const period = match[3]?.toLowerCase();
  if (period === 'pm' && hour !== 12) hour += 12;
  if (period === 'am' && hour === 12) hour = 0;
  if (hour > 23 || minute > 59) return null;
  return hour + minute / 60;
}

export function parseTimeRange(
  timeRange: string
): TimeRangeLayout | null {
  if (/all[-\s]?day/i.test(timeRange)) return null;
  const [startLabel, endLabel] = splitTimeRange(timeRange);
  const start = parseClockTime(startLabel);
  if (start === null) return null;
  const end = parseClockTime(endLabel);
  const duration =
    end === null ? 1 : end <= start ? end + 24 - start : end - start;
  return {
    startHour: start,
    durationHours: Math.min(12, Math.max(0.25, duration)),
  };
}

export function isAllDayRange(timeRange: string): boolean {
  return /all[-\s]?day/i.test(timeRange);
}

/**
 * Expands a cron expression or an @alias into concrete occurrences inside a
 * range. Used by the calendar so a recurring reminder is not drawn as a single
 * fake event stacked on today.
 */
export function expandRecurrence(options: {
  start: Date;
  expr?: string;
  rangeStart: Date;
  rangeEnd: Date;
  limit?: number;
}): Date[] {
  const { start, expr, rangeStart, rangeEnd, limit = 60 } = options;
  const inRange = (date: Date) =>
    date.getTime() >= rangeStart.getTime() &&
    date.getTime() <= rangeEnd.getTime();

  const normalized = expr?.trim().toLowerCase() ?? '';
  if (!normalized) {
    return inRange(start) ? [start] : [];
  }

  const every = normalized.match(/^@every\s+(\d+)\s*(m|min|h|hour|d|day)$/);
  if (every) {
    const amount = parseInt(every[1], 10);
    const unitMs = every[2].startsWith('m')
      ? 60 * 1000
      : every[2].startsWith('h')
        ? 60 * 60 * 1000
        : DAY_MS;
    const step = Math.max(amount * unitMs, 60 * 1000);
    const occurrences: Date[] = [];
    let cursor = start.getTime();
    while (cursor <= rangeEnd.getTime() && occurrences.length < limit) {
      if (cursor >= rangeStart.getTime()) occurrences.push(new Date(cursor));
      cursor += step;
    }
    return occurrences;
  }

  const cron = CRON_ALIASES[normalized] ?? normalized;
  const fields = cron.split(/\s+/);
  if (fields.length !== 5) {
    return inRange(start) ? [start] : [];
  }
  const [minuteField, hourField, domField, monthField, dowField] = fields;

  const occurrences: Date[] = [];
  const first = new Date(Math.max(start.getTime(), rangeStart.getTime()));
  first.setSeconds(0, 0);

  for (
    let day = startOfDay(first);
    day.getTime() <= rangeEnd.getTime();
    day = addDays(day, 1)
  ) {
    const domMatch = matchCronField(domField, day.getDate(), 1, 31);
    const dowMatch =
      matchCronField(dowField, day.getDay(), 0, 6) ||
      (day.getDay() === 0 && matchCronField(dowField, 7, 0, 7));
    const domRestricted = domField !== '*';
    const dowRestricted = dowField !== '*';
    const dayMatches =
      domRestricted && dowRestricted
        ? domMatch || dowMatch
        : domMatch && dowMatch;
    if (
      !dayMatches ||
      !matchCronField(monthField, day.getMonth() + 1, 1, 12)
    ) {
      continue;
    }
    for (let hour = 0; hour < 24; hour += 1) {
      if (!matchCronField(hourField, hour, 0, 23)) continue;
      for (let minute = 0; minute < 60; minute += 1) {
        if (!matchCronField(minuteField, minute, 0, 59)) continue;
        const occurrence = new Date(
          day.getFullYear(),
          day.getMonth(),
          day.getDate(),
          hour,
          minute
        );
        if (occurrence.getTime() < first.getTime()) continue;
        if (occurrence.getTime() > rangeEnd.getTime()) return occurrences;
        occurrences.push(occurrence);
        if (occurrences.length >= limit) return occurrences;
      }
    }
  }
  return occurrences;
}

const CRON_ALIASES: Record<string, string> = {
  '@hourly': '0 * * * *',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@weekly': '0 0 * * 0',
  '@monthly': '0 0 1 * *',
  '@weekdays': '0 0 * * 1-5',
  '@weekends': '0 0 * * 6,0',
};

function matchCronField(
  field: string,
  value: number,
  min: number,
  max: number
): boolean {
  for (const part of field.split(',')) {
    const [rangePart, stepPart] = part.split('/');
    const step = stepPart ? parseInt(stepPart, 10) : 1;
    if (!Number.isFinite(step) || step < 1) continue;
    let low = min;
    let high = max;
    if (rangePart !== '*') {
      const bounds = rangePart.split('-');
      low = parseInt(bounds[0], 10);
      high = bounds[1] !== undefined ? parseInt(bounds[1], 10) : low;
      if (!Number.isFinite(low) || !Number.isFinite(high)) continue;
    }
    if (value >= low && value <= high && (value - low) % step === 0) {
      return true;
    }
  }
  return false;
}
