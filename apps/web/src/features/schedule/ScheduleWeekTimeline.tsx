import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Repeat } from 'lucide-react';
import { formatTimeOfDay } from '../../lib/datetime';
import {
  layoutDayEvents,
  type PositionedEvent,
  type WeekDay,
} from '../daily/calendarModel';
import {
  computeVisibleHourRange,
  formatDecimalHour,
  formatHourLabel,
} from './scheduleHelpers';

const FULL_DAY_HOUR_HEIGHT = 44;
const HOVER_CARD_WIDTH = 272;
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

function compactTime(entry: PositionedEvent): string {
  if (entry.allDay) return 'All day';
  const start = entry.timeRange.split(/[–—-]/)[0]?.trim();
  return start || formatTimeOfDay(entry.occurrenceStart);
}

interface ScheduleWeekTimelineProps {
  days: WeekDay[];
  now: Date;
  selectedEventId?: string;
  onSelectDay: (date: Date) => void;
  onSelectEvent: (event: PositionedEvent) => void;
  onCreateAtSlot: (date: Date, startHour: number) => void;
}

export const ScheduleWeekTimeline: React.FC<ScheduleWeekTimelineProps> = ({
  days,
  now,
  selectedEventId,
  onSelectDay,
  onSelectEvent,
  onCreateAtSlot,
}) => {
  const [forceFullDay, setForceFullDay] = useState(false);
  const [hoverSlot, setHoverSlot] = useState<{
    dayIndex: number;
    hour: number;
  } | null>(null);
  const hoverTimer = useRef<ReturnType<typeof window.setTimeout> | null>(null);
  const [hoveredEvent, setHoveredEvent] = useState<{
    event: PositionedEvent;
    x: number;
    y: number;
  } | null>(null);

  const nowHour = now.getHours() + now.getMinutes() / 60;
  const hourRange = useMemo(
    () => computeVisibleHourRange(days, nowHour, forceFullDay),
    [days, nowHour, forceFullDay]
  );

  const hours = useMemo(
    () =>
      Array.from(
        { length: hourRange.totalHours },
        (_, idx) => hourRange.startHour + idx
      ),
    [hourRange.startHour, hourRange.totalHours]
  );

  const hasAllDay = days.some((day) =>
    day.events.some((event) => event.allDay)
  );
  const showNowLaser =
    nowHour >= hourRange.startHour && nowHour <= hourRange.endHour;
  const nowPct =
    ((nowHour - hourRange.startHour) / hourRange.totalHours) * 100;

  const snapSlotHour = (pointerY: number, bounds: DOMRect): number => {
    const ratio = Math.max(
      0,
      Math.min(0.999, (pointerY - bounds.top) / bounds.height)
    );
    const rawHour = hourRange.startHour + ratio * hourRange.totalHours;
    const snapped = Math.floor(rawHour * 2) / 2;
    return Math.max(
      hourRange.startHour,
      Math.min(hourRange.endHour - 0.5, snapped)
    );
  };

  return (
    <div className="me2-sched-card me2-sched-card--calendar relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="me2-scroll flex min-h-0 flex-1 flex-col overflow-x-auto overflow-y-hidden">
        <div className="flex min-h-0 min-w-[560px] flex-1 flex-col">
          {/* Week day header row */}
          <div className="shrink-0 border-b border-line bg-surface">
            <div className="grid grid-cols-[54px_repeat(7,minmax(0,1fr))]">
              <div className="flex items-center justify-center border-r border-line-subtle px-1">
                <button
                  type="button"
                  onClick={() => setForceFullDay((prev) => !prev)}
                  title={
                    forceFullDay
                      ? 'Switch to fit waking hours'
                      : 'Expand to full 24h grid'
                  }
                  aria-pressed={forceFullDay}
                  className={`rounded-md border px-1.5 py-0.5 text-[11px] font-semibold tabular-nums transition-colors cursor-pointer ${
                    forceFullDay
                      ? 'border-[var(--route-accent-border)] bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)]'
                      : 'border-line bg-surface-subtle text-ink-muted hover:border-line-strong hover:text-ink'
                  }`}
                >
                  {forceFullDay
                    ? '24h'
                    : `${hourRange.startHour}–${hourRange.endHour}`}
                </button>
              </div>

              {days.map((day) => {
                const eventCount = day.events.length;
                return (
                  <button
                    key={day.date.toISOString()}
                    type="button"
                    onClick={() => onSelectDay(day.date)}
                    aria-current={day.isToday ? 'date' : undefined}
                    aria-pressed={day.isSelected}
                    aria-label={`Open ${day.date.toLocaleDateString(undefined, {
                      weekday: 'long',
                      month: 'long',
                      day: 'numeric',
                    })}`}
                    className={`group flex min-w-0 items-center justify-center gap-1.5 border-r border-line-subtle py-2 transition-colors last:border-r-0 cursor-pointer hover:bg-surface-hover ${
                      day.inMonth ? '' : 'opacity-45'
                    } ${day.isToday ? 'bg-[var(--route-accent-wash-strong)]' : ''}`}
                  >
                    <span
                      className={`text-[12px] font-semibold uppercase tracking-[0.07em] ${
                        day.isToday
                          ? 'text-[var(--route-accent)]'
                          : 'text-ink-muted group-hover:text-ink-secondary'
                      }`}
                    >
                      {day.date.toLocaleDateString(undefined, {
                        weekday: 'short',
                      })}
                    </span>
                    <span
                      className={`flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-[15px] font-bold tabular-nums transition-all ${
                        day.isToday
                          ? 'me2-sched-inverse'
                          : day.isSelected
                            ? 'bg-[var(--sched-item-hover)] text-ink'
                            : 'text-ink group-hover:bg-[var(--sched-item)]'
                      }`}
                    >
                      {day.date.getDate()}
                    </span>
                    {eventCount > 0 && (
                      <span
                        className="hidden h-1.5 w-1.5 rounded-full bg-[var(--route-accent-mid)] sm:inline-block"
                        aria-label={`${eventCount} ${eventCount === 1 ? 'event' : 'events'}`}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {hasAllDay && (
              <div className="grid grid-cols-[54px_repeat(7,minmax(0,1fr))] border-t border-line-subtle bg-surface-subtle">
                <div className="flex items-center justify-end border-r border-line-subtle pr-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                  All day
                </div>
                {days.map((day) => {
                  const allDay = day.events.filter((event) => event.allDay);
                  return (
                    <div
                      key={`allday-${day.date.toISOString()}`}
                      className="min-h-[26px] space-y-0.5 border-r border-line-subtle p-0.5 last:border-r-0"
                    >
                      {allDay.slice(0, 2).map((event) => {
                        return (
                          <button
                            key={event.id}
                            type="button"
                            onClick={() => onSelectEvent(event)}
                            aria-label={`${event.title} · All day`}
                            data-event-color={event.color}
                            className="block w-full truncate rounded px-1.5 py-0.5 text-left text-[12px] font-semibold cursor-pointer"
                          >
                            {event.title}
                          </button>
                        );
                      })}
                      {allDay.length > 2 && (
                        <button
                          type="button"
                          onClick={() => onSelectDay(day.date)}
                          className="w-full pl-1 text-left text-[11px] font-semibold text-ink-muted hover:text-[var(--route-accent)] cursor-pointer"
                        >
                          +{allDay.length - 2} more
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Timeline body: fills 100% height in Fit mode (zero scroll), scrolls in 24h mode */}
          <div
            className={`min-h-0 flex-1 ${
              forceFullDay ? 'me2-scroll overflow-y-auto' : 'overflow-hidden'
            }`}
          >
            <div
              className="relative grid grid-cols-[54px_repeat(7,minmax(0,1fr))]"
              style={{
                height: forceFullDay
                  ? `${hours.length * FULL_DAY_HOUR_HEIGHT}px`
                  : '100%',
              }}
            >
              {/* Left time gutter */}
              <div className="relative border-r border-line-subtle bg-surface-subtle">
                {hours.map((hour, index) => {
                  const topPct = (index / hourRange.totalHours) * 100;
                  const nearNow =
                    showNowLaser &&
                    days.some((d) => d.isToday) &&
                    Math.abs(hour - nowHour) < 0.48;
                  return (
                    <span
                      key={hour}
                      style={{ top: `${topPct}%` }}
                      className={`pointer-events-none absolute right-1.5 text-[11px] font-medium tabular-nums leading-none text-ink-muted transition-opacity ${
                        index === 0 ? 'translate-y-1' : '-translate-y-1/2'
                      } ${nearNow ? 'opacity-0' : 'opacity-100'}`}
                    >
                      {formatHourLabel(hour)}
                    </span>
                  );
                })}

                {showNowLaser && days.some((d) => d.isToday) && (
                  <span
                    style={{ top: `${nowPct}%` }}
                    className="pointer-events-none absolute right-1 z-20 -translate-y-1/2 rounded bg-[var(--route-accent)] px-1 py-[1px] text-[10px] font-bold tabular-nums leading-tight text-white shadow-[0_2px_6px_rgba(var(--route-accent-rgb),0.45)]"
                  >
                    {formatTimeOfDay(now).replace(/\s*(AM|PM)$/i, '')}
                  </span>
                )}
              </div>

              {/* 7 day columns */}
              {days.map((day, dayIndex) => {
                const laidOut = layoutDayEvents(day.events);
                const isWeekend =
                  day.date.getDay() === 0 || day.date.getDay() === 6;
                const activeGhost =
                  hoverSlot?.dayIndex === dayIndex ? hoverSlot.hour : null;

                return (
                  <div
                    key={day.date.toISOString()}
                    onMouseMove={(e) => {
                      if ((e.target as HTMLElement).closest('[data-event-card]')) {
                        if (hoverSlot) setHoverSlot(null);
                        return;
                      }
                      const hour = snapSlotHour(
                        e.clientY,
                        e.currentTarget.getBoundingClientRect()
                      );
                      setHoverSlot((prev) =>
                        prev?.dayIndex === dayIndex && prev.hour === hour
                          ? prev
                          : { dayIndex, hour }
                      );
                    }}
                    onMouseLeave={() =>
                      setHoverSlot((prev) =>
                        prev?.dayIndex === dayIndex ? null : prev
                      )
                    }
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest('[data-event-card]')) {
                        return;
                      }
                      const hour = snapSlotHour(
                        e.clientY,
                        e.currentTarget.getBoundingClientRect()
                      );
                      onCreateAtSlot(day.date, hour);
                    }}
                    className={`relative cursor-crosshair overflow-hidden border-r border-line-subtle last:border-r-0 ${
                      day.isToday
                        ? 'bg-[var(--route-accent-wash)]'
                        : isWeekend
                          ? 'bg-surface-inset'
                          : 'bg-surface-card'
                    }`}
                  >
                    {/* Subtle horizontal hour hairlines */}
                    {hours.map((hour, idx) => (
                      <div
                        key={hour}
                        style={{
                          top: `${(idx / hourRange.totalHours) * 100}%`,
                          height: `${(1 / hourRange.totalHours) * 100}%`,
                        }}
                        className={`pointer-events-none absolute right-0 left-0 border-b ${
                          hour === 11 || hour === 17
                            ? 'border-line'
                            : 'border-line-subtle'
                        }`}
                      />
                    ))}

                    {/* Interactive slot ghost ("Click-to-Create" Design Spell) */}
                    {activeGhost !== null && (
                      <div
                        style={{
                          top: `${
                            ((activeGhost - hourRange.startHour) /
                              hourRange.totalHours) *
                            100
                          }%`,
                          height: `${(1 / hourRange.totalHours) * 100}%`,
                        }}
                        className="me2-schedule-ghost pointer-events-none absolute right-1 left-1 z-10 flex items-center gap-1 rounded-lg border border-dashed border-[var(--route-accent-border-strong)] bg-[var(--route-accent-soft)] px-1.5 text-[11px] font-semibold text-[var(--route-accent-ink)] transition-[top,height,opacity] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]"
                        aria-hidden="true"
                      >
                        <Plus className="h-3 w-3 shrink-0" />
                        <span className="truncate tabular-nums">
                          {formatDecimalHour(activeGhost)}
                        </span>
                      </div>
                    )}

                    {/* Current time laser */}
                    {day.isToday && showNowLaser && (
                      <div
                        className="pointer-events-none absolute right-0 left-0 z-20 flex items-center"
                        style={{ top: `${nowPct}%` }}
                        aria-hidden="true"
                      >
                        <span className="me2-schedule-laser-dot -ml-[3.5px] h-[7px] w-[7px] rounded-full bg-[var(--route-accent)] shadow-[0_0_8px_rgba(var(--route-accent-rgb),0.7)]" />
                        <div className="h-[1.5px] flex-1 bg-[var(--route-accent)]/75" />
                      </div>
                    )}

                    {/* Timed event blocks */}
                    {laidOut.map(({ event, lane, lanes }) => {
                      const evStart = Math.max(
                        hourRange.startHour,
                        Math.min(hourRange.endHour - 0.35, event.startHour)
                      );
                      const evEnd = Math.min(
                        hourRange.endHour,
                        Math.max(
                          evStart + 0.45,
                          event.startHour + event.durationHours
                        )
                      );
                      const topPct =
                        ((evStart - hourRange.startHour) /
                          hourRange.totalHours) *
                        100;
                      const heightPct =
                        ((evEnd - evStart) / hourRange.totalHours) * 100;
                      const widthShare = 100 / lanes;
                      const isSelected = selectedEventId === event.id;
                      const isCompact = heightPct < 8;

                      return (
                        <button
                          key={event.id}
                          type="button"
                          data-event-card="true"
                          data-event-color={event.color}
                          onClick={(e) => {
                            e.stopPropagation();
                            setHoveredEvent(null);
                            onSelectEvent(event);
                          }}
                          style={{
                            top: `calc(${topPct}% + 1px)`,
                            height: `calc(${heightPct}% - 2px)`,
                            left: `calc(${lane * widthShare}% + 2px)`,
                            width: `calc(${widthShare}% - 4px)`,
                          }}
                          aria-label={`${event.title}, ${event.timeRange}${
                            event.location ? `, at ${event.location}` : ''
                          }`}
                          onMouseEnter={(pointer) => {
                            if (hoverTimer.current)
                              window.clearTimeout(hoverTimer.current);
                            const position = hoverCardPosition(
                              pointer.currentTarget.getBoundingClientRect()
                            );
                            hoverTimer.current = window.setTimeout(() => {
                              setHoveredEvent({ event, ...position });
                            }, 160);
                          }}
                          onMouseLeave={() => {
                            if (hoverTimer.current)
                              window.clearTimeout(hoverTimer.current);
                            hoverTimer.current = window.setTimeout(
                              () => setHoveredEvent(null),
                              120
                            );
                          }}
                          onFocus={(focus) => {
                            const position = hoverCardPosition(
                              focus.currentTarget.getBoundingClientRect()
                            );
                            setHoveredEvent({ event, ...position });
                          }}
                          onBlur={() => setHoveredEvent(null)}
                          className={`group absolute z-10 flex flex-col overflow-hidden rounded-lg px-1.5 py-1 text-left transition-all duration-150 hover:z-30 hover:-translate-y-[1px] focus-visible:z-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] cursor-pointer ${
                            isSelected
                              ? 'ring-1 ring-[var(--route-accent)]'
                              : ''
                          }`}
                        >
                          {isCompact ? (
                            <div className="flex min-w-0 items-center gap-1 text-[11px] font-semibold leading-tight">
                              <span className="truncate opacity-80">
                                {compactTime(event)}
                              </span>
                              <span className="truncate">· {event.title}</span>
                              {event.recurrence && (
                                <Repeat
                                  className="h-2.5 w-2.5 shrink-0 opacity-70"
                                  aria-hidden="true"
                                />
                              )}
                            </div>
                          ) : (
                            <div className="min-w-0">
                              <div className="flex items-center justify-between gap-1">
                                <span className="truncate text-[11px] font-semibold tabular-nums leading-tight opacity-80">
                                  {compactTime(event)}
                                </span>
                                {event.recurrence && (
                                  <Repeat
                                    className="h-2.5 w-2.5 shrink-0 opacity-70"
                                    aria-hidden="true"
                                  />
                                )}
                              </div>
                              <div
                                className={`mt-0.5 text-[12px] font-semibold leading-tight ${
                                  heightPct >= 18
                                    ? 'line-clamp-4'
                                    : 'line-clamp-2'
                                }`}
                              >
                                {event.title}
                              </div>
                              {heightPct >= 12 && event.location && (
                                <div className="mt-0.5 truncate text-[11px] font-medium opacity-75">
                                  {event.location}
                                </div>
                              )}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Hover preview card */}
      {hoveredEvent &&
        createPortal(
        <div
          role="tooltip"
          className="me2-schedule-page me2-surface-popover me2-sched-tooltip pointer-events-none fixed z-[90] w-[272px] rounded-xl border p-3 text-left"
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
            <p className="truncate text-xs font-semibold text-ink">
              {hoveredEvent.event.title}
            </p>
          </div>
          <p className="mt-1 text-[12px] tabular-nums text-ink-secondary">
            {hoveredEvent.event.allDay
              ? 'All day'
              : hoveredEvent.event.timeRange}
            {' · '}
            {hoveredEvent.event.date.toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
            })}
          </p>
          {hoveredEvent.event.location && (
            <p className="mt-0.5 truncate text-[12px] text-ink-muted">
              {hoveredEvent.event.location}
            </p>
          )}
          <p className="mt-1 text-[11px] font-medium text-ink-faint">
            {hoveredEvent.event.calendarName} · Click to inspect
          </p>
        </div>,
          document.body
        )}
    </div>
  );
};
