import React from 'react';
import { CalendarDays, Clock, MapPin, Plus } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { CALENDAR_COLORS } from '../../lib/calendarColors';
import {
  formatMonthDayYear,
  formatTimeOfDay,
  splitTimeRange,
} from '../../lib/datetime';
import type { PositionedEvent } from './calendarModel';

interface CalendarDayListProps {
  date: Date;
  now: Date;
  entries: PositionedEvent[];
  selectedEventId?: string;
  onSelectEvent: (event: PositionedEvent) => void;
  onAdd: () => void;
}

export const CalendarDayList: React.FC<CalendarDayListProps> = ({
  date,
  now,
  entries,
  selectedEventId,
  onSelectEvent,
  onAdd,
}) => {
  const isToday =
    date.toDateString() === now.toDateString() && date.getFullYear() === now.getFullYear();
  const allDay = entries.filter((entry) => entry.allDay);
  const timed = entries.filter((entry) => !entry.allDay);

  return (
    <div className="me2-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-3">
      <div className="flex items-end justify-between gap-2">
        <div>
          <h3 className="text-[17px] font-bold tracking-tight text-ink">
 {date.toLocaleDateString(undefined, {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            })}
          </h3>
          <p className="mt-0.5 text-[14px] font-medium text-ink-muted">
 {isToday ? 'Today · ' : ''}
 {entries.length} {entries.length === 1 ? 'item' : 'items'} scheduled
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={onAdd}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Event
        </Button>
      </div>

 {entries.length === 0 ? (
        <div className="mt-3 flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--route-accent-border)] bg-surface-card px-4 py-7 text-center">
          <CalendarDays className="h-5 w-5 text-ink-muted" aria-hidden="true" />
          <p className="mt-2 text-[15px] font-semibold text-ink">
            Nothing scheduled
          </p>
          <p className="mt-0.5 text-[14px] text-ink-muted">
            Keep the day open or add a plan.
          </p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={onAdd}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add event
          </Button>
        </div>
      ) : (
        <div className="mt-3 space-y-1.5">
 {allDay.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pb-1">
 {allDay.map((event) => {
                const token = CALENDAR_COLORS[event.color];
                return (
                  <button
                    key={event.id}
                    type="button"
                    onClick={() => onSelectEvent(event)}
                    className={`me2-pressable-soft inline-flex max-w-full items-center gap-1 truncate rounded-full px-2.5 py-1 text-[14px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${token.surface} ${token.ink} ${
                      selectedEventId === event.id
                        ? 'ring-1 ring-[var(--route-accent)]'
                        : ''
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${token.dot}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{event.title}</span>
                    <span className="shrink-0 opacity-70">· All day</span>
                  </button>
                );
              })}
            </div>
          )}

 {timed.map((event) => {
            const token = CALENDAR_COLORS[event.color];
            const [start, end] = splitTimeRange(event.timeRange);
            return (
              <div
                key={event.id}
                className="grid grid-cols-[46px_1fr] items-start gap-2.5"
              >
                <div className="pt-1 text-right">
                  <div className="text-[13px] font-semibold tabular-nums text-ink-secondary">
 {start || formatTimeOfDay(event.occurrenceStart)}
                  </div>
 {end && (
                    <div className="text-[13px] tabular-nums text-ink-muted">
 {end}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onSelectEvent(event)}
                  aria-label={`${event.title}, ${event.timeRange}`}
                  className={`me2-pressable-soft group relative rounded-[12px] px-2.5 py-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${token.surface} ${token.ink} ${
                    selectedEventId === event.id ? 'ring-1 ring-[var(--route-accent)]' : ''
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${token.dot}`}
                      aria-hidden="true"
                    />
                    <span className="text-[13px] font-semibold uppercase tracking-[0.04em] opacity-80">
 {event.recurrence
                        ? 'Recurring'
                        : event.kind === 'alarm'
                          ? 'Alarm'
                          : event.continuesBefore
                            ? 'Continues'
                            : 'Event'}
                    </span>
                  </span>
                  <span className="mt-1 block text-[15px] font-semibold leading-snug">
 {event.title}
                  </span>
 {event.location && (
                    <span className="mt-1 flex items-center gap-1 text-[13px] font-medium opacity-75">
                      <MapPin className="h-2.5 w-2.5" aria-hidden="true" />
                      <span className="truncate">{event.location}</span>
                    </span>
                  )}
                  <span className="mt-1 flex items-center gap-1 text-[13px] opacity-75">
                    <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                    <span className="truncate">
 {event.calendarName} · {formatMonthDayYear(date, now)}
                    </span>
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
