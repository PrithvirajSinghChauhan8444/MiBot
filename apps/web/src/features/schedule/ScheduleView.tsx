import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useNow } from '../../hooks/useNow';
import {
  addDays,
  endOfDay,
  formatMonthDayYear,
  startOfDay,
} from '../../lib/datetime';
import { useWorkspace } from '../../state/WorkspaceContext';
import './scheduleTheme.css';
import { ScheduleMonthGrid } from './ScheduleMonthGrid';
import {
  buildCalendarEntries,
  dayViewEntries,
  monthCellsFor,
  weekDaysFor,
  type PositionedEvent,
} from '../daily/calendarModel';
import { ScheduleActionDock } from './ScheduleActionDock';
import { ScheduleDayCanvas } from './ScheduleDayCanvas';
import { ScheduleMiniMonth } from './ScheduleMiniMonth';
import {
  EventComposerModal,
  EventInspectorModal,
} from './ScheduleOverlays';
import { ScheduleOverviewBoard } from './ScheduleOverviewBoard';
import { ScheduleWeekTimeline } from './ScheduleWeekTimeline';
import {
  computeWorkloadStats,
  expandScheduleEntrySpans,
} from './scheduleHelpers';

type CalendarViewMode = 'overview' | 'week' | 'day' | 'month';
type MobilePane = 'calendar' | 'queue';

const VIEW_MODES: { id: CalendarViewMode; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'week', label: 'Week' },
  { id: 'day', label: 'Day' },
  { id: 'month', label: 'Month' },
];

