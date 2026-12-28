import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Plus,
} from 'lucide-react';
import { CALENDAR_COLORS } from '../../lib/calendarColors';
import { formatWeekdayShort, isSameDay, startOfWeek } from '../../lib/datetime';
import type { MonthCell, PositionedEvent } from '../daily/calendarModel';
import type { DayItemMarkers } from './scheduleHelpers';
import { getDayMarkersForDate, getIsoWeekNumber } from './scheduleHelpers';

interface ScheduleInteractiveCalendarProps {
  anchorDate: Date;
  cells: MonthCell[];
  markersMap: Map<string, DayItemMarkers>;
  expanded: boolean;
  selectedEventId?: string;
  onToggleExpand: () => void;
  onSelectDay: (date: Date) => void;
  onOpenDayView: (date: Date) => void;
  onShiftMonth: (delta: number) => void;
  onSelectEvent: (event: PositionedEvent) => void;
  onCreateAtDate: (date: Date) => void;
}

const PEEK_WIDTH = 264;
const PEEK_HEIGHT = 104;

function peekPosition(bounds: DOMRect) {
  const left = Math.min(
    Math.max(8, bounds.left),
    window.innerWidth - PEEK_WIDTH - 8
  );
  const top =
    bounds.bottom + PEEK_HEIGHT + 8 <= window.innerHeight
      ? bounds.bottom + 8
      : Math.max(8, bounds.top - PEEK_HEIGHT - 8);
  return { x: left, y: top };
}

export const ScheduleInteractiveCalendar: React.FC<
  ScheduleInteractiveCalendarProps
