import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Plus,
} from 'lucide-react';
import { formatWeekdayShort } from '../../lib/datetime';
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
const DAY_POPUP_WIDTH = 264;
const DAY_HOVER_DELAY = 450;
const EVENT_HOVER_DELAY = 260;

function peekPosition(bounds: DOMRect) {
  const left = Math.min(
    Math.max(8, bounds.left),
    window.innerWidth - PEEK_WIDTH - 8
  );
  const top =
    bounds.bottom + PEEK_HEIGHT + 8 <= window.innerHeight
      ? bounds.bottom + 6
      : Math.max(8, bounds.top - PEEK_HEIGHT - 8);
  return { x: left, y: top };
}

function dayPopupPosition(bounds: DOMRect) {
  const left = Math.min(
    Math.max(8, bounds.left),
    window.innerWidth - DAY_POPUP_WIDTH - 8
  );
  const openAbove =
    window.innerHeight - bounds.bottom < 150 && bounds.top > 160;
  return openAbove
    ? { x: left, y: Math.round(window.innerHeight - bounds.top + 6), above: true }
    : { x: left, y: Math.round(bounds.bottom + 6), above: false };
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
  const [hoveredDay, setHoveredDay] = useState<{
    cell: MonthCell;
    x: number;
    y: number;
    above: boolean;
  } | null>(null);
  const dayHoverTimer = useRef<ReturnType<typeof window.setTimeout> | null>(
    null
  );

  const openDayHover = (cell: MonthCell, element: HTMLElement) => {
    if (dayHoverTimer.current) window.clearTimeout(dayHoverTimer.current);
    dayHoverTimer.current = window.setTimeout(() => {
      setHoveredDay({
        cell,
        ...dayPopupPosition(element.getBoundingClientRect()),
      });
    }, DAY_HOVER_DELAY);
  };

  const closeDayHover = () => {
    if (dayHoverTimer.current) window.clearTimeout(dayHoverTimer.current);
    setHoveredDay(null);
  };

  useEffect(
    () => () => {
      if (dayHoverTimer.current) window.clearTimeout(dayHoverTimer.current);
    },
    []
  );

  useEffect(() => {
    setHoveredDay(null);
  }, [expanded]);
  const [monthShift, setMonthShift] = useState<{ dir: -1 | 1; tick: number }>({
    dir: 1,
    tick: 0,
  });
  const cardRef = useRef<HTMLElement | null>(null);
  const [cardSize, setCardSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const element = cardRef.current;
    if (!element) return;
    const updateSize = () => {
      const rect = element.getBoundingClientRect();
      setCardSize((prev) =>
        Math.abs(prev.width - rect.width) < 2 &&
        Math.abs(prev.height - rect.height) < 2
          ? prev
          : { width: rect.width, height: rect.height }
      );
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Small cards use dot-only days; once the card has room, show event names.
  const showEventNames =
    expanded || (cardSize.width >= 380 && cardSize.height >= 330);
  const compactTight = cardSize.height < 460;
  const compactChipLimit = cardSize.height >= 560 ? 2 : 1;
  const selectedBadgeClass = 'me2-sched-inverse';
  const todayBadgeClass = 'me2-sched-today';

  const shiftMonth = (dir: -1 | 1) => {
    closeDayHover();
    setMonthShift((prev) => ({ dir, tick: prev.tick + 1 }));
    onShiftMonth(dir);
  };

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

  return (
    <section
      ref={cardRef}
      aria-label="Interactive calendar"
      className="me2-sched-card me2-sched-card--calendar relative flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      {/* Minimal header with month navigation and expand toggle */}
      <div className="flex shrink-0 items-center justify-between gap-2 px-5 pt-4 pb-2">
        <h2 className="truncate font-display text-[18px] font-bold tracking-[-0.03em] text-ink">
          {monthLabel}
        </h2>

        <div className="flex shrink-0 items-center gap-1">
          <div className="flex items-center rounded-full bg-[var(--sched-item)] p-0.5">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink-secondary transition-colors hover:bg-[var(--sched-item-hover)] hover:text-ink cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink-secondary transition-colors hover:bg-[var(--sched-item-hover)] hover:text-ink cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleExpand}
            aria-expanded={expanded}
            aria-label={expanded ? 'Compact calendar' : 'Expand calendar'}
            title={
              expanded
                ? 'Collapse calendar for more space (C)'
                : 'Expand calendar to view marked events (C)'
            }
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--sched-item)] text-ink-secondary transition-colors hover:bg-[var(--sched-item-hover)] hover:text-ink cursor-pointer"
          >
            {expanded ? (
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Weekday headers */}
      <div className="grid shrink-0 grid-cols-7 gap-1 px-3 pt-1 pb-1 text-center">
        {weekdays.map((date) => (
          <span
            key={date.toISOString()}
            className="text-[12px] font-semibold text-ink-muted"
          >
            {expanded
              ? formatWeekdayShort(date)
              : formatWeekdayShort(date).slice(0, 2)}
          </span>
        ))}
      </div>

      {/* Compact / expanded grids share a springy shift wrapper */}
      <div
        key={`${expanded ? 'expanded' : 'compact'}-${monthLabel}-${monthShift.tick}`}
        data-dir={monthShift.dir}
        className="me2-sched-cal-shift flex min-h-0 flex-1 flex-col"
      >
        {/* COMPACT MODE: Month grid with colored event previews */}
        {!expanded ? (
          <div
            key="compact-grid"
            className="me2-schedule-calendar-compact flex min-h-0 flex-1 flex-col gap-1 px-3 pt-0.5 pb-3"
          >
          {rows.map((row) => {
            return (
              <div
                key={row.days[0]?.date.toISOString()}
                className="grid min-h-0 flex-1 grid-cols-7 gap-1"
              >
                {row.days.map((cell) => {
                  const markers = getDayMarkersForDate(markersMap, cell.date);
                  const eventDots = Array.from(
                    new Set(cell.events.map((ev) => ev.color))
                  ).slice(0, 3);
                  const hasDue =
                    (markers?.tasks.length ?? 0) > 0 ||
                    (markers?.assignments.length ?? 0) > 0;

                  if (showEventNames) {
                    const shownEvents = cell.events.slice(0, compactChipLimit);
                    const hiddenEventCount = Math.max(
                      0,
                      cell.events.length - shownEvents.length
                    );
                    return (
                      <div
                        key={cell.date.toISOString()}
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelectDay(cell.date)}
                        onDoubleClick={() => onToggleExpand()}
                        onMouseEnter={(e) => openDayHover(cell, e.currentTarget)}
                        onMouseLeave={closeDayHover}
                        onFocus={(e) => openDayHover(cell, e.currentTarget)}
                        onBlur={closeDayHover}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectDay(cell.date);
                          }
                        }}
                        aria-current={cell.isToday ? 'date' : undefined}
                        aria-pressed={cell.isSelected}
                        aria-label={`${cell.date.toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                        })}${
                          cell.events.length > 0
                            ? ` · ${cell.events.map((e) => e.title).join(', ')}`
                            : ''
                        }`}
                        className={`me2-schedule-hover-cell me2-sched-cal-cell me2-sched-cal-cell--lg group relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border ${compactTight ? 'p-1' : 'p-1.5'} text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${
                          cell.isSelected
                            ? 'border-[var(--route-accent)] bg-[var(--sched-item-hover)]'
                            : cell.inMonth
                              ? 'border-transparent bg-[var(--sched-item)] hover:bg-[var(--sched-item-hover)]'
                              : 'border-transparent bg-transparent opacity-40 hover:bg-[var(--sched-item)] hover:opacity-70'
                        }`}
                      >
                        <div className="flex shrink-0 items-center justify-between gap-1">
                          <span
                            className={`me2-sched-cal-daynum font-display inline-flex items-center justify-center rounded-full px-1 font-bold tabular-nums ${
                              compactTight
                                ? 'h-5 min-w-5 text-[12px]'
                                : 'h-6 min-w-6 text-[14px]'
                            } ${
                              cell.isSelected
                                ? selectedBadgeClass
                                : cell.isToday
                                  ? todayBadgeClass
                                  : cell.inMonth
                                    ? 'text-ink'
                                    : 'text-ink-faint'
                            }`}
                          >
                            {cell.date.getDate()}
                          </span>
                          {hasDue && (
                            <span
                              className="flex items-center gap-1"
                              aria-hidden="true"
                            >
                              {(markers?.tasks.length ?? 0) > 0 && (
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-dot" />
                              )}
                              {(markers?.assignments.length ?? 0) > 0 && (
                                <span className="h-1.5 w-1.5 rounded-full bg-amber-dot" />
                              )}
                            </span>
                          )}
                        </div>

                        <div className="mt-0.5 min-h-0 flex-1 space-y-0.5 overflow-hidden">
                          {shownEvents.map((ev) => {
                            const isSelected = selectedEventId === ev.id;
                            return (
                              <button
                                key={ev.id}
                                type="button"
                                data-event-color={ev.color}
                                onMouseEnter={closeDayHover}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectEvent(ev);
                                }}
                                aria-label={`${ev.title} · ${
                                  ev.allDay ? 'All day' : ev.timeRange
                                }`}
                                className={`me2-schedule-hover-cell flex w-full items-center truncate rounded-md px-1 text-left font-semibold hover:-translate-y-[0.5px] cursor-pointer ${
                                  compactTight
                                    ? 'py-0 text-[9.5px] leading-[12px]'
                                    : 'py-[2px] text-[10px]'
                                } ${
                                  isSelected
                                    ? 'ring-1 ring-[var(--route-accent)]'
                                    : ''
                                }`}
                              >
                                <span className="truncate">{ev.title}</span>
                              </button>
                            );
                          })}
                          {hiddenEventCount > 0 && !compactTight && (
                            <span className="block pl-1 text-[10px] font-medium text-ink-muted">
                              +{hiddenEventCount} more
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <button
                      key={cell.date.toISOString()}
                      type="button"
                      onClick={() => onSelectDay(cell.date)}
                      onDoubleClick={() => onToggleExpand()}
                      onMouseEnter={(e) => openDayHover(cell, e.currentTarget)}
                      onMouseLeave={closeDayHover}
                      onFocus={(e) => openDayHover(cell, e.currentTarget)}
                      onBlur={closeDayHover}
                      aria-current={cell.isToday ? 'date' : undefined}
                      aria-pressed={cell.isSelected}
                      aria-label={`${cell.date.toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                      })}${
                        cell.events.length > 0
                          ? ` · ${cell.events.map((e) => e.title).join(', ')}`
                          : ''
                      }`}
                      className={`me2-schedule-hover-cell me2-sched-cal-cell flex min-h-0 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${
                        cell.isSelected
                          ? 'bg-[var(--sched-item-hover)] ring-1 ring-[var(--route-accent)]'
                          : 'hover:bg-[var(--sched-item-hover)]'
                      } ${cell.inMonth ? '' : 'opacity-40'}`}
                    >
                      <span
                        className={`me2-sched-cal-daynum inline-flex h-7 w-7 items-center justify-center rounded-full text-[15px] font-bold tabular-nums ${
                          cell.isSelected
                            ? selectedBadgeClass
                            : cell.isToday
                              ? todayBadgeClass
                              : 'text-ink'
                        }`}
                      >
                        {cell.date.getDate()}
                      </span>
                      {(eventDots.length > 0 || hasDue) && (
                        <span
                          className="flex items-center gap-[2px]"
                          aria-hidden="true"
                        >
                          {eventDots.map((color) => (
                            <span
                              key={color}
                              data-event-color={color}
                              className="h-1.5 w-1.5 rounded-full"
                            />
                          ))}
                          {eventDots.length === 0 && hasDue && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[var(--tools-amber)]" />
                          )}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      ) : (
        /* EXPANDED MODE: Spacious 7x6 Interactive Calendar with readable marked events */
        <div
          key="expanded-grid"
          className="me2-schedule-calendar-expand flex min-h-0 flex-1 flex-col gap-1 p-3 pt-2"
        >
          {rows.map((row) => (
            <div
              key={row.days[0]?.date.toISOString()}
              className="grid min-h-0 flex-1 grid-cols-7 gap-1"
            >
              {row.days.map((cell) => {
                const markers = getDayMarkersForDate(markersMap, cell.date);
                const taskCount = markers?.tasks.length ?? 0;
                const courseCount = markers?.assignments.length ?? 0;
                const maxEventChips =
                  courseCount > 0 && cell.events.length <= 1 ? 1 : 3;
                const shownEvents = cell.events.slice(0, maxEventChips);
                const hiddenEventCount = Math.max(
                  0,
                  cell.events.length - shownEvents.length
                );
                const shownAssignment =
                  shownEvents.length < maxEventChips && courseCount > 0
                    ? markers?.assignments[0]
                    : undefined;

                return (
                  <div
                    key={cell.date.toISOString()}
                    onClick={() => onSelectDay(cell.date)}
                    onDoubleClick={() => onOpenDayView(cell.date)}
                    onMouseEnter={(e) => openDayHover(cell, e.currentTarget)}
                    onMouseLeave={closeDayHover}
                    onFocus={(e) => openDayHover(cell, e.currentTarget)}
                    onBlur={closeDayHover}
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
                    className={`me2-schedule-hover-cell me2-sched-cal-cell me2-sched-cal-cell--lg group relative flex min-h-0 flex-col overflow-hidden rounded-xl border p-1.5 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${
                      cell.isSelected
                        ? 'border-[var(--route-accent)] bg-[var(--sched-item-hover)]'
                        : cell.inMonth
                          ? 'border-transparent bg-[var(--sched-item)] hover:bg-[var(--sched-item-hover)]'
                          : 'border-transparent bg-transparent opacity-40 hover:bg-[var(--sched-item)] hover:opacity-70'
                    }`}
                  >
                    <div className="flex shrink-0 items-center justify-between gap-1">
                      <span
                        className={`me2-sched-cal-daynum font-display inline-flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-[16px] font-bold tabular-nums ${
                          cell.isSelected
                            ? selectedBadgeClass
                            : cell.isToday
                              ? todayBadgeClass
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
                            aria-label={`${taskCount} ${taskCount === 1 ? 'task' : 'tasks'} due`}
                            className="h-1.5 w-1.5 rounded-full bg-emerald-dot"
                          />
                        )}
                        {courseCount > 0 && (
                          <span
                            aria-label={`${courseCount} Classroom ${courseCount === 1 ? 'item' : 'items'}`}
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
                              closeDayHover();
                              if (hoverTimer.current)
                                window.clearTimeout(hoverTimer.current);
                              const pos = peekPosition(
                                pointer.currentTarget.getBoundingClientRect()
                              );
                              hoverTimer.current = window.setTimeout(() => {
                                setHoveredEvent({ event: ev, ...pos });
                              }, EVENT_HOVER_DELAY);
                            }}
                            onMouseLeave={() => {
                              if (hoverTimer.current)
                                window.clearTimeout(hoverTimer.current);
                              hoverTimer.current = window.setTimeout(
                                () => setHoveredEvent(null),
                                100
                              );
                            }}
                            data-event-color={ev.color}
                            className={`me2-schedule-hover-cell flex w-full items-center gap-1.5 truncate rounded-md px-1.5 py-[3px] text-left text-[11px] font-semibold hover:-translate-y-[0.5px] cursor-pointer ${
                              isSelected
                                ? 'ring-1 ring-[var(--route-accent)]'
                                : ''
                            }`}
                          >
                            <span
                              className="me2-sched-dot h-1.5 w-1.5 shrink-0 rounded-full"
                              aria-hidden="true"
                            />
                            <span className="truncate">{ev.title}</span>
                          </button>
                        );
                      })}

                      {shownAssignment && (
                        <div
                          aria-label={`${shownAssignment.courseName}: ${shownAssignment.title}`}
                          className="flex items-center gap-1 truncate rounded-md bg-[var(--sched-item-hover)] px-1.5 py-[3px] text-[10.5px] font-medium text-ink-secondary"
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
                        <span className="block pl-1 text-[10px] font-medium text-ink-muted">
                          +{hiddenEventCount} more
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
          </div>
        )}
      </div>

      {hoveredDay &&
        createPortal(
        <div
          role="tooltip"
          className="me2-schedule-page me2-surface-popover me2-sched-tooltip me2-sched-day-popup pointer-events-none fixed z-[85] w-[264px] rounded-2xl border p-3 text-left"
          style={{
            left: Math.max(8, hoveredDay.x),
            ...(hoveredDay.above
              ? { bottom: hoveredDay.y }
              : { top: hoveredDay.y }),
            transformOrigin: hoveredDay.above ? 'bottom left' : 'top left',
          }}
        >
          <p className="font-display text-[13px] font-bold text-ink">
            {hoveredDay.cell.date.toLocaleDateString(undefined, {
              weekday: 'short',
              month: 'short',
              day: 'numeric',
            })}
          </p>
          {hoveredDay.cell.events.length > 0 ? (
            <div className="mt-2 space-y-1.5">
              {hoveredDay.cell.events.slice(0, 4).map((ev) => (
                <div key={ev.id} className="flex items-center gap-2">
                  <span
                    data-event-color={ev.color}
                    className="h-2 w-2 shrink-0 rounded-full"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-ink">
                    {ev.title}
                  </span>
                  <span className="shrink-0 text-[10.5px] tabular-nums text-ink-muted">
                    {ev.allDay
                      ? 'All day'
                      : ev.timeRange.split(/[–—-]/)[0]?.trim()}
                  </span>
                </div>
              ))}
              {hoveredDay.cell.events.length > 4 && (
                <p className="pl-4 text-[10.5px] text-ink-muted">
                  +{hoveredDay.cell.events.length - 4} more
                </p>
              )}
            </div>
          ) : (
            <p className="mt-1 text-[11.5px] text-ink-muted">No events</p>
          )}
          {(() => {
            const markers = getDayMarkersForDate(
              markersMap,
              hoveredDay.cell.date
            );
            const tasks = markers?.tasks.length ?? 0;
            const assignments = markers?.assignments.length ?? 0;
            if (tasks + assignments === 0) return null;
            return (
              <p className="mt-2 text-[10.5px] font-medium text-ink-muted">
                {tasks > 0
                  ? `${tasks} task${tasks === 1 ? '' : 's'}`
                  : ''}
                {tasks > 0 && assignments > 0 ? ' · ' : ''}
                {assignments > 0
                  ? `${assignments} deadline${assignments === 1 ? '' : 's'}`
                  : ''}
              </p>
            );
          })()}
        </div>,
          document.body
        )}

      {hoveredEvent &&
        createPortal(
        <div
          role="tooltip"
          className="me2-schedule-page me2-surface-popover me2-sched-tooltip pointer-events-none fixed z-[90] w-[264px] rounded-xl border p-3 text-left"
          style={{
            left: Math.max(8, hoveredEvent.x),
            top: Math.max(8, hoveredEvent.y),
          }}
        >
          <div className="flex items-center gap-1.5">
            <span
              data-event-color={hoveredEvent.event.color}
              className="h-2 w-2 shrink-0 rounded-full"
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
        </div>,
          document.body
        )}
    </section>
  );
};
