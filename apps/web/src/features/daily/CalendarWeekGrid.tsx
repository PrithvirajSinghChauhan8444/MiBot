import React, { useEffect, useRef, useState } from 'react';
import { CALENDAR_COLORS } from '../../lib/calendarColors';
import { formatTimeOfDay } from '../../lib/datetime';
import {
  layoutDayEvents,
  type PositionedEvent,
  type WeekDay,
} from './calendarModel';

const HOUR_HEIGHT = 56;
const HOURS = Array.from({ length: 24 }, (_, index) => index);
const HOVER_CARD_WIDTH = 280;
const HOVER_CARD_HEIGHT = 112;
const HOVER_CARD_GAP = 8;

function hoverCardPosition(bounds: DOMRect) {
  const left = Math.min(
    Math.max(8, bounds.left),
    window.innerWidth - HOVER_CARD_WIDTH - 8
  );
  const top =
    bounds.bottom + HOVER_CARD_HEIGHT + HOVER_CARD_GAP <= window.innerHeight
      ? bounds.bottom + HOVER_CARD_GAP
      : Math.max(8, bounds.top - HOVER_CARD_HEIGHT - HOVER_CARD_GAP);
  return { x: left, y: top };
}

function formatHourLabel(hour: number): string {
  if (hour === 0) return '12 AM';
  if (hour === 12) return '12 PM';
  return hour > 12 ? `${hour - 12} PM` : `${hour} AM`;
}

function compactTime(entry: PositionedEvent): string {
  if (entry.allDay) return 'All day';
  const start = entry.timeRange.split(/[–-]/)[0]?.trim();
  return start || formatTimeOfDay(entry.occurrenceStart);
}

interface CalendarWeekGridProps {
  days: WeekDay[];
  now: Date;
  selectedEventId?: string;
  onSelectDay: (date: Date) => void;
  onSelectEvent: (event: PositionedEvent) => void;
}

