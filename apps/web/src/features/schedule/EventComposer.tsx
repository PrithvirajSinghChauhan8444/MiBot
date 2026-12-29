import React, { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Checkbox';
import type { CalendarColorName } from '../../types/memory';
import { CALENDAR_COLORS, CALENDAR_COLOR_ORDER } from '../../lib/calendarColors';
import {
  combineDateAndTime,
  formatRelativeDayLabel,
  formatTimeOfDay,
  isSameDay,
  toDateInputValue,
  toTimeInputValue,
} from '../../lib/datetime';

export interface EventComposerInput {
  title: string;
  startIso: string;
  recurrence?: string;
  dayLabel: string;
  timeRange: string;
  color: CalendarColorName;
  location?: string;
  allDay: boolean;
}

interface EventComposerProps {
  defaultDate?: Date;
  /** Optional decimal hour (e.g. 14.5 = 2:30 PM) to pre-fill start and +1h end. */
  defaultStartHour?: number;
  onCreate: (input: EventComposerInput) => void;
  onCancel?: () => void;
  submitLabel?: string;
  className?: string;
  autoFocusTitle?: boolean;
}

const RECURRENCE_OPTIONS = [
 { value: '', label: 'Once' },
 { value: '@daily', label: 'Every day' },
 { value: '@weekly', label: 'Every week' },
 { value: '@monthly', label: 'Every month' },
];

function defaultStart(date: Date, defaultStartHour?: number): Date {
  const now = new Date();
  const base = new Date(date);
  if (defaultStartHour !== undefined) {
    const clamped = Math.max(0, Math.min(23.5, defaultStartHour));
    const hour = Math.floor(clamped);
    const minute = Math.round((clamped - hour) * 60);
    base.setHours(hour, minute, 0, 0);
    return base;
  }
  if (!isSameDay(base, now)) {
    base.setHours(9, 0, 0, 0);
    return base;
  }
  const next = new Date(now.getTime() + 60 * 60 * 1000);
  next.setMinutes(0, 0, 0);
  return next;
}

/** Shared event form used by the agenda, calendar widget and schedule view. */
export const EventComposer: React.FC<EventComposerProps> = ({
  defaultDate = new Date(),
  defaultStartHour,
  onCreate,
  onCancel,
  submitLabel = 'Add event',
  className = '',
  autoFocusTitle = false,
}) => {
  const initialStart = defaultStart(defaultDate, defaultStartHour);
  const initialEnd = new Date(initialStart.getTime() + 60 * 60 * 1000);
  const [title, setTitle] = useState('');
  const [dateValue, setDateValue] = useState(toDateInputValue(initialStart));
  const [startTime, setStartTime] = useState(toTimeInputValue(initialStart));
  const [endTime, setEndTime] = useState(
    isSameDay(initialStart, initialEnd) ? toTimeInputValue(initialEnd) : '23:59'
  );
  const [allDay, setAllDay] = useState(false);
  const [recurrence, setRecurrence] = useState('');
  const [color, setColor] = useState<CalendarColorName>('green');
  const [location, setLocation] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setError(null);

    const start = combineDateAndTime(
      dateValue,
      allDay ? '23:59' : startTime
    );
    const end = combineDateAndTime(dateValue, allDay ? '23:59' : endTime);
    if (!start || !end) {
      setError('Choose a valid date and time.');
      return;
    }
    if (!allDay && end.getTime() <= start.getTime()) {
      setError('End time must be after the start time.');
      return;
    }
    if (!recurrence && start.getTime() <= Date.now()) {
      setError('Choose a time in the future (or make it recurring).');
      return;
    }

    onCreate({
      title: title.trim(),
      startIso: start.toISOString(),
      recurrence: recurrence || undefined,
      dayLabel: formatRelativeDayLabel(new Date(), start),
      timeRange: allDay
        ? 'All day'
        : `${formatTimeOfDay(start)} – ${formatTimeOfDay(end)}`,
      color,
      location: location.trim() || undefined,
      allDay,
    });
    setTitle('');
    setLocation('');
  };

  return (
    <form
      onSubmit={handleSubmit}
      aria-label="New event"
      className={`space-y-2 rounded-2xl border border-[var(--route-accent-border)] bg-[var(--route-accent-wash)] p-3 ${className}`}
    >
      <input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Event title"
        aria-label="Event title"
        autoFocus={autoFocusTitle}
        className="h-8 w-full rounded-xl border border-[var(--route-accent-border)] bg-surface px-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-[var(--route-accent)] focus:outline-none"
      />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1.3fr_1fr_1fr]">
        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-ink-muted">
            Date
          </span>
          <input
            type="date"
            value={dateValue}
            onChange={(e) => setDateValue(e.target.value)}
            className="h-8 w-full rounded-xl border border-[var(--route-accent-border)] bg-surface px-2 text-[14px] text-ink focus:border-[var(--route-accent)] focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-ink-muted">
            Start
          </span>
          <input
            type="time"
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
            disabled={allDay}
            className="h-8 w-full rounded-xl border border-[var(--route-accent-border)] bg-surface px-2 text-[14px] tabular-nums text-ink focus:border-[var(--route-accent)] focus:outline-none disabled:opacity-50"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-ink-muted">
            End
          </span>
          <input
            type="time"
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
            disabled={allDay}
            className="h-8 w-full rounded-xl border border-[var(--route-accent-border)] bg-surface px-2 text-[14px] tabular-nums text-ink focus:border-[var(--route-accent)] focus:outline-none disabled:opacity-50"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ink-secondary">
          <Checkbox
            checked={allDay}
            onChange={() => setAllDay((prev) => !prev)}
            label="All day event"
            checkClassName="h-2.5 w-2.5"
            className={`flex h-3.5 w-3.5 items-center justify-center rounded border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${
              allDay
                ? 'border-[var(--route-accent)] bg-[var(--route-accent)] text-white'
                : 'border-line-strong bg-surface hover:border-[var(--route-accent)]'
            }`}
          />
          All day
        </label>
        <label className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ink-secondary">
          Repeat
          <select
            value={recurrence}
            onChange={(e) => setRecurrence(e.target.value)}
            className="h-7 rounded-lg border border-[var(--route-accent-border)] bg-surface px-1.5 text-[14px] text-ink focus:border-[var(--route-accent)] focus:outline-none"
          >
 {RECURRENCE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
 {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <input
        type="text"
        value={location}
        onChange={(e) => setLocation(e.target.value)}
        placeholder="Location or link (optional)"
        aria-label="Event location"
        className="h-8 w-full rounded-xl border border-[var(--route-accent-border)] bg-surface px-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-[var(--route-accent)] focus:outline-none"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-[13px] font-medium text-ink-muted">Color</span>
 {CALENDAR_COLOR_ORDER.map((id) => {
            const active = color === id;
            const token = CALENDAR_COLORS[id];
            return (
              <button
                key={id}
                type="button"
                onClick={() => setColor(id)}
                aria-label={token.label}
                aria-pressed={active}
                title={token.label}
                className={`me2-pressable inline-flex h-6 w-6 items-center justify-center rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${
                  active ? 'me2-check-pop ring-2 ring-[var(--route-accent)] ring-offset-1' : 'hover:scale-110'
                }`}
              >
                <span
                  data-event-color={id}
                  className={`h-4 w-4 rounded-full ${token.dot}`}
                />
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {onCancel && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onCancel}
              className="me2-sched-ghost-btn"
            >
              Cancel
            </Button>
          )}
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={!title.trim()}
            className="me2-sched-primary-btn h-9 rounded-full px-4 text-[12.5px] font-semibold"
          >
            {submitLabel}
          </Button>
        </div>
      </div>

 {error && (
        <p role="alert" className="text-[14px] font-medium text-rose-ink">
 {error}
        </p>
      )}
    </form>
  );
};
