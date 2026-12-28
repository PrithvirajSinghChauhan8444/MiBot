import React, { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { CALENDAR_COLORS } from '../../lib/calendarColors';
import { isSameDay, startOfWeek } from '../../lib/datetime';
import type { MonthCell } from '../daily/calendarModel';

const WEEKDAY_INITIALS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

interface ScheduleMiniMonthProps {
  anchorDate: Date;
  cells: MonthCell[];
  highlightWeek: boolean;
  onSelectDay: (date: Date) => void;
  onShiftMonth: (delta: number) => void;
}

export const ScheduleMiniMonth: React.FC<ScheduleMiniMonthProps> = ({
  anchorDate,
  cells,
  highlightWeek,
  onSelectDay,
  onShiftMonth,
}) => {
  const activeWeekStart = useMemo(() => startOfWeek(anchorDate), [anchorDate]);

  const monthEventCount = useMemo(
    () =>
      cells
        .filter((cell) => cell.inMonth)
        .reduce((sum, cell) => sum + cell.events.length, 0),
    [cells]
  );

  const monthLabel = anchorDate.toLocaleDateString(undefined, {
    month: 'short',
    year: 'numeric',
  });

  const rows = useMemo(() => {
    const chunked: MonthCell[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      chunked.push(cells.slice(i, i + 7));
    }
    return chunked;
  }, [cells]);

  return (
    <section
      aria-label="Month navigator"
      className="me2-surface-card shrink-0 rounded-2xl border px-3 py-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h2 className="text-[13px] font-bold tracking-tight text-ink">
            {monthLabel}
          </h2>
          <span className="text-[11px] font-medium tabular-nums text-ink-muted">
            {monthEventCount} {monthEventCount === 1 ? 'event' : 'events'}
          </span>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onShiftMonth(-1)}
            aria-label="Previous month"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onShiftMonth(1)}
            aria-label="Next month"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
          >
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-7 text-center">
        {WEEKDAY_INITIALS.map((label, idx) => (
          <span
            key={idx}
            className="pb-1 text-[10px] font-semibold tracking-wider text-ink-faint"
          >
            {label}
          </span>
        ))}
      </div>

      <div className="space-y-0.5">
        {rows.map((week) => {
          const isCurrentWeekBand =
            highlightWeek &&
            week.some((cell) =>
              isSameDay(startOfWeek(cell.date), activeWeekStart)
            );

          return (
            <div
              key={week[0]?.date.toISOString()}
              className={`grid grid-cols-7 rounded-lg transition-[background-color,box-shadow] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isCurrentWeekBand
                  ? 'bg-[var(--route-accent-wash-strong)] ring-1 ring-[var(--route-accent-border)]'
                  : 'hover:bg-surface-hover'
              }`}
            >
              {week.map((cell) => {
                const uniqueColors = Array.from(
                  new Set(cell.events.map((ev) => ev.color))
                ).slice(0, 3);

                return (
                  <button
                    key={cell.date.toISOString()}
                    type="button"
                    onClick={() => onSelectDay(cell.date)}
                    aria-current={cell.isToday ? 'date' : undefined}
                    aria-label={cell.date.toLocaleDateString(undefined, {
                      weekday: 'long',
                      month: 'long',
                      day: 'numeric',
                    })}
                    className={`me2-schedule-hover-cell group relative flex h-7 flex-col items-center justify-center rounded-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] active:scale-[0.97] ${
                      cell.isToday
                        ? 'bg-[var(--route-accent)] text-white font-bold shadow-[0_1px_6px_rgba(var(--route-accent-rgb),0.4)] hover:brightness-110'
                        : cell.isSelected
                          ? 'bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)] font-semibold hover:brightness-105'
                          : cell.inMonth
                            ? 'text-ink hover:bg-surface-muted hover:scale-[1.06]'
                            : 'text-ink-faint hover:bg-surface-hover hover:scale-[1.06]'
                    }`}
                  >
                    <span className="text-[11px] leading-none tabular-nums">
                      {cell.date.getDate()}
                    </span>

                    {uniqueColors.length > 0 && (
                      <span
                        className="mt-[2px] flex items-center gap-[2px]"
                        aria-hidden="true"
                      >
                        {uniqueColors.map((color) => (
                          <span
                            key={color}
                            className={`h-[3px] w-[3px] rounded-full ${
                              cell.isToday
                                ? 'bg-white/90'
                                : CALENDAR_COLORS[color].dot
                            }`}
                          />
                        ))}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
};
