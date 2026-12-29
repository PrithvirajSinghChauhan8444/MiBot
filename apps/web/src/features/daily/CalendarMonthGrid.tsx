import React from 'react';
import { CALENDAR_COLORS } from '../../lib/calendarColors';
import { formatWeekdayShort } from '../../lib/datetime';
import type { MonthCell, PositionedEvent } from './calendarModel';

interface CalendarMonthGridProps {
  cells: MonthCell[];
  selectedEventId?: string;
  onSelectDay: (date: Date) => void;
  onSelectEvent: (event: PositionedEvent) => void;
}

export const CalendarMonthGrid: React.FC<CalendarMonthGridProps> = ({
  cells,
  selectedEventId,
  onSelectDay,
  onSelectEvent,
}) => {
  const weekdays = cells.slice(0, 7).map((cell) => cell.date);

  return (
    <div className="flex min-h-0 flex-1 flex-col px-3 pt-2 pb-3">
      <div className="grid shrink-0 grid-cols-7 pb-1 text-center text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
 {weekdays.map((date) => (
          <span key={date.toISOString()}>{formatWeekdayShort(date)}</span>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-7 gap-1">
 {cells.map((cell) => {
          const overflow = Math.max(0, cell.events.length - 2);
          return (
            <div
              key={cell.date.toISOString()}
              className={`flex min-h-[48px] flex-col overflow-hidden rounded-[8px] border p-1 transition-colors ${
                cell.isToday
                  ? 'border-[var(--route-accent-border-strong)] bg-[var(--route-accent-soft)]'
                  : cell.isSelected
                    ? 'border-[var(--route-accent-border)] bg-[var(--route-accent-wash-strong)]'
                    : cell.inMonth
                      ? 'border-line-subtle bg-surface-card'
                      : 'border-line-subtle bg-surface-subtle opacity-55'
              }`}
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
                className={`me2-pressable flex h-5 w-5 shrink-0 items-center justify-center self-start rounded-full text-[13px] font-semibold tabular-nums cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${
                  cell.isToday
                    ? 'bg-[var(--route-accent)] text-white'
                    : cell.isSelected
                      ? 'bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)]'
                      : cell.inMonth
                        ? 'text-ink-secondary hover:bg-surface-muted'
                        : 'text-ink-secondary'
                }`}
              >
 {cell.date.getDate()}
              </button>

              <div className="mt-0.5 min-w-0 space-y-0.5">
 {cell.events.slice(0, 2).map((event) => {
                  const token = CALENDAR_COLORS[event.color];
                  return (
                    <button
                      key={event.id}
                      type="button"
                      onClick={() => onSelectEvent(event)}
                      title={`${event.title} · ${
                        event.allDay ? 'All day' : event.timeRange
                      }`}
                      className={`me2-pressable-soft block w-full truncate rounded-[4px] px-1 py-[1px] text-left text-[13px] font-semibold leading-[1.35] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${token.surface} ${token.ink} ${
                        selectedEventId === event.id
                          ? 'ring-1 ring-[var(--route-accent)]'
                          : ''
                      }`}
                    >
 {event.title}
                    </button>
                  );
                })}
 {overflow > 0 && (
                  <button
                    type="button"
                    onClick={() => onSelectDay(cell.date)}
                    className="me2-pressable block w-full pl-1 text-left text-[13px] font-semibold text-ink-muted hover:text-[var(--route-accent)] cursor-pointer"
                  >
                    +{overflow} more
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
