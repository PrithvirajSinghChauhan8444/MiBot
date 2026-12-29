import React, { useMemo } from 'react';
import { Clock, MapPin, Plus, Repeat } from 'lucide-react';
import { formatTimeOfDay, isSameDay } from '../../lib/datetime';
import {
  layoutDayEvents,
  type PositionedEvent,
  type WeekDay,
} from '../daily/calendarModel';
import {
  computeVisibleHourRange,
  formatHourLabel,
} from './scheduleHelpers';

interface ScheduleDayCanvasProps {
  date: Date;
  now: Date;
  entries: PositionedEvent[];
  selectedEventId?: string;
  onSelectEvent: (event: PositionedEvent) => void;
  onCreateAtSlot: (date: Date, startHour?: number) => void;
}

function eventTimeLabel(event: PositionedEvent): string {
  if (event.allDay) return 'All day';
  const [start, end] = event.timeRange.split(/[–—-]/).map((part) => part.trim());
  return start ? `${start}${end ? ` – ${end}` : ''}` : formatTimeOfDay(event.occurrenceStart);
}

export const ScheduleDayCanvas: React.FC<ScheduleDayCanvasProps> = ({
  date,
  now,
  entries,
  selectedEventId,
  onSelectEvent,
  onCreateAtSlot,
}) => {
  const isToday = isSameDay(date, now);
  const allDay = entries.filter((entry) => entry.allDay);
  const timed = entries.filter((entry) => !entry.allDay);
  const nowHour = now.getHours() + now.getMinutes() / 60;

  const hourRange = useMemo(() => {
    const day: WeekDay = {
      date,
      inMonth: true,
      isToday,
      isSelected: true,
      events: timed,
    };
    return computeVisibleHourRange([day], nowHour);
  }, [date, isToday, nowHour, timed]);

  const laidOut = useMemo(() => layoutDayEvents(timed), [timed]);
  const hours = useMemo(
    () =>
      Array.from(
        { length: hourRange.endHour - hourRange.startHour },
        (_, idx) => hourRange.startHour + idx
      ),
    [hourRange]
  );

  const handleCanvasClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientY - bounds.top) / bounds.height;
    const clickedHour = hourRange.startHour + ratio * hourRange.totalHours;
    onCreateAtSlot(date, Math.floor(Math.max(hourRange.startHour, Math.min(23, clickedHour))));
  };

  return (
    <section
      aria-label="Day timeline"
      className="me2-sched-card me2-sched-card--day flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-4 pb-2">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h2 className="truncate font-display text-[22px] font-bold tracking-[-0.03em] text-ink">
            {date.toLocaleDateString(undefined, {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            })}
          </h2>
          {isToday && (
            <span className="text-[12px] font-semibold text-ink-muted">
              Today
            </span>
          )}
          <span className="text-[12px] font-medium tabular-nums text-ink-muted">
            {entries.length}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onCreateAtSlot(date)}
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#f2f2f2] px-3.5 text-[12px] font-semibold text-[#111111] transition-opacity hover:opacity-90 cursor-pointer light:bg-[#111111] light:text-white"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Add event</span>
        </button>
      </div>

      {allDay.length > 0 && (
        <div className="flex shrink-0 flex-wrap gap-1.5 px-5 pb-2">
          {allDay.map((event) => {
            return (
              <button
                key={event.id}
                type="button"
                onClick={() => onSelectEvent(event)}
                data-event-color={event.color}
                className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold cursor-pointer ${
                  selectedEventId === event.id
                    ? 'ring-1 ring-[var(--route-accent)]'
                    : ''
                }`}
              >
                <span
                  className="me2-sched-dot h-1.5 w-1.5 shrink-0 rounded-full"
                  aria-hidden="true"
                />
                <span className="truncate">{event.title}</span>
              </button>
            );
          })}
        </div>
      )}

      {entries.length === 0 && (
        <button
          type="button"
          onClick={() => onCreateAtSlot(date, 9)}
          className="mx-5 mb-3 rounded-2xl bg-[var(--sched-item)] px-4 py-8 text-center text-[13px] text-ink-muted transition-colors hover:bg-[var(--sched-item-hover)] cursor-pointer"
        >
          Open day · nothing scheduled yet
        </button>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="relative w-14 shrink-0 text-right">
          {hours.map((hour, idx) => (
            <div
              key={hour}
              style={{
                top: `${((idx + 0.5) / hourRange.totalHours) * 100}%`,
              }}
              className="absolute right-2 -translate-y-1/2 text-[11px] font-medium tabular-nums text-ink-muted"
            >
              {formatHourLabel(hour)}
            </div>
          ))}
        </div>

        <div
          onClick={handleCanvasClick}
          className="relative min-h-0 flex-1 cursor-crosshair"
        >
          {hours.map((hour, idx) => (
            <div
              key={hour}
              style={{
                top: `${(idx / hourRange.totalHours) * 100}%`,
                height: `${(1 / hourRange.totalHours) * 100}%`,
              }}
              className="pointer-events-none absolute right-0 left-0 border-t border-line-subtle"
            />
          ))}

          {isToday &&
            nowHour >= hourRange.startHour &&
            nowHour <= hourRange.endHour && (
              <div
                className="pointer-events-none absolute right-0 left-0 z-20 flex items-center"
                style={{
                  top: `${((nowHour - hourRange.startHour) / hourRange.totalHours) * 100}%`,
                }}
                aria-hidden="true"
              >
                <span className="me2-schedule-laser-dot -ml-[3.5px] h-[7px] w-[7px] rounded-full bg-[var(--route-accent)]" />
                <div className="h-[1.5px] flex-1 bg-[var(--route-accent)]/75" />
              </div>
            )}

          {laidOut.map(({ event, lane, lanes }) => {
            const evStart = Math.max(
              hourRange.startHour,
              Math.min(hourRange.endHour - 0.25, event.startHour)
            );
            const evEnd = Math.min(
              hourRange.endHour,
              Math.max(evStart + 0.25, event.startHour + event.durationHours)
            );
            const topPct =
              ((evStart - hourRange.startHour) / hourRange.totalHours) * 100;
            const heightPct =
              ((evEnd - evStart) / hourRange.totalHours) * 100;
            const widthShare = 100 / lanes;
            const isCompact = heightPct < 8;

            return (
              <button
                key={event.id}
                type="button"
                onClick={() => onSelectEvent(event)}
                data-event-color={event.color}
                title={`${event.title} · ${eventTimeLabel(event)}`}
                style={{
                  top: `calc(${topPct}% + 1px)`,
                  height: `calc(${Math.max(heightPct, 2)}% - 2px)`,
                  left: `calc(${lane * widthShare}% + 2px)`,
                  width: `calc(${widthShare}% - 4px)`,
                }}
                className={`absolute z-10 flex flex-col overflow-hidden rounded-xl px-2 py-1.5 text-left cursor-pointer ${
                  selectedEventId === event.id
                    ? 'ring-1 ring-[var(--route-accent)]'
                    : ''
                }`}
              >
                <div className="flex items-center gap-1.5 truncate text-[11px] font-semibold opacity-80">
                  <span
                    className="me2-sched-dot h-1.5 w-1.5 shrink-0 rounded-full"
                    aria-hidden="true"
                  />
                  <span className="truncate">{eventTimeLabel(event)}</span>
                  {event.recurrence && (
                    <Repeat className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                  )}
                </div>
                <span
                  className={`mt-0.5 block font-semibold leading-tight ${
                    isCompact ? 'truncate text-[12px]' : 'line-clamp-3 text-[13px]'
                  }`}
                >
                  {event.title}
                </span>
                {!isCompact && heightPct >= 12 && event.location && (
                  <span className="mt-1 flex items-center gap-1 truncate text-[11px] opacity-75">
                    <MapPin className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{event.location}</span>
                  </span>
                )}
                {!isCompact && heightPct >= 12 && (
                  <span className="mt-auto flex items-center gap-1 truncate text-[10.5px] opacity-65">
                    <Clock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{event.calendarName}</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