export const ScheduleView: React.FC = () => {
  const {
    scheduleEvents,
    tasks,
    assignments,
    workspaceSyncAccounts,
    addScheduleEvent,
    deleteScheduleEvent,
    submitPrompt,
    lastGoogleSyncLabel,
    isGoogleSyncing,
    syncGoogleWorkspace,
  } = useWorkspace();
  const now = useNow();
  const today = useMemo(() => startOfDay(now), [now]);

  const [viewMode, setViewMode] = useState<CalendarViewMode>('overview');
  const [mobilePane, setMobilePane] = useState<MobilePane>('calendar');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [selectedEvent, setSelectedEvent] = useState<PositionedEvent | null>(
    null
  );
  const [composerDraft, setComposerDraft] = useState<{
    date: Date;
    startHour?: number;
    key: string;
  } | null>(null);
  const [overviewReset, setOverviewReset] = useState<{
    run: () => void;
  } | null>(null);

  const handleOverviewResetReady = useCallback(
    (run: () => void, customized: boolean) => {
      setOverviewReset(customized ? { run } : null);
    },
    []
  );

  const range = useMemo(() => {
    const start = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
    start.setDate(start.getDate() - 7);
    const end = endOfDay(
      new Date(anchorDate.getFullYear(), anchorDate.getMonth() + 1, 0)
    );
    end.setDate(end.getDate() + 21);
    return { start, end };
  }, [anchorDate]);

  const entries = useMemo(
    () =>
      expandScheduleEntrySpans(
        buildCalendarEntries(scheduleEvents, range.start, range.end),
        scheduleEvents
      ),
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

  const workload = useMemo(
    () => computeWorkloadStats(tasks, assignments, now),
    [tasks, assignments, now]
  );

  const shiftPeriod = (delta: number) => {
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
      return addDays(prev, viewMode === 'day' ? delta : delta * 7);
    });
  };

  const shiftMonth = (delta: number) => {
    setAnchorDate((prev) => {
      const first = new Date(prev.getFullYear(), prev.getMonth() + delta, 1);
      const lastDay = new Date(
        first.getFullYear(),
        first.getMonth() + 1,
        0
      ).getDate();
      first.setDate(Math.min(prev.getDate(), lastDay));
      return first;
    });
  };

  const openComposer = (date: Date, startHour?: number) => {
    setSelectedEvent(null);
    setComposerDraft({
      date,
      startHour,
      key: `${date.toISOString()}-${startHour ?? 'auto'}-${Date.now()}`,
    });
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (composerDraft) {
          setComposerDraft(null);
          return;
        }
        if (selectedEvent) {
          setSelectedEvent(null);
          return;
        }
        return;
      }

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const key = event.key.toLowerCase();
      if (key === 'o') setViewMode('overview');
      else if (key === 'w') setViewMode('week');
      else if (key === 'd') setViewMode('day');
      else if (key === 'm') setViewMode('month');
      else if (key === 't') setAnchorDate(new Date(now));
      else if (key === 'n') {
        event.preventDefault();
        openComposer(anchorDate);
      } else if (key === '[') shiftPeriod(-1);
      else if (key === ']') shiftPeriod(1);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const allAccountsHealthy =
    workspaceSyncAccounts.length > 0 &&
    workspaceSyncAccounts.every((a) => a.calendar_ok && a.tasks_ok);

  return (
    <section className="me2-schedule-page flex h-full min-h-0 flex-1 flex-col overflow-hidden px-3 py-3 sm:px-4 lg:px-5 lg:py-4">
      <div className="mx-auto flex h-full min-h-0 w-full flex-col gap-4">
        <header className="me2-animate-stagger flex shrink-0 flex-nowrap items-center justify-between gap-3 overflow-x-auto">
          <div className="flex min-w-0 flex-nowrap items-center gap-3">
            <h1 className="font-display truncate text-[30px] font-bold leading-none tracking-[-0.045em] text-ink sm:text-[38px]">
              Schedule
            </h1>

            <div className="flex items-center gap-0.5 rounded-full border border-line bg-surface/75 p-1">
              <button
                type="button"
                onClick={() => shiftPeriod(-1)}
                aria-label="Previous period"
                title="Previous ([)"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setAnchorDate(new Date(now))}
                title="Jump to today (T)"
                className="inline-flex h-7 items-center rounded-full px-2.5 text-[12px] font-semibold text-ink transition-colors hover:bg-surface-hover cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => shiftPeriod(1)}
                aria-label="Next period"
                title="Next (])"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="flex shrink-0 flex-nowrap items-center gap-2">
            {viewMode === 'overview' && overviewReset && (
              <button
                type="button"
                onClick={overviewReset.run}
                title="Reset layout"
                aria-label="Reset layout"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface/80 text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-hover hover:text-ink cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <div className="relative">
              <select
                value={viewMode}
                onChange={(event) =>
                  setViewMode(event.target.value as CalendarViewMode)
                }
                aria-label="Calendar view"
                title="Calendar view (O/W/D/M)"
                className="h-8 appearance-none rounded-full border border-line bg-surface/80 pr-7 pl-3 text-[12px] font-semibold text-ink cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)]"
              >
                {VIEW_MODES.map((mode) => (
                  <option key={mode.id} value={mode.id}>
                    {mode.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
            </div>

            <button
              type="button"
              onClick={syncGoogleWorkspace}
              disabled={isGoogleSyncing}
              aria-label="Sync Google Workspace"
              title={
                lastGoogleSyncLabel
                  ? `Sync Google Workspace · ${lastGoogleSyncLabel}`
                  : 'Sync Google Workspace'
              }
              className="relative inline-flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface/80 text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  isGoogleSyncing ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              />
              {workspaceSyncAccounts.length > 0 && (
                <span
                  className={`absolute right-1 bottom-1 h-1.5 w-1.5 rounded-full ${
                    allAccountsHealthy ? 'bg-emerald-dot' : 'bg-amber-dot'
                  }`}
                  aria-hidden="true"
                />
              )}
            </button>

            <button
              type="button"
              onClick={() => openComposer(anchorDate)}
              title="New event (N)"
              className="inline-flex h-8 max-sm:h-11 max-sm:min-w-[44px] items-center justify-center gap-1.5 rounded-full bg-[#f2f2f2] px-3.5 max-sm:px-3 text-[12px] font-semibold text-[#111111] transition-opacity hover:opacity-90 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-surface light:bg-[#111111] light:text-white"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Add event</span>
              <span className="sr-only sm:hidden">Add event</span>
            </button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                submitPrompt(
                  'Plan my week around my calendar events, open tasks, and upcoming Classroom deadlines.',
                  'productivity'
                )
              }
              className="h-8 max-sm:h-11 max-sm:min-w-[44px] max-sm:px-3 rounded-full px-3.5"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Plan week</span>
              <span className="sr-only sm:hidden">Plan week</span>
            </Button>
          </div>
        </header>

        {/* Main stage */}
        {viewMode === 'overview' ? (
          <div
            className="me2-animate-stagger flex min-h-0 flex-1 flex-col"
            style={{ animationDelay: '35ms' }}
          >
            <ScheduleOverviewBoard
              now={now}
              anchorDate={anchorDate}
              entries={entries}
              monthCells={monthCells}
              selectedEventId={selectedEvent?.id}
              onSelectDay={(date) => setAnchorDate(date)}
              onOpenDayView={(date) => {
                setAnchorDate(date);
                setViewMode('day');
              }}
              onShiftMonth={shiftMonth}
              onSelectEvent={(ev) => setSelectedEvent(ev)}
              onCreateEvent={(date, hour) => openComposer(date, hour)}
              onLayoutResetReady={handleOverviewResetReady}
            />
          </div>
        ) : (
          <>
            {/* Mobile pane switcher for Week/Day/Month modes */}
            <div className="flex shrink-0 items-center lg:hidden">
              <select
                value={mobilePane}
                onChange={(event) =>
                  setMobilePane(event.target.value as MobilePane)
                }
                aria-label="Schedule pane"
                className="h-8 rounded-full border border-line bg-surface-subtle px-3 text-[12px] font-semibold text-ink cursor-pointer"
              >
                <option value="calendar">Calendar</option>
                <option value="queue">
                  Tasks &amp; Courses (
                  {workload.openTasks + workload.openAssignments})
                </option>
              </select>
            </div>

            <div
              className="me2-animate-stagger flex min-h-0 flex-1 gap-3"
              style={{ animationDelay: '35ms' }}
            >
              <div
                className={`min-h-0 min-w-0 flex-1 flex-col ${
                  mobilePane === 'calendar' ? 'flex' : 'hidden lg:flex'
                }`}
              >
                {viewMode === 'week' && (
                  <ScheduleWeekTimeline
                    days={weekDays}
                    now={now}
                    selectedEventId={selectedEvent?.id}
                    onSelectDay={(date) => {
                      setAnchorDate(date);
                      setViewMode('day');
                    }}
                    onSelectEvent={(ev) => setSelectedEvent(ev)}
                    onCreateAtSlot={(date, hour) => openComposer(date, hour)}
                  />
                )}

                {viewMode === 'day' && (
                  <ScheduleDayCanvas
                    date={anchorDate}
                    now={now}
                    entries={dayEntries}
                    selectedEventId={selectedEvent?.id}
                    onSelectEvent={(ev) => setSelectedEvent(ev)}
                    onCreateAtSlot={(date, hour) => openComposer(date, hour)}
                  />
                )}

                {viewMode === 'month' && (
                  <ScheduleMonthGrid
                    cells={monthCells}
                    selectedEventId={selectedEvent?.id}
                    onSelectDay={(date) => {
                      setAnchorDate(date);
                      setViewMode('day');
                    }}
                    onSelectEvent={(ev) => setSelectedEvent(ev)}
                  />
                )}
              </div>

              <aside
                className={`min-h-0 shrink-0 flex-col gap-3 ${
                  mobilePane === 'queue'
                    ? 'flex w-full'
                    : 'hidden lg:flex lg:w-[328px] xl:w-[364px]'
                }`}
              >
                <ScheduleMiniMonth
                  anchorDate={anchorDate}
                  cells={monthCells}
                  highlightWeek={viewMode === 'week'}
                  onSelectDay={(date) => {
                    setAnchorDate(date);
                    if (mobilePane === 'queue') setMobilePane('calendar');
                  }}
                  onShiftMonth={shiftMonth}
                />

                <ScheduleActionDock now={now} />
              </aside>
            </div>
          </>
        )}
      </div>

      {/* Floating Event Inspector (zero layout shift) */}
      {selectedEvent && (
        <EventInspectorModal
          event={selectedEvent}
          now={now}
          onClose={() => setSelectedEvent(null)}
          onDelete={(eventId) => deleteScheduleEvent(eventId)}
          onOpenDay={(date) => {
            setAnchorDate(date);
            setViewMode('day');
          }}
          onAskAssistant={(ev) =>
            submitPrompt(
              `Help me prepare for "${ev.title}" (${
                ev.allDay ? 'All day' : ev.timeRange
              } on ${formatMonthDayYear(ev.date, now)}${
                ev.location ? ` at ${ev.location}` : ''
              }).`,
              'productivity'
            )
          }
        />
      )}

      {/* Floating Quick Event Composer (zero layout shift) */}
      {composerDraft && (
        <EventComposerModal
          defaultDate={composerDraft.date}
          defaultStartHour={composerDraft.startHour}
          composerKey={composerDraft.key}
          onClose={() => setComposerDraft(null)}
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
            setComposerDraft(null);
          }}
        />
      )}
    </section>
  );
};
