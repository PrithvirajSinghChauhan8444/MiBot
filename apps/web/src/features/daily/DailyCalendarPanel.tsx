import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  MapPin,
  Plus,
  Repeat,
  X,
} from 'lucide-react';
import { springOrInstant, SPRING_LAYOUT } from '../../lib/motion';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ConfirmIconButton } from '../../components/ui/ConfirmIconButton';
import { useWorkspace } from '../../state/WorkspaceContext';
import { useNow } from '../../hooks/useNow';
import { CALENDAR_COLORS } from '../../lib/calendarColors';
import {
  addDays,
  endOfDay,
  formatMonthDayYear,
  isSameDay,
  startOfDay,
} from '../../lib/datetime';
import {
  buildCalendarEntries,
  dayViewEntries,
  monthCellsFor,
  weekDaysFor,
  type PositionedEvent,
} from './calendarModel';
import { CalendarWeekGrid } from './CalendarWeekGrid';
import { CalendarMonthGrid } from './CalendarMonthGrid';
import { CalendarDayList } from './CalendarDayList';
import { EventComposer } from '../schedule/EventComposer';

type CalendarViewMode = 'day' | 'week' | 'month';

interface DailyCalendarPanelProps {
  /** "split" pins the week time grid beside the month grid. */
  layout?: 'full' | 'split';
  /** Optional content stacked under the month grid in split layout. */
  sideExtra?: React.ReactNode;
}