> = ({
  anchorDate,
  cells,
  markersMap,
  expanded,
  selectedEventId,
  onToggleExpand,
  onSelectDay,
  onOpenDayView,
  onShiftMonth,
  onSelectEvent,
  onCreateAtDate,
}) => {
  const hoverTimer = useRef<ReturnType<typeof window.setTimeout> | null>(null);
  const [hoveredEvent, setHoveredEvent] = useState<{
    event: PositionedEvent;
    x: number;
    y: number;
  } | null>(null);

  const activeWeekStart = useMemo(() => startOfWeek(anchorDate), [anchorDate]);

  const weekdays = useMemo(
    () => cells.slice(0, 7).map((cell) => cell.date),
    [cells]
  );

  const rows = useMemo(() => {
    const chunked: { weekNum: number; days: MonthCell[] }[] = [];
    for (let i = 0; i < cells.length; i += 7) {
      const slice = cells.slice(i, i + 7);
      const refDay = slice[3]?.date ?? slice[0]?.date;
      chunked.push({
        weekNum: refDay ? getIsoWeekNumber(refDay) : 1,
        days: slice,
      });
    }
    return chunked;
  }, [cells]);

  const monthLabel = anchorDate.toLocaleDateString(undefined, {
    month: expanded ? 'long' : 'short',
    year: 'numeric',
  });
  const monthEventTotal = useMemo(
    () =>
      cells
        .filter((c) => c.inMonth)
        .reduce((sum, c) => sum + c.events.length, 0),
    [cells]
  );

  return (
    <section
      aria-label="Interactive calendar"
      className="me2-surface-card relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line"
    >
      {/* Minimal monochrome header with Expand/Compact toggle */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line-subtle px-3.5 py-2.5">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="truncate font-display text-[15px] font-bold tracking-tight text-ink">
            {monthLabel}
          </h2>
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-muted">
            {monthEventTotal} {monthEventTotal === 1 ? 'event' : 'events'}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <div className="flex items-center rounded-lg border border-line bg-surface-subtle p-0.5">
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

          <button
            type="button"
            onClick={onToggleExpand}
            aria-expanded={expanded}
            title={
              expanded
                ? 'Collapse calendar for more space (C)'
                : 'Expand calendar to view marked events (C)'
            }
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-2 text-[11.5px] font-semibold text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-hover hover:text-ink cursor-pointer"
          >
            {expanded ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Compact</span>
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Expand</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Weekday headers */}
      <div
        className={`grid shrink-0 grid-cols-[repeat(7,minmax(0,1fr))_26px] gap-1 px-2.5 pt-2 pb-1 text-center ${
          expanded ? 'border-b border-line-subtle bg-surface-subtle' : ''
        }`}
      >
        {weekdays.map((date) => (
          <span
            key={date.toISOString()}
            className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted"
          >
            {expanded
              ? formatWeekdayShort(date)
              : formatWeekdayShort(date).slice(0, 2)}
          </span>
        ))}
        <span className="sr-only">Week</span>
      </div>

      {/* COMPACT MODE: Clean space-saving dot calendar */}
      {!expanded ? (
        <div
          key="compact-grid"
          className="me2-schedule-calendar-compact flex min-h-0 flex-1 flex-col justify-between gap-0.5 px-2.5 pt-0.5 pb-2.5"
        >
          {rows.map((row) => {
            const isActiveWeek = row.days.some((c) =>
              isSameDay(startOfWeek(c.date), activeWeekStart)
            );
            return (
              <div
                key={row.days[0]?.date.toISOString()}
                className={`grid grid-cols-[repeat(7,minmax(0,1fr))_26px] items-center gap-0.5 rounded-lg transition-[background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isActiveWeek
                    ? 'bg-surface-muted/75'
                    : 'hover:bg-surface-muted/40'
                }`}
              >
                {row.days.map((cell) => {
                  const markers = getDayMarkersForDate(markersMap, cell.date);
                  const eventDots = Array.from(
                    new Set(cell.events.map((ev) => ev.color))
                  ).slice(0, 3);
                  const hasDue =
                    (markers?.tasks.length ?? 0) > 0 ||
                    (markers?.assignments.length ?? 0) > 0;

                  return (
                    <button
                      key={cell.date.toISOString()}
                      type="button"
                      onClick={() => onSelectDay(cell.date)}
                      onDoubleClick={() => onToggleExpand()}
                      aria-current={cell.isToday ? 'date' : undefined}
                      aria-pressed={cell.isSelected}
                      title={`${cell.date.toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                      })}${
                        cell.events.length > 0
                          ? ` · ${cell.events.map((e) => e.title).join(', ')}`
                          : ''
                      }`}
                      className={`me2-schedule-hover-cell flex h-7 flex-col items-center justify-center rounded-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] active:scale-[0.97] ${
                        cell.isToday
                          ? 'bg-[var(--route-accent)] text-white font-bold hover:brightness-110'
                          : cell.isSelected
                            ? 'bg-surface text-ink font-bold ring-1 ring-line-strong hover:bg-surface-hover'
                            : cell.inMonth
                              ? 'text-ink hover:bg-surface-hover hover:scale-[1.06]'
                              : 'text-ink-faint hover:bg-surface-hover hover:text-ink-secondary hover:scale-[1.06]'
                      }`}
                    >
                      <span className="text-[11.5px] leading-none tabular-nums">
                        {cell.date.getDate()}
                      </span>
                      {(eventDots.length > 0 || hasDue) && (
                        <span
                          className="mt-[2px] flex items-center gap-[2px]"
                          aria-hidden="true"
                        >
                          {eventDots.map((color) => (
                            <span
                              key={color}
                              className={`h-[3.5px] w-[3.5px] rounded-full ${
                                cell.isToday
                                  ? 'bg-white/90'
                                  : CALENDAR_COLORS[color].dot
                              }`}
                            />
                          ))}
                          {eventDots.length === 0 && hasDue && (
                            <span
                              className={`h-[3.5px] w-[3.5px] rounded-full ${
                                cell.isToday ? 'bg-white/80' : 'bg-ink-muted'
                              }`}
                            />
                          )}
                        </span>
                      )}
                    </button>
                  );
                })}
                <span className="text-center font-mono text-[9.5px] font-medium tabular-nums text-ink-faint">
                  W{String(row.weekNum).padStart(2, '0')}
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        /* EXPANDED MODE: Spacious 7x6 Interactive Calendar with readable marked events */
        <div
          key="expanded-grid"
          className="me2-schedule-calendar-expand flex min-h-0 flex-1 flex-col gap-1 p-2.5"
        >
          {rows.map((row) => (
            <div
              key={row.days[0]?.date.toISOString()}
              className="grid min-h-0 flex-1 grid-cols-[repeat(7,minmax(0,1fr))_26px] gap-1"
            >
              {row.days.map((cell) => {
                const markers = getDayMarkersForDate(markersMap, cell.date);
                const taskCount = markers?.tasks.length ?? 0;
                const courseCount = markers?.assignments.length ?? 0;
                const maxEventChips =
                  courseCount > 0 && cell.events.length <= 1 ? 1 : 2;
                const shownEvents = cell.events.slice(0, maxEventChips);
                const hiddenEventCount = Math.max(
                  0,
                  cell.events.length - shownEvents.length
                );
                const shownAssignment =
                  shownEvents.length < 2 && courseCount > 0
                    ? markers?.assignments[0]
                    : undefined;

                return (
                  <div
                    key={cell.date.toISOString()}
                    onClick={() => onSelectDay(cell.date)}
                    onDoubleClick={() => onOpenDayView(cell.date)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectDay(cell.date);
                      }
                    }}
                    aria-current={cell.isToday ? 'date' : undefined}
                    aria-pressed={cell.isSelected}
                    className={`me2-schedule-hover-cell group relative flex min-h-0 flex-col overflow-hidden rounded-xl border p-1.5 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${
                      cell.isToday
                        ? 'border-[var(--route-accent)] bg-[var(--route-accent-wash-strong)] hover:shadow-[0_4px_14px_-6px_rgba(var(--route-accent-rgb),0.35)]'
                        : cell.isSelected
                          ? 'border-line-strong bg-surface-muted/60 ring-1 ring-line-strong hover:bg-surface-hover'
                          : cell.inMonth
                            ? 'border-line-subtle bg-surface-subtle hover:border-line-strong hover:bg-surface-hover hover:shadow-[0_4px_14px_-6px_rgba(0,0,0,0.22)]'
                            : 'border-transparent bg-surface-inset/45 opacity-45 hover:border-line-subtle hover:bg-surface-hover/50 hover:opacity-80'
                    }`}
                  >
                    <div className="flex shrink-0 items-center justify-between gap-1">
                      <span
                        className={`font-display inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[12px] font-bold tabular-nums ${
                          cell.isToday
                            ? 'bg-[var(--route-accent)] text-white'
                            : cell.isSelected
                              ? 'bg-surface-muted text-ink'
                              : cell.inMonth
                                ? 'text-ink'
                                : 'text-ink-faint'
                        }`}
                      >
                        {cell.date.getDate()}
                      </span>

                      <div className="flex items-center gap-1">
                        {taskCount > 0 && (
                          <span
                            title={`${taskCount} ${taskCount === 1 ? 'task' : 'tasks'} due`}
                            className="h-1.5 w-1.5 rounded-full bg-emerald-dot"
                          />
                        )}
                        {courseCount > 0 && (
                          <span
                            title={`${courseCount} Classroom ${courseCount === 1 ? 'item' : 'items'}`}
                            className="h-1.5 w-1.5 rounded-full bg-amber-dot"
                          />
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCreateAtDate(cell.date);
                          }}
                          aria-label={`Add event on ${cell.date.toLocaleDateString(
                            undefined,
                            { month: 'short', day: 'numeric' }
                          )}`}
                          className="inline-flex h-4 w-4 items-center justify-center rounded text-ink-muted opacity-0 scale-90 transition-[opacity,transform,background-color,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--route-accent)] hover:text-white group-hover:opacity-100 group-hover:scale-100 focus-visible:opacity-100 focus-visible:scale-100 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-1 min-h-0 flex-1 space-y-0.5 overflow-hidden">
                      {shownEvents.map((ev) => {
                        const token = CALENDAR_COLORS[ev.color];
                        const isSelected = selectedEventId === ev.id;
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setHoveredEvent(null);
                              onSelectEvent(ev);
                            }}
                            onMouseEnter={(pointer) => {
                              if (hoverTimer.current)
                                window.clearTimeout(hoverTimer.current);
                              const pos = peekPosition(
                                pointer.currentTarget.getBoundingClientRect()
                              );
                              hoverTimer.current = window.setTimeout(() => {
                                setHoveredEvent({ event: ev, ...pos });
                              }, 140);
                            }}
                            onMouseLeave={() => {
                              if (hoverTimer.current)
                                window.clearTimeout(hoverTimer.current);
                              hoverTimer.current = window.setTimeout(
                                () => setHoveredEvent(null),
                                100
                              );
                            }}
                            className={`me2-schedule-hover-cell flex w-full items-center gap-1.5 truncate rounded-md border border-line bg-surface px-1.5 py-[3px] text-left text-[11px] font-medium text-ink hover:border-line-strong hover:bg-surface-hover hover:-translate-y-[0.5px] hover:shadow-xs cursor-pointer ${
                              isSelected ? 'ring-1 ring-[var(--route-accent)]' : ''
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${token.dot}`}
                              aria-hidden="true"
                            />
                            <span className="truncate">{ev.title}</span>
                          </button>
                        );
                      })}

                      {shownAssignment && (
                        <div
                          title={`${shownAssignment.courseName}: ${shownAssignment.title}`}
                          className="flex items-center gap-1 truncate rounded-md border border-line bg-surface-subtle px-1.5 py-[3px] text-[10.5px] font-medium text-ink-secondary"
                        >
                          <BookOpen
                            className="h-2.5 w-2.5 shrink-0 text-amber-dot"
                            aria-hidden="true"
                          />
                          <span className="truncate">
                            {shownAssignment.title}
                          </span>
                        </div>
                      )}

                      {hiddenEventCount > 0 && (
                        <span className="block pl-1 font-mono text-[10px] font-semibold text-ink-muted">
                          +{hiddenEventCount} more
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}

              <div className="flex items-center justify-center">
                <span className="font-mono text-[9.5px] font-medium tabular-nums text-ink-faint">
                  W{String(row.weekNum).padStart(2, '0')}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {hoveredEvent && (
        <div
          role="tooltip"
          className="me2-surface-popover me2-animate-popover pointer-events-none fixed z-[90] w-[264px] rounded-xl border p-3 text-left"
          style={{
            left: Math.max(8, hoveredEvent.x),
            top: Math.max(8, hoveredEvent.y),
          }}
        >
          <div className="flex items-center gap-1.5">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                CALENDAR_COLORS[hoveredEvent.event.color].dot
              }`}
              aria-hidden="true"
            />
            <p className="truncate font-display text-xs font-bold text-ink">
              {hoveredEvent.event.title}
            </p>
          </div>
          <p className="mt-1 font-mono text-[11px] tabular-nums text-ink-secondary">
            {hoveredEvent.event.allDay
              ? 'All day'
              : hoveredEvent.event.timeRange}
          </p>
          {hoveredEvent.event.location && (
            <p className="mt-0.5 truncate text-[11px] text-ink-muted">
              {hoveredEvent.event.location}
            </p>
          )}
          <p className="mt-1 text-[10.5px] font-medium text-ink-faint">
            {hoveredEvent.event.calendarName} · Click to inspect
          </p>
        </div>
      )}
    </section>
  );
};
