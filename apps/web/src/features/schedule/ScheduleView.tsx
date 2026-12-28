import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useNow } from '../../hooks/useNow';
import {
  addDays,
  endOfDay,
  formatMonthDayYear,
  isSameDay,
  startOfDay,
} from '../../lib/datetime';
import { useWorkspace } from '../../state/WorkspaceContext';
import { CalendarMonthGrid } from '../daily/CalendarMonthGrid';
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
  findNextUpStatus,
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
  const [showAccountsPopover, setShowAccountsPopover] = useState(false);
  const accountsRef = useRef<HTMLDivElement | null>(null);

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

  const nextUp = useMemo(() => findNextUpStatus(entries, now), [entries, now]);
  const workload = useMemo(
    () => computeWorkloadStats(tasks, assignments, now),
    [tasks, assignments, now]
  );

  const monthName = anchorDate.toLocaleDateString(undefined, { month: 'long' });
  const weekStart = weekDays[0]?.date ?? anchorDate;
  const weekEnd = weekDays[6]?.date ?? anchorDate;
  const periodLabel =
    viewMode === 'day'
      ? `${isSameDay(anchorDate, today) ? 'Today · ' : ''}${dayEntries.length} ${
          dayEntries.length === 1 ? 'item' : 'items'
        }`
      : viewMode === 'month'
        ? `${monthCells
            .filter((c) => c.inMonth)
            .reduce((sum, c) => sum + c.events.length, 0)} events this month`
        : `${formatMonthDayYear(weekStart, now)} – ${formatMonthDayYear(
            weekEnd,
            now
          )}`;

  const isViewingToday =
    viewMode === 'week' || viewMode === 'overview'
      ? weekDays.some((d) => d.isToday)
      : viewMode === 'day'
        ? isSameDay(anchorDate, today)
        : anchorDate.getFullYear() === today.getFullYear() &&
          anchorDate.getMonth() === today.getMonth();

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
        if (showAccountsPopover) {
          setShowAccountsPopover(false);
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

  useEffect(() => {
    if (!showAccountsPopover) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        accountsRef.current &&
        !accountsRef.current.contains(event.target as Node)
      ) {
        setShowAccountsPopover(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [showAccountsPopover]);

  const activeModeIndex = VIEW_MODES.findIndex((m) => m.id === viewMode);
  const allAccountsHealthy =
    workspaceSyncAccounts.length > 0 &&
    workspaceSyncAccounts.every((a) => a.calendar_ok && a.tasks_ok);

  const todayDatePill = now.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <section className="flex h-full min-h-0 flex-1 flex-col overflow-hidden px-3 py-3 sm:px-4 lg:px-5 lg:py-4">
      <div className="mx-auto flex h-full min-h-0 w-full flex-col gap-3">
        {/* Clean monochrome header with singular accent */}
        <header className="me2-animate-stagger flex shrink-0 flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <div className="min-w-0">
              <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-ink-muted">
                {todayDatePill}
              </p>
              <div className="flex items-baseline gap-2">
                <h1 className="font-display truncate text-2xl font-bold tracking-[-0.03em] text-ink sm:text-[26px]">
                  {monthName} {anchorDate.getFullYear()}
                </h1>
                <span className="hidden font-mono text-[11.5px] font-medium tabular-nums text-ink-muted sm:inline">
                  · {periodLabel}
                </span>
              </div>
            </div>

            {/* Compact < Today > stepper */}
            <div className="flex items-center rounded-lg border border-line bg-surface p-0.5">
              <button
                type="button"
                onClick={() => shiftPeriod(-1)}
                aria-label="Previous period"
                title="Previous ([)"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setAnchorDate(new Date(now))}
                title="Jump to today (T)"
                className="inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12px] font-semibold text-ink transition-colors hover:bg-surface-hover cursor-pointer"
              >
                {!isViewingToday && (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-[var(--route-accent)]"
                    aria-hidden="true"
                  />
                )}
                Today
              </button>
              <button
                type="button"
                onClick={() => shiftPeriod(1)}
                aria-label="Next period"
                title="Next (])"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Ambient Live / Up Next pill */}
            {nextUp.event ? (
              <button
                type="button"
                onClick={() => setSelectedEvent(nextUp.event ?? null)}
                className="hidden max-w-[250px] items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[12px] font-medium text-ink-secondary transition-colors hover:border-line-strong hover:text-ink xl:inline-flex cursor-pointer"
                title="Click to inspect event"
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    nextUp.state === 'live'
                      ? 'bg-emerald-dot'
                      : 'bg-[var(--route-accent)]'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate tabular-nums">{nextUp.label}</span>
              </button>
            ) : (
              <span className="hidden items-center gap-1.5 rounded-full border border-line-subtle bg-surface-subtle px-2.5 py-1 text-[12px] text-ink-muted xl:inline-flex">
                <CheckCircle2
                  className="h-3 w-3 text-ink-muted"
                  aria-hidden="true"
                />
                <span>{nextUp.label}</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Sliding-pill segmented view switch */}
            <div
              role="group"
              aria-label="Calendar view mode"
              className="relative grid grid-cols-4 rounded-[10px] border border-line bg-surface-subtle p-0.5"
            >
              <span
                aria-hidden="true"
                style={{
                  transform: `translateX(${activeModeIndex * 100}%)`,
                }}
                className="me2-tab-pill pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc((100%-4px)/4)] rounded-lg bg-[var(--route-accent)]"
              />
              {VIEW_MODES.map((mode) => {
                const active = viewMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setViewMode(mode.id)}
                    aria-pressed={active}
                    title={`${mode.label} view (${mode.id[0].toUpperCase()})`}
                    className={`relative z-10 h-7 w-[66px] rounded-lg text-[12px] font-semibold transition-colors cursor-pointer ${
                      active ? 'text-white' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>

            {/* Compact Google Sync popover + trigger */}
            <div ref={accountsRef} className="relative flex items-center gap-1">
              {workspaceSyncAccounts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAccountsPopover((prev) => !prev)}
                  aria-expanded={showAccountsPopover}
                  title="Connected Google accounts"
                  className="hidden h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-[12px] font-medium text-ink-secondary transition-colors hover:border-line-strong hover:text-ink sm:inline-flex cursor-pointer"
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      allAccountsHealthy ? 'bg-emerald-dot' : 'bg-amber-dot'
                    }`}
                  />
                  <span className="tabular-nums">{lastGoogleSyncLabel}</span>
                </button>
              )}

              <Button
                variant="secondary"
                size="sm"
                onClick={syncGoogleWorkspace}
                disabled={isGoogleSyncing}
                aria-label="Sync Google Workspace"
                title="Sync Google Workspace"
                className="h-8 w-8 px-0"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-[var(--route-accent)] ${
                    isGoogleSyncing ? 'animate-spin' : ''
                  }`}
                  aria-hidden="true"
                />
              </Button>

              {showAccountsPopover && (
                <div className="me2-surface-popover me2-animate-popover absolute top-10 right-0 z-40 w-64 rounded-xl border p-2.5">
                  <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Synced Accounts
                  </p>
                  <ul className="mt-1.5 space-y-1">
                    {workspaceSyncAccounts.map((acct) => (
                      <li
                        key={acct.email}
                        className="flex items-center justify-between gap-2 rounded-lg bg-surface-subtle px-2 py-1.5 text-[12px]"
                      >
                        <span className="truncate font-medium text-ink">
                          {acct.email}
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                          <span
                            title={
                              acct.calendar_ok
                                ? 'Calendar synced'
                                : 'Calendar issue'
                            }
                            className={`h-1.5 w-1.5 rounded-full ${
                              acct.calendar_ok
                                ? 'bg-emerald-dot'
                                : 'bg-amber-dot'
                            }`}
                          />
                          <span
                            title={
                              acct.tasks_ok ? 'Tasks synced' : 'Tasks issue'
                            }
                            className={`h-1.5 w-1.5 rounded-full ${
                              acct.tasks_ok ? 'bg-emerald-dot' : 'bg-amber-dot'
                            }`}
                          />
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => openComposer(anchorDate)}
              title="New event (N)"
              className="h-8"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Event</span>
            </Button>

            <Button
              variant="primary"
              size="sm"
              onClick={() =>
                submitPrompt(
                  'Plan my week around my calendar events, open tasks, and upcoming Classroom deadlines.',
                  'productivity'
                )
              }
              className="h-8"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Plan week</span>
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
            />
          </div>
        ) : (
          <>
            {/* Mobile pane switcher for Week/Day/Month modes */}
            <div className="flex shrink-0 items-center justify-between gap-2 lg:hidden">
              <div className="inline-flex rounded-[10px] border border-line bg-surface-subtle p-0.5">
                <button
                  type="button"
                  onClick={() => setMobilePane('calendar')}
                  className={`rounded-lg px-3 py-1 text-[12px] font-semibold cursor-pointer ${
                    mobilePane === 'calendar'
                      ? 'bg-[var(--route-accent)] text-white'
                      : 'text-ink-muted'
                  }`}
                >
                  Calendar
                </button>
                <button
                  type="button"
                  onClick={() => setMobilePane('queue')}
                  className={`rounded-lg px-3 py-1 text-[12px] font-semibold cursor-pointer ${
                    mobilePane === 'queue'
                      ? 'bg-[var(--route-accent)] text-white'
                      : 'text-ink-muted'
                  }`}
                >
                  Tasks & Courses (
                  {workload.openTasks + workload.openAssignments})
                </button>
              </div>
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
                  <div className="me2-surface-card flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border">
                    <CalendarMonthGrid
                      cells={monthCells}
                      selectedEventId={selectedEvent?.id}
                      onSelectDay={(date) => {
                        setAnchorDate(date);
                        setViewMode('day');
                      }}
                      onSelectEvent={(ev) => setSelectedEvent(ev)}
                    />
                  </div>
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