export const DailyCalendarPanel: React.FC<DailyCalendarPanelProps> = ({
  layout = 'full',
  sideExtra,
}) => {
  const { scheduleEvents, addScheduleEvent, deleteScheduleEvent } =
    useWorkspace();
  const prefersReducedMotion = useReducedMotion();
  const now = useNow();
  const today = startOfDay(now);

  const [viewMode, setViewMode] = useState<CalendarViewMode>('week');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [showAdd, setShowAdd] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<PositionedEvent | null>(
    null
  );
  const [isWide, setIsWide] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(min-width: 1280px)').matches
  );

  useEffect(() => {
    const query = window.matchMedia('(min-width: 1280px)');
    const handleChange = () => setIsWide(query.matches);
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, []);

  const range = useMemo(() => {
    const start = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
    start.setDate(start.getDate() - 7);
    const end = endOfDay(
      new Date(anchorDate.getFullYear(), anchorDate.getMonth() + 1, 0)
    );
    end.setDate(end.getDate() + 7);
    return { start, end };
  }, [anchorDate]);

  const entries = useMemo(
    () => buildCalendarEntries(scheduleEvents, range.start, range.end),
    [scheduleEvents, range]
  );
  const weekDays = useMemo(
    () => weekDaysFor(anchorDate, entries, today),
    [anchorDate, entries, today]
  );
  const monthCells = useMemo(
    () => monthCellsFor(anchorDate, entries, today),
    [anchorDate, entries, today]
  );
  const dayEntries = useMemo(
    () => dayViewEntries(entries, anchorDate),
    [entries, anchorDate]
  );

  const monthName = anchorDate.toLocaleDateString(undefined, {
    month: 'long',
  });
  const weekStart = weekDays[0]?.date ?? anchorDate;
  const weekEnd = weekDays[6]?.date ?? anchorDate;
  const weekLabel = `${formatMonthDayYear(weekStart, now)} – ${formatMonthDayYear(
    weekEnd,
    now
  )}`;
  const weekEventCount = weekDays.reduce(
    (total, day) => total + day.events.length,
    0
  );
  const monthEventCount = monthCells
    .filter((cell) => cell.inMonth)
    .reduce((total, cell) => total + cell.events.length, 0);

  const summary =
    viewMode === 'day'
      ? `${isSameDay(anchorDate, today) ? 'Today · ' : ''}${dayEntries.length} ${
          dayEntries.length === 1 ? 'item' : 'items'
        }`
      : viewMode === 'month'
        ? `${monthName} · ${monthEventCount} ${
            monthEventCount === 1 ? 'event' : 'events'
          }`
        : `${weekLabel} · ${weekEventCount} ${
            weekEventCount === 1 ? 'event' : 'events'
          }`;

  const shift = (delta: number) => {
    setAnchorDate((prev) => {
      if (viewMode === 'month') {
        const first = new Date(prev.getFullYear(), prev.getMonth() + delta, 1);
        const lastDay = new Date(
          first.getFullYear(),
          first.getMonth() + 1,
          0
        ).getDate();
        first.setDate(Math.min(prev.getDate(), lastDay));
        return first;
      }
      return addDays(prev, viewMode === 'week' ? delta * 7 : delta);
    });
  };

  const goToday = () => setAnchorDate(new Date(now));

  const handleSelectDay = (date: Date) => {
    setAnchorDate(date);
    if (viewMode !== 'day') {
      setViewMode('day');
    }
  };

  const handleSelectEvent = (event: PositionedEvent) => {
    setSelectedEvent(event);
    setAnchorDate(event.date);
    setViewMode('day');
  };

  const renderViewSwitch = () => (
    <div className="inline-flex shrink-0 rounded-[10px] border border-line bg-surface-inset p-0.5">
      {(['day', 'week', 'month'] as const).map((mode) => {
        const active = viewMode === mode;
        return (
          <button
            key={mode}
            type="button"
            onClick={() => setViewMode(mode)}
            aria-pressed={active}
            className={`me2-pressable-soft relative isolate h-8 rounded-lg px-2.5 text-[14px] font-semibold capitalize cursor-pointer max-sm:h-10 ${
              active ? 'text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {active && (
              <motion.span
                layoutId="me2-calendar-view-pill"
                aria-hidden="true"
                className="absolute inset-0 -z-10 rounded-lg bg-[var(--route-accent)] shadow-[0_1px_3px_rgba(20,23,31,0.08)]"
                transition={springOrInstant(prefersReducedMotion, SPRING_LAYOUT)}
              />
            )}
            <span className="relative z-10">{mode}</span>
          </button>
        );
      })}
    </div>
  );

  const splitMode = layout === 'split' && isWide && viewMode === 'week';

  return (
    <div
      className={
        splitMode
          ? 'flex h-full min-h-0 flex-col gap-3'
          : 'me2-surface-card relative flex h-full min-h-0 flex-col overflow-hidden rounded-[18px] border bg-surface-input'
      }
    >
      <div
        className={
          splitMode
            ? 'flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface-input px-4 py-3'
            : 'flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3'
        }
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h2 className="truncate text-[19px] font-bold tracking-tight text-ink">
 {monthName}
            </h2>
            <span className="text-[15px] font-medium tabular-nums text-ink-muted">
 {anchorDate.getFullYear()}
            </span>
            <span className="hidden text-[14px] tabular-nums text-ink-muted md:inline">
              · {summary}
            </span>
          </div>
          <p className="mt-0.5 text-[14px] tabular-nums text-ink-muted md:hidden">
 {summary}
          </p>
        </div>

        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
          <div className="flex items-center rounded-[10px] border border-line bg-surface p-0.5 shadow-[0_1px_2px_rgba(20,23,31,0.03)]">
            <button
              type="button"
              onClick={() => shift(-1)}
              aria-label={
                viewMode === 'month'
                  ? 'Previous month'
                  : viewMode === 'day'
                    ? 'Previous day'
                    : 'Previous week'
              }
              className="me2-pressable inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-inset hover:text-ink cursor-pointer max-sm:h-10 max-sm:w-10"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="me2-pressable h-8 rounded-lg px-2.5 text-[14px] font-semibold text-ink-secondary hover:bg-surface-inset hover:text-ink cursor-pointer max-sm:h-10"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => shift(1)}
              aria-label={
                viewMode === 'month'
                  ? 'Next month'
                  : viewMode === 'day'
                    ? 'Next day'
                    : 'Next week'
              }
              className="me2-pressable inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-inset hover:text-ink cursor-pointer max-sm:h-10 max-sm:w-10"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {renderViewSwitch()}
          <label className="sr-only" htmlFor="schedule-date-picker">Go to date</label>
          <input
            id="schedule-date-picker"
            type="date"
            value={`${anchorDate.getFullYear()}-${String(anchorDate.getMonth() + 1).padStart(2, '0')}-${String(anchorDate.getDate()).padStart(2, '0')}`}
            onChange={(event) => {
              if (!event.target.value) return;
              const [year, month, day] = event.target.value.split('-').map(Number);
              setAnchorDate(new Date(year, month - 1, day));
              setViewMode('day');
            }}
            className="hidden h-8 max-w-[132px] rounded-lg border border-line bg-surface-card px-2 text-[14px] text-ink [color-scheme:inherit] sm:block"
          />

          <Button
            variant="primary"
            size="sm"
            onClick={() => setShowAdd((prev) => !prev)}
            aria-expanded={showAdd}
            className="rounded-[9px] max-sm:h-10"
          >
 {showAdd ? (
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
 {showAdd ? 'Close' : 'Event'}
            </span>
          </Button>
        </div>
      </div>

 {showAdd && (
        <EventComposer
          className={`me2-animate-popover shrink-0 ${splitMode ? '' : 'm-3'}`}
          defaultDate={anchorDate}
          submitLabel="Add event"
          autoFocusTitle
          onCancel={() => setShowAdd(false)}
          onCreate={(input) => {
            addScheduleEvent({
              title: input.title,
              timeRange: input.timeRange,
              dayLabel: input.dayLabel,
              calendarName: 'Personal Schedule',
              color: input.color,
              location: input.location,
              startIso: input.startIso,
              recurrence: input.recurrence,
            });
            const start = new Date(input.startIso);
            if (!Number.isNaN(start.getTime())) setAnchorDate(start);
            setShowAdd(false);
          }}
        />
      )}

 {selectedEvent && (
        <div className={`shrink-0 rounded-2xl border border-[var(--route-accent-border)] bg-[var(--route-accent-wash)] p-3 ${splitMode ? '' : 'mx-3 mt-3'}`}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    CALENDAR_COLORS[selectedEvent.color].dot
                  }`}
                  aria-hidden="true"
                />
                <p className="truncate text-[15px] font-bold text-ink">
 {selectedEvent.title}
                </p>
 {selectedEvent.recurrence && (
                  <Badge tone="iris">
                    <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                    Repeats
                  </Badge>
                )}
              </div>
              <p className="mt-1 text-[14px] font-medium tabular-nums text-ink-secondary">
 {selectedEvent.allDay
                  ? 'All day'
                  : selectedEvent.timeRange}{' '}
                · {selectedEvent.calendarName} ·{' '}
 {formatMonthDayYear(selectedEvent.date, now)}
              </p>
 {selectedEvent.location && (
                <p className="mt-1 flex items-center gap-1 text-[14px] text-ink-muted">
                  <MapPin className="h-3 w-3" aria-hidden="true" />
                  <span className="truncate">{selectedEvent.location}</span>
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
 {selectedEvent.source !== 'google_calendar' && (
                <ConfirmIconButton
                  label={selectedEvent.title}
                  onConfirm={() => {
                    deleteScheduleEvent(selectedEvent.eventId);
                    setSelectedEvent(null);
                  }}
                />
              )}
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                aria-label="Close event details"
                className="me2-pressable inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-[var(--route-accent-soft)] hover:text-ink cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {splitMode ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 xl:flex-row">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line bg-surface-input">
            <CalendarWeekGrid
              days={weekDays}
              now={now}
              selectedEventId={selectedEvent?.id}
              onSelectDay={handleSelectDay}
              onSelectEvent={handleSelectEvent}
            />
          </div>
          <aside className="me2-scroll flex min-h-0 shrink-0 flex-col gap-3 overflow-y-auto pr-0.5 pb-1 xl:w-[34%] xl:min-w-[310px] xl:max-w-[400px]">
            <div className="shrink-0 overflow-hidden rounded-2xl border border-line bg-surface-input">
              <CalendarMonthGrid
                cells={monthCells}
                selectedEventId={selectedEvent?.id}
                onSelectDay={handleSelectDay}
                onSelectEvent={handleSelectEvent}
              />
            </div>
 {sideExtra}
          </aside>
        </div>
      ) : (
        <div
          key={viewMode}
          className="me2-panel-switch flex min-h-0 flex-1 flex-col"
        >
 {viewMode === 'week' && (
            <CalendarWeekGrid
              days={weekDays}
              now={now}
              selectedEventId={selectedEvent?.id}
              onSelectDay={handleSelectDay}
              onSelectEvent={handleSelectEvent}
            />
          )}
 {viewMode === 'day' && (
            <CalendarDayList
              date={anchorDate}
              now={now}
              entries={dayEntries}
              selectedEventId={selectedEvent?.id}
              onSelectEvent={handleSelectEvent}
              onAdd={() => setShowAdd(true)}
            />
          )}
 {viewMode === 'month' && (
            <CalendarMonthGrid
              cells={monthCells}
              selectedEventId={selectedEvent?.id}
              onSelectDay={handleSelectDay}
              onSelectEvent={handleSelectEvent}
            />
          )}
        </div>
      )}
    </div>
  );
};