export const CalendarWeekGrid: React.FC<CalendarWeekGridProps> = ({
  days,
  now,
  selectedEventId,
  onSelectDay,
  onSelectEvent,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const hoverTimer = useRef<ReturnType<typeof window.setTimeout> | null>(null);
  const [hoveredEvent, setHoveredEvent] = useState<{
    event: PositionedEvent;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    scroller.scrollTop = Math.max(0, now.getHours() - 2) * HOUR_HEIGHT;
    // Only run on mount; `now` ticks every minute and must not re-scroll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const nowTop =
    ((now.getHours() + now.getMinutes() / 60) * HOUR_HEIGHT) | 0;

  return (
    <div ref={scrollRef} className="me2-scroll min-h-0 flex-1 overflow-auto">
      <div className="min-w-[560px]">
        <div className="sticky top-0 z-30 border-y border-line bg-surface-card">
          <div className="grid grid-cols-[56px_repeat(7,minmax(0,1fr))]">
            <div className="border-r border-line-subtle" />
 {days.map((day) => (
              <button
                key={day.date.toISOString()}
                type="button"
                onClick={() => onSelectDay(day.date)}
                aria-current={day.isToday ? 'date' : undefined}
                aria-pressed={day.isSelected}
                aria-label={`Select ${day.date.toLocaleDateString(undefined, {
                  weekday: 'long',
                  month: 'long',
                  day: 'numeric',
                })}`}
                className={`me2-pressable-soft group flex min-w-0 flex-col items-center justify-center gap-1 border-r border-line-subtle py-2 last:border-r-0 cursor-pointer hover:bg-surface ${
                  day.inMonth ? '' : 'opacity-45'
                }`}
              >
                <span
                  className={`text-[13px] font-semibold uppercase tracking-[0.08em] ${
                    day.isToday ? 'text-[var(--route-accent)]' : 'text-ink-muted'
                  }`}
                >
 {day.date.toLocaleDateString(undefined, { weekday: 'short' })}
                </span>
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-full text-[15px] font-semibold tabular-nums transition-all ${
                    day.isToday
                      ? 'bg-[var(--route-accent)] text-white shadow-[0_2px_8px_rgba(var(--route-accent-rgb),0.32)]'
                      : day.isSelected
                        ? 'bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)]'
                        : 'text-ink group-hover:bg-[var(--route-accent-wash-strong)]'
                  }`}
                >
 {day.date.getDate()}
                </span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-[56px_repeat(7,minmax(0,1fr))] border-t border-line-subtle">
            <div className="flex items-start justify-end border-r border-line-subtle pr-1 pt-1 text-[11px] font-medium uppercase tracking-[0.06em] text-ink-muted">
              All day
            </div>
 {days.map((day) => {
              const allDay = day.events.filter((event) => event.allDay);
              return (
                <div
                  key={`allday-${day.date.toISOString()}`}
                  className="min-h-[30px] space-y-0.5 border-r border-line-subtle p-0.5 last:border-r-0"
                >
 {allDay.slice(0, 2).map((event) => {
                    const token = CALENDAR_COLORS[event.color];
                    return (
                      <button
                        key={event.id}
                        type="button"
                        onClick={() => onSelectEvent(event)}
                        title={`${event.title} · All day`}
                        className={`me2-pressable-soft block w-full truncate rounded px-1 py-0.5 text-left text-[13px] font-semibold cursor-pointer ${token.surface} ${token.ink}`}
                      >
 {event.title}
                      </button>
                    );
                  })}
 {allDay.length > 2 && (
                    <button
                      type="button"
                      onClick={() => onSelectDay(day.date)}
                      className="me2-pressable w-full text-left text-[11px] font-semibold text-ink-muted hover:text-[var(--route-accent)] cursor-pointer"
                    >
                      +{allDay.length - 2} more
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div
          className="relative grid grid-cols-[56px_repeat(7,minmax(0,1fr))]"
          style={{ height: `${HOURS.length * HOUR_HEIGHT}px` }}
        >
          <div className="sticky left-0 z-20 border-r border-line-subtle bg-surface-card">
 {HOURS.map((hour) => (
              <div
                key={hour}
                className="relative"
                style={{ height: `${HOUR_HEIGHT}px` }}
              >
                <span
                  className={`absolute right-2 text-[13px] font-medium tabular-nums leading-none text-ink-muted ${
                    hour === 0 ? 'top-0.5' : '-top-1.5'
                  }`}
                >
 {formatHourLabel(hour)}
                </span>
              </div>
            ))}
          </div>

 {days.map((day, dayIndex) => {
            const laidOut = layoutDayEvents(day.events);
            const isWeekend = dayIndex >= 5;
            return (
              <div
                key={day.date.toISOString()}
                className={`relative overflow-hidden border-r border-line-subtle last:border-r-0 ${
                  day.isToday
                    ? 'bg-[var(--route-accent-wash)]'
                    : isWeekend
                      ? 'bg-surface'
                      : 'bg-surface'
                }`}
              >
 {HOURS.map((hour) => (
                  <div
                    key={hour}
                    className={`border-b ${
                      hour % 6 === 5 ? 'border-line' : 'border-line-strong'
                    }`}
                    style={{ height: `${HOUR_HEIGHT}px` }}
                  />
                ))}

 {day.isToday && (
                  <div
                    className="pointer-events-none absolute right-0 left-0 z-20 flex items-center"
                    style={{ top: `${nowTop}px` }}
                    aria-hidden="true"
                  >
                    <span className="-ml-1 h-2 w-2 rounded-full bg-[var(--route-accent)] shadow-[0_0_6px_rgba(var(--route-accent-rgb),0.45)]" />
                    <div className="h-[1.5px] flex-1 bg-[var(--route-accent)]/55" />
                  </div>
                )}

 {laidOut.map(({ event, lane, lanes }) => {
                  const widthShare = 100 / lanes;
                  const rawTop = (event.startHour - 0) * HOUR_HEIGHT + 2;
                  const gridHeight = HOURS.length * HOUR_HEIGHT;
                  const topPx = Math.max(2, Math.min(rawTop, gridHeight - 28));
                  const heightPx = Math.min(
                    Math.max(26, gridHeight - topPx - 3),
                    Math.max(26, event.durationHours * HOUR_HEIGHT - 4)
                  );
                  const token = CALENDAR_COLORS[event.color];
                  const isSelected = selectedEventId === event.id;
                  return (
                    <button
                      key={event.id}
                      type="button"
                      onClick={() => onSelectEvent(event)}
                      style={{
                        top: `${topPx}px`,
                        height: `${heightPx}px`,
                        left: `calc(${lane * widthShare}% + 2px)`,
                        width: `calc(${widthShare}% - 4px)`,
                      }}
                      aria-label={`${event.title}, ${event.timeRange}${
                        event.location ? `, at ${event.location}` : ''
                      }`}
                      onMouseEnter={(pointer) => {
                        if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
                        const position = hoverCardPosition(pointer.currentTarget.getBoundingClientRect());
                        setHoveredEvent({
                          event,
                          ...position,
                        });
                      }}
                      onMouseMove={(pointer) => {
                        const position = hoverCardPosition(
                          pointer.currentTarget.getBoundingClientRect()
                        );
                        setHoveredEvent((current) =>
                          current?.event.id === event.id
                            ? { event, ...position }
                            : current
                        );
                      }}
                      onMouseLeave={() => {
                        hoverTimer.current = window.setTimeout(
                          () => setHoveredEvent(null),
                          180
                        );
                      }}
                      onFocus={(focus) => {
                        const bounds = focus.currentTarget.getBoundingClientRect();
                        const position = hoverCardPosition(bounds);
                        setHoveredEvent({
                          event,
                          ...position,
                        });
                      }}
                      onBlur={() => setHoveredEvent(null)}
                      className={`me2-pressable-soft group absolute z-10 flex flex-col overflow-hidden rounded-lg border px-1.5 py-1 text-left hover:z-20 focus-visible:z-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] cursor-pointer ${token.surface} ${token.ink} ${
                        isSelected
                          ? 'border-[var(--route-accent)] ring-1 ring-[var(--route-accent)]'
                          : 'border-black/[0.04]'
                      }`}
                    >
                      <span className="flex items-center gap-1 text-[13px] font-semibold leading-none">
                        <span
                          className={`h-1 w-1 shrink-0 rounded-full ${token.dot}`}
                          aria-hidden="true"
                        />
                        <span className="truncate tabular-nums">
 {compactTime(event)}
                        </span>
                      </span>
                      <span
                        className={`mt-0.5 text-left text-[14px] font-semibold leading-[1.15] ${
                          heightPx < 48 ? 'line-clamp-1' : 'line-clamp-2'
                        }`}
                      >
 {event.title}
                      </span>
 {heightPx >= 72 && event.location && (
                        <span className="mt-0.5 truncate text-left text-[13px] font-medium opacity-75">
 {event.location}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      {hoveredEvent && (
        <button
          type="button"
          onMouseEnter={() => {
            if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
          }}
          onMouseLeave={() => setHoveredEvent(null)}
          onClick={() => onSelectDay(hoveredEvent.event.date)}
          aria-label={`Open ${hoveredEvent.event.date.toLocaleDateString(undefined, {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
            year: 'numeric',
          })}`}
          className="me2-animate-popover me2-pressable-soft fixed z-[100] w-[280px] cursor-pointer rounded-xl border border-line-strong bg-surface p-3 text-left shadow-[0_12px_36px_rgba(0,0,0,0.35)] transition-[left,top,transform] duration-100 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)]"
          style={{ left: Math.max(8, hoveredEvent.x), top: Math.max(8, hoveredEvent.y) }}
        >
          <p className="truncate text-sm font-semibold text-ink">{hoveredEvent.event.title}</p>
          <p className="mt-1 text-xs text-ink-secondary">
            {hoveredEvent.event.allDay ? 'All day' : hoveredEvent.event.timeRange}
            {' · '}
            {hoveredEvent.event.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
          </p>
          {hoveredEvent.event.location && (
            <p className="mt-1 truncate text-xs text-ink-muted">{hoveredEvent.event.location}</p>
          )}
          <p className="mt-1 truncate text-xs text-ink-muted">{hoveredEvent.event.calendarName}</p>
        </button>
      )}
    </div>
  );
};
