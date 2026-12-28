import React, { useMemo } from 'react';
import { CalendarDays, Clock, MapPin, Plus, Repeat } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { CALENDAR_COLORS } from '../../lib/calendarColors';
import {
  formatMonthDayYear,
  formatTimeOfDay,
  isSameDay,
  splitTimeRange,
} from '../../lib/datetime';
import type { PositionedEvent } from '../daily/calendarModel';
import {
  findDayFreeGaps,
  formatDecimalHour,
  formatDurationShort,
} from './scheduleHelpers';

interface ScheduleDayCanvasProps {
  date: Date;
  now: Date;
  entries: PositionedEvent[];
  selectedEventId?: string;
  onSelectEvent: (event: PositionedEvent) => void;
  onCreateAtSlot: (date: Date, startHour?: number) => void;
}

type DayCanvasItem =
  | { kind: 'event'; event: PositionedEvent }
  | {
      kind: 'gap';
      id: string;
      startHour: number;
      endHour: number;
      durationHours: number;
    };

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

  const canvasItems = useMemo<DayCanvasItem[]>(() => {
    const gaps = findDayFreeGaps(timed);
    const merged: DayCanvasItem[] = [];
    let gapIdx = 0;

    for (const ev of timed) {
      while (
        gapIdx < gaps.length &&
        gaps[gapIdx].endHour <= ev.startHour + 0.05
      ) {
        const g = gaps[gapIdx];
        merged.push({
          kind: 'gap',
          id: `gap-${g.startHour}-${g.endHour}`,
          ...g,
        });
        gapIdx += 1;
      }
      merged.push({ kind: 'event', event: ev });
    }

    while (gapIdx < gaps.length) {
      const g = gaps[gapIdx];
      merged.push({
        kind: 'gap',
        id: `gap-${g.startHour}-${g.endHour}`,
        ...g,
      });
      gapIdx += 1;
    }

    return merged;
  }, [timed]);

  return (
    <div className="me2-surface-card flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-[16px] font-bold tracking-tight text-ink">
              {date.toLocaleDateString(undefined, {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
              })}
            </h2>
            {isToday && (
              <span className="rounded-full bg-[var(--route-accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--route-accent-ink)]">
                Today
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[12px] tabular-nums text-ink-muted">
            {entries.length} {entries.length === 1 ? 'item' : 'items'} scheduled
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => onCreateAtSlot(date)}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add event
        </Button>
      </div>

      <div className="me2-scroll min-h-0 flex-1 overflow-y-auto px-4 py-3 pb-10">
        {allDay.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {allDay.map((event) => {
              const token = CALENDAR_COLORS[event.color];
              return (
                <button
                  key={event.id}
                  type="button"
                  onClick={() => onSelectEvent(event)}
                  className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold cursor-pointer ${token.surface} ${token.ink} ${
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
                  <span className="opacity-70">· All day</span>
                </button>
              );
            })}
          </div>
        )}

        {entries.length === 0 ? (
          <div className="flex h-full min-h-[220px] flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-surface-subtle px-4 py-8 text-center">
            <CalendarDays className="h-6 w-6 text-ink-muted" aria-hidden="true" />
            <p className="mt-2 text-[14px] font-semibold text-ink">Open day</p>
            <p className="mt-0.5 text-[12px] text-ink-muted">
              Nothing scheduled yet. Block deep work or add an event.
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => onCreateAtSlot(date, 9)}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Schedule 9:00 AM block
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            {canvasItems.map((item) => {
              if (item.kind === 'gap') {
                const mins = Math.round(item.durationHours * 60);
                return (
                  <div
                    key={item.id}
                    className="grid grid-cols-[64px_1fr] items-center gap-3"
                  >
                    <span className="text-right text-[11px] font-medium tabular-nums text-ink-faint">
                      {formatDecimalHour(item.startHour)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onCreateAtSlot(date, item.startHour)}
                      className="me2-schedule-hover-cell group flex items-center justify-between rounded-xl border border-dashed border-line bg-transparent px-3 py-1.5 text-left hover:border-[var(--route-accent-border)] hover:bg-[var(--route-accent-wash-strong)] cursor-pointer"
                    >
                      <span className="text-[12px] font-medium text-ink-muted transition-colors duration-200 group-hover:text-ink">
                        {formatDurationShort(mins)} free ·{' '}
                        {formatDecimalHour(item.startHour)} –{' '}
                        {formatDecimalHour(item.endHour)}
                      </span>
                      <span className="inline-flex translate-x-1 items-center gap-1 text-[11px] font-semibold text-[var(--route-accent)] opacity-0 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0 group-hover:opacity-100">
                        <Plus className="h-3 w-3" />
                        Book
                      </span>
                    </button>
                  </div>
                );
              }

              const { event } = item;
              const token = CALENDAR_COLORS[event.color];
              const [start, end] = splitTimeRange(event.timeRange);

              return (
                <div
                  key={event.id}
                  className="grid grid-cols-[64px_1fr] items-start gap-3"
                >
                  <div className="pt-2 text-right">
                    <div className="text-[12px] font-semibold tabular-nums text-ink-secondary">
                      {start || formatTimeOfDay(event.occurrenceStart)}
                    </div>
                    {end && (
                      <div className="text-[11px] tabular-nums text-ink-muted">
                        {end}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectEvent(event)}
                    className={`group relative rounded-xl border border-line-subtle px-3.5 py-2.5 text-left transition-all hover:-translate-y-[1px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] cursor-pointer ${token.surface} ${token.ink} ${
                      selectedEventId === event.id
                        ? 'ring-1 ring-[var(--route-accent)] border-[var(--route-accent)]'
                        : ''
                    }`}
                  >
                    <span
                      className={`absolute top-2.5 bottom-2.5 left-1.5 w-[3px] rounded-full ${token.dot}`}
                      aria-hidden="true"
                    />
                    <div className="pl-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[14px] font-semibold leading-snug">
                          {event.title}
                        </span>
                        {event.recurrence && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-surface/60 px-2 py-0.5 text-[11px] font-semibold">
                            <Repeat className="h-2.5 w-2.5" />
                            Repeats
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] opacity-80">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {event.calendarName} · {formatMonthDayYear(date, now)}
                        </span>
                        {event.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3" aria-hidden="true" />
                            <span className="truncate">{event.location}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
