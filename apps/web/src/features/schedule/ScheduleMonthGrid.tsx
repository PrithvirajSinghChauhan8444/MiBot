import React from 'react';
import { formatWeekdayShort } from '../../lib/datetime';
import type { MonthCell, PositionedEvent } from '../daily/calendarModel';

interface ScheduleMonthGridProps {
  cells: MonthCell[];
  selectedEventId?: string;
  onSelectDay: (date: Date) => void;
  onSelectEvent: (event: PositionedEvent) => void;
}

function eventTimeLabel(event: PositionedEvent): string {
  if (event.allDay) return 'All day';
  const [start, end] = event.timeRange.split(/[–—-]/).map((s) => s.trim());
  return start ? `${start}${end ? ` – ${end}` : ''}` : 'Timed';
}

export const ScheduleMonthGrid: React.FC<ScheduleMonthGridProps> = ({
  cells,
  selectedEventId,
  onSelectDay,
  onSelectEvent,
}) => {
  const weekdays = cells.slice(0, 7).map((cell) => cell.date);

  return (
    <section
      aria-label="Month calendar"
      className="me2-sched-card me2-sched-card--calendar flex min-h-0 flex-1 flex-col overflow-hidden p-4"
    >
      <div className="grid shrink-0 grid-cols-7 gap-1.5 pb-2 text-center text-[12px] font-semibold text-ink-muted">
        {weekdays.map((date) => (
          <span key={date.toISOString()}>
            {formatWeekdayShort(date)}
          </span>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-7 gap-1.5">
        {cells.map((cell) => (
          <div
            key={cell.date.toISOString()}
            className={`flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border p-1.5 ${
              cell.isToday
                ? 'border-[var(--route-accent-border-strong)] bg-[var(--sched-item-hover)]'
                : cell.isSelected
                  ? 'border-[var(--route-accent-border)] bg-[var(--sched-item-hover)]'
                  : 'border-transparent bg-[var(--sched-item)]'
            } ${cell.inMonth ? '' : 'opacity-45'}`}
          >
            <button
              type="button"
              onClick={() => onSelectDay(cell.date)}
              aria-current={cell.isToday ? 'date' : undefined}
              aria-label={`Open ${cell.date.toLocaleDateString(undefined, {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
              })}`}
              className={`me2-sched-cal-cell inline-flex h-7 w-7 shrink-0 items-center justify-center self-start rounded-full text-[16px] font-bold tabular-nums cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${
                cell.isSelected
                  ? 'me2-sched-inverse'
                  : cell.isToday
                    ? 'me2-sched-today'
                    : 'text-ink hover:bg-[var(--sched-item-hover)]'
              }`}
            >
              {cell.date.getDate()}
            </button>

            <div className="me2-scroll mt-1 min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain pr-0.5">
              {cell.events.map((event) => {
                return (
                  <button
                    key={event.id}
                    type="button"
                    onClick={() => onSelectEvent(event)}
                    data-event-color={event.color}
                    aria-label={`${event.title} · ${eventTimeLabel(event)}`}
                    className={`block w-full truncate rounded-md px-1.5 py-1 text-left text-[11px] font-semibold cursor-pointer ${
                      selectedEventId === event.id
                        ? 'ring-1 ring-[var(--route-accent)]'
                        : ''
                    }`}
                  >
                    <span className="block truncate opacity-75">
                      {eventTimeLabel(event)}
                    </span>
                    <span className="block truncate">{event.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
