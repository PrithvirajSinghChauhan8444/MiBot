import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  MapPin,
  Plus,
  Repeat,
  RotateCcw,
  X,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { ConfirmIconButton } from '../../components/ui/ConfirmIconButton';
import { DueBadge } from '../../components/ui/DueBadge';
import { CALENDAR_COLORS } from '../../lib/calendarColors';
import {
  combineDateAndTime,
  dueUrgency,
  formatMonthDayYear,
  formatTimeOfDay,
  isSameDay,
  parseDue,
  startOfDay,
  toDateInputValue,
} from '../../lib/datetime';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { CourseAssignment, TodoTask } from '../../types/memory';
import type { MonthCell, PositionedEvent } from '../daily/calendarModel';
import {
  type CornerResizeEdges,
  ScheduleBoxFrame,
  type ScheduleCorner,
  ScheduleTilingSplitter,
} from './ScheduleBoxFrame';
import { ScheduleInteractiveCalendar } from './ScheduleInteractiveCalendar';
import {
  BOX_MIN_SIZES,
  DEFAULT_SCHEDULE_LAYOUT,
  isDefaultScheduleLayout,
  loadScheduleLayout,
  MAX_BOX_WEIGHT,
  MAX_EXPANDED_RIGHT_RATIO,
  MAX_LEFT_RATIO,
  MAX_PAIR_SPLIT_RATIO,
  MAX_TOP_RATIO,
  MIN_BOX_WEIGHT,
  MIN_EXPANDED_RIGHT_RATIO,
  MIN_LEFT_RATIO,
  MIN_PAIR_SPLIT_RATIO,
  MIN_TOP_RATIO,
  moveScheduleBox,
  resetScheduleLayout,
  saveScheduleLayout,
  type ScheduleBoxId,
  type ScheduleLayoutState,
} from './scheduleLayoutStorage';
import {
  buildDayMarkersMap,
  computeWorkloadStats,
  getDayMarkersForDate,
  getUpcomingScheduleEvents,
  splitAssignmentsByRecency,
} from './scheduleHelpers';

type TaskFilter = 'open' | 'due' | 'done' | 'google';
type CourseTab = 'active' | 'undated' | 'archived' | 'done';
type NarrowSection = 'calendar' | 'tasks' | 'courses';

interface ScheduleOverviewBoardProps {
  now: Date;
  anchorDate: Date;
  entries: PositionedEvent[];
  monthCells: MonthCell[];
  selectedEventId?: string;
  onSelectDay: (date: Date) => void;
  onOpenDayView: (date: Date) => void;
  onShiftMonth: (delta: number) => void;
  onSelectEvent: (event: PositionedEvent) => void;
  onCreateEvent: (date: Date, startHour?: number) => void;
}

function relativeEventTag(eventDate: Date, now: Date): string {
  const today = startOfDay(now).getTime();
  const target = startOfDay(eventDate).getTime();
  const diffDays = Math.round((target - today) / (24 * 60 * 60 * 1000));
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  if (diffDays > 1 && diffDays <= 14) return `In ${diffDays}d`;
  if (diffDays === -1) return 'Yesterday';
  return formatMonthDayYear(eventDate, now);
}

const LoadMoreBar: React.FC<{
  visibleCount: number;
  initialCount: number;
  batchSize: number;
  totalItems: number;
  onLoadMore: () => void;
  onShowLess: () => void;
  avoidFloatingAction?: boolean;
}> = ({
  visibleCount,
  initialCount,
  batchSize,
  totalItems,
  onLoadMore,
  onShowLess,
  avoidFloatingAction = false,
}) => {
  if (totalItems === 0 || totalItems <= initialCount) return null;
  const clampedVisible = Math.min(visibleCount, totalItems);
  const remaining = Math.max(0, totalItems - clampedVisible);
  const nextBatch = Math.min(batchSize, remaining);
  const canCollapse = clampedVisible > initialCount;

  return (
    <div
      className={`flex shrink-0 flex-wrap items-center gap-2 border-t border-line-subtle bg-surface-subtle/50 px-3.5 py-2 ${
        avoidFloatingAction ? 'justify-start lg:pr-36' : 'justify-between'
      }`}
    >
      <div className="flex items-center gap-1.5">
        {remaining > 0 && (
          <button
            type="button"
            onClick={onLoadMore}
            className="inline-flex h-6 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-[11px] font-semibold text-ink transition-colors hover:border-[var(--route-accent)] hover:text-[var(--route-accent-ink)] cursor-pointer"
          >
            <span>Load {nextBatch} more</span>
            <span className="font-mono text-[10px] font-medium text-ink-muted">
              ({remaining} left)
            </span>
          </button>
        )}
        {canCollapse && (
          <button
            type="button"
            onClick={onShowLess}
            className="inline-flex h-6 items-center rounded-lg px-2 text-[11px] font-medium text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
          >
            Show less
          </button>
        )}
      </div>
      <span className="font-mono text-[10px] tabular-nums text-ink-muted">
        {clampedVisible}/{totalItems}
      </span>
    </div>
  );
};

export const ScheduleOverviewBoard: React.FC<ScheduleOverviewBoardProps> = ({
  now,
  anchorDate,
  entries,
  monthCells,
  selectedEventId,
  onSelectDay,
  onOpenDayView,
  onShiftMonth,
  onSelectEvent,
  onCreateEvent,
}) => {
  const {
    tasks,
    assignments,
    toggleTask,
    deleteTask,
    addTask,
    isGoogleSyncing,
  } = useWorkspace();

  const [calendarExpanded, setCalendarExpanded] = useState(false);
  const [narrowSection, setNarrowSection] = useState<NarrowSection>('calendar');
  const [compactRightTab, setCompactRightTab] = useState<'tasks' | 'courses'>(
    'tasks'
  );

  const [layout, setLayout] = useState<ScheduleLayoutState>(() =>
    loadScheduleLayout()
  );
  const [draggedBoxId, setDraggedBoxId] = useState<ScheduleBoxId | null>(null);
  const [dropTargetBoxId, setDropTargetBoxId] = useState<ScheduleBoxId | null>(
    null
  );
  const [activeSplitter, setActiveSplitter] = useState<string | null>(null);
  const [limitSplitter, setLimitSplitter] = useState<string | null>(null);
  const [activeCorner, setActiveCorner] = useState<{
    boxId: ScheduleBoxId;
    corner: ScheduleCorner;
  } | null>(null);
  const boardRowRef = useRef<HTMLDivElement | null>(null);
  const leftColRef = useRef<HTMLDivElement | null>(null);
  const rightColRef = useRef<HTMLDivElement | null>(null);
  const pairRowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    saveScheduleLayout(layout);
  }, [layout]);

  const layoutCustomized = useMemo(
    () => !isDefaultScheduleLayout(layout),
    [layout]
  );

  const isResizingAny = activeSplitter !== null || activeCorner !== null;
  const isVerticalBoard = !calendarExpanded && layout.orientation === 'vertical';

  const startTilingDrag = (
    splitterId: string,
    onMoveFrame: (moveEvent: PointerEvent) => boolean,
    cornerInfo?: { boxId: ScheduleBoxId; corner: ScheduleCorner }
  ) => {
    setActiveSplitter(splitterId);
    setLimitSplitter(null);
    if (cornerInfo) setActiveCorner(cornerInfo);

    const onMove = (moveEvent: PointerEvent) => {
      const hitLimit = onMoveFrame(moveEvent);
      setLimitSplitter(hitLimit ? splitterId : null);
    };

    const onUp = () => {
      setActiveSplitter(null);
      setLimitSplitter(null);
      setActiveCorner(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleDropOnBox = (e: React.DragEvent, targetId: ScheduleBoxId) => {
    e.preventDefault();
    e.stopPropagation();
    const sourceId =
      draggedBoxId ?? (e.dataTransfer.getData('text/plain') as ScheduleBoxId);
    setDraggedBoxId(null);
    setDropTargetBoxId(null);
    if (!sourceId || sourceId === targetId) return;

    setLayout((prev) => {
      const targetColumn = prev.leftOrder.includes(targetId) ? 'left' : 'right';
      const targetList =
        targetColumn === 'left' ? prev.leftOrder : prev.rightOrder;
      const targetIndex = targetList.indexOf(targetId);
      return moveScheduleBox(
        prev,
        sourceId,
        targetColumn,
        targetIndex >= 0 ? targetIndex : undefined
      );
    });
  };

  const handleDropOnColumn = (
    e: React.DragEvent,
    targetColumn: 'left' | 'right'
  ) => {
    e.preventDefault();
    const sourceId =
      draggedBoxId ?? (e.dataTransfer.getData('text/plain') as ScheduleBoxId);
    setDraggedBoxId(null);
    setDropTargetBoxId(null);
    if (!sourceId) return;
    setLayout((prev) => moveScheduleBox(prev, sourceId, targetColumn));
  };

  const buildMainSplitUpdater = (): ((moveEvent: PointerEvent) => boolean) | null => {
    const container = boardRowRef.current;
    if (!container) return null;

    const bounds = container.getBoundingClientRect();

    if (calendarExpanded) {
      const totalWidth = Math.max(1, bounds.width);
      const minRightPx = Math.max(
        280,
        ...['selectedDay', 'tasks', 'classroom'].map(
          (id) => BOX_MIN_SIZES[id as ScheduleBoxId].minWidthPx
        )
      );
      const minLeftPx = 360;
      const minRatio = Math.max(
        MIN_EXPANDED_RIGHT_RATIO,
        minRightPx / totalWidth
      );
      const maxRatio = Math.min(
        MAX_EXPANDED_RIGHT_RATIO,
        1 - minLeftPx / totalWidth
      );

      return (moveEvent: PointerEvent) => {
        const rawRatio = (bounds.right - moveEvent.clientX) / totalWidth;
        const clamped = Math.min(maxRatio, Math.max(minRatio, rawRatio));
        setLayout((prev) =>
          Math.abs(prev.expandedRightWidthRatio - clamped) < 0.001
            ? prev
            : { ...prev, expandedRightWidthRatio: clamped }
        );
        return rawRatio <= minRatio || rawRatio >= maxRatio;
      };
    }

    if (layout.orientation === 'vertical') {
      const totalHeight = Math.max(1, bounds.height);
      const topMinPx = Math.max(
        180,
        ...layout.leftOrder.map((id) => BOX_MIN_SIZES[id].minHeightPx)
      );
      const bottomMinPx = Math.max(
        180,
        ...layout.rightOrder.map((id) => BOX_MIN_SIZES[id].minHeightPx)
      );
      const minRatio = Math.max(MIN_TOP_RATIO, topMinPx / totalHeight);
      const maxRatio = Math.min(MAX_TOP_RATIO, 1 - bottomMinPx / totalHeight);

      return (moveEvent: PointerEvent) => {
        const rawRatio = (moveEvent.clientY - bounds.top) / totalHeight;
        const clamped = Math.min(
          Math.max(minRatio, maxRatio),
          Math.max(minRatio, rawRatio)
        );
        setLayout((prev) =>
          Math.abs(prev.topHeightRatio - clamped) < 0.001
            ? prev
            : { ...prev, topHeightRatio: clamped }
        );
        return rawRatio <= minRatio || rawRatio >= maxRatio;
      };
    }

    const totalWidth = Math.max(1, bounds.width);
    const leftMinPx = Math.max(
      276,
      ...layout.leftOrder.map((id) => BOX_MIN_SIZES[id].minWidthPx)
    );
    const hasPair =
      layout.rightOrder.includes('tasks') &&
      layout.rightOrder.includes('classroom');
    const rightMinPx = Math.max(
      hasPair && totalWidth >= 1280 ? 520 : 280,
      ...layout.rightOrder.map((id) => BOX_MIN_SIZES[id].minWidthPx)
    );
    const minRatio = Math.max(MIN_LEFT_RATIO, leftMinPx / totalWidth);
    const maxRatio = Math.min(MAX_LEFT_RATIO, 1 - rightMinPx / totalWidth);

    return (moveEvent: PointerEvent) => {
      const rawRatio = (moveEvent.clientX - bounds.left) / totalWidth;
      const clamped = Math.min(
        Math.max(minRatio, maxRatio),
        Math.max(minRatio, rawRatio)
      );
      setLayout((prev) =>
        Math.abs(prev.leftWidthRatio - clamped) < 0.001
          ? prev
          : { ...prev, leftWidthRatio: clamped }
      );
      return rawRatio <= minRatio || rawRatio >= maxRatio;
    };
  };

  const handleColumnDividerPointerDown = (
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    const updater = buildMainSplitUpdater();
    if (!updater) return;
    startTilingDrag('col-main', updater);
  };

  const buildPairSplitUpdater = (
    firstId: ScheduleBoxId,
    secondId: ScheduleBoxId
  ): ((moveEvent: PointerEvent) => boolean) | null => {
    const container = pairRowRef.current;
    if (!container) return null;

    const bounds = container.getBoundingClientRect();
    const totalWidth = Math.max(1, bounds.width);
    const minRatio = Math.max(
      MIN_PAIR_SPLIT_RATIO,
      BOX_MIN_SIZES[firstId].minWidthPx / totalWidth
    );
    const maxRatio = Math.min(
      MAX_PAIR_SPLIT_RATIO,
      1 - BOX_MIN_SIZES[secondId].minWidthPx / totalWidth
    );

    return (moveEvent: PointerEvent) => {
      const rawRatio = (moveEvent.clientX - bounds.left) / totalWidth;
      const clamped = Math.min(
        Math.max(minRatio, maxRatio),
        Math.max(minRatio, rawRatio)
      );
      setLayout((prev) =>
        Math.abs(prev.pairSplitRatio - clamped) < 0.001
          ? prev
          : { ...prev, pairSplitRatio: clamped }
      );
      return rawRatio <= minRatio || rawRatio >= maxRatio;
    };
  };

  const handlePairSplitterPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    firstId: ScheduleBoxId,
    secondId: ScheduleBoxId
  ) => {
    e.preventDefault();
    const updater = buildPairSplitUpdater(firstId, secondId);
    if (!updater) return;
    startTilingDrag('pair-split', updater);
  };

  const dayInitialCount = calendarExpanded ? 2 : 3;
  const tasksInitialCount = calendarExpanded ? 6 : 10;
  const coursesInitialCount = calendarExpanded ? 6 : 10;
  const upcomingInitialCount = 6;

  const [dayExtraCount, setDayExtraCount] = useState(0);
  const [upcomingExtraCount, setUpcomingExtraCount] = useState(0);

  const [taskFilter, setTaskFilter] = useState<TaskFilter>('open');
  const [tasksExtraCount, setTasksExtraCount] = useState(0);
  const [showQuickTask, setShowQuickTask] = useState(false);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickDue, setQuickDue] = useState('');

  const [courseTab, setCourseTab] = useState<CourseTab>('active');
  const [coursesExtraCount, setCoursesExtraCount] = useState(0);

  const tasksScrollRef = useRef<HTMLDivElement | null>(null);
  const coursesScrollRef = useRef<HTMLDivElement | null>(null);

  const markersMap = useMemo(
    () => buildDayMarkersMap(tasks, assignments, now),
    [tasks, assignments, now]
  );

  const buckets = useMemo(
    () => splitAssignmentsByRecency(assignments, now, 30),
    [assignments, now]
  );

  const stats = useMemo(
    () => computeWorkloadStats(tasks, assignments, now),
    [tasks, assignments, now]
  );

  const upcomingEvents = useMemo(
    () => getUpcomingScheduleEvents(entries, now),
    [entries, now]
  );

  const selectedDayEvents = useMemo(
    () => entries.filter((ev) => isSameDay(ev.date, anchorDate)),
    [entries, anchorDate]
  );
  const selectedDayMarkers = useMemo(
    () => getDayMarkersForDate(markersMap, anchorDate),
    [markersMap, anchorDate]
  );

  const handleSelectDay = (date: Date) => {
    onSelectDay(date);
    setDayExtraCount(0);
  };

  const dayVisibleLimit = dayInitialCount + dayExtraCount;
  const visibleDayEvents = selectedDayEvents.slice(0, dayVisibleLimit);

  const upcomingVisibleLimit = upcomingInitialCount + upcomingExtraCount;
  const visibleUpcoming = upcomingEvents.slice(0, upcomingVisibleLimit);

  const filteredTasks = useMemo(() => {
    if (taskFilter === 'done') return tasks.filter((t) => t.completed);
    const open = tasks.filter((t) => !t.completed);
    if (taskFilter === 'due') {
      return open.filter((t) => parseDue(t.due ?? t.dueLabel, now) !== null);
    }
    if (taskFilter === 'google') {
      return tasks.filter((t) => t.source === 'google_tasks');
    }
    return open;
  }, [tasks, taskFilter, now]);

  const tasksVisibleLimit = tasksInitialCount + tasksExtraCount;
  const visibleTasks = filteredTasks.slice(0, tasksVisibleLimit);

  const activeCoursePool =
    courseTab === 'active'
      ? buckets.active
      : courseTab === 'undated'
        ? buckets.undated
        : courseTab === 'archived'
          ? buckets.archived
          : buckets.submitted;
  const coursesVisibleLimit = coursesInitialCount + coursesExtraCount;
  const visibleCourses = activeCoursePool.slice(0, coursesVisibleLimit);

  const resetTaskFeed = () => {
    setTasksExtraCount(0);
    if (tasksScrollRef.current) tasksScrollRef.current.scrollTop = 0;
  };

  const resetCourseFeed = () => {
    setCoursesExtraCount(0);
    if (coursesScrollRef.current) coursesScrollRef.current.scrollTop = 0;
  };

  const todayStr = toDateInputValue(now);
  const tomorrowStr = toDateInputValue(
    new Date(now.getTime() + 24 * 60 * 60 * 1000)
  );

  const handleCreateQuickTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    const due = quickDue
      ? (combineDateAndTime(quickDue, '17:00')?.toISOString() ?? quickDue)
      : 'Today';
    addTask(quickTitle, due, 'Personal');
    setQuickTitle('');
    setQuickDue('');
    setShowQuickTask(false);
    setTaskFilter('open');
    resetTaskFeed();
  };

  const dueCount = tasks.filter(
    (t) => !t.completed && parseDue(t.due ?? t.dueLabel, now) !== null
  ).length;
  const overdueTaskCount = tasks.filter((t) => {
    if (t.completed) return false;
    const parsed = parseDue(t.due ?? t.dueLabel, now);
    return parsed ? dueUrgency(parsed, now) === 'overdue' : false;
  }).length;

  const isSelectedToday = isSameDay(anchorDate, now);
  const selectedDayTitle = anchorDate.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const renderTaskRow = (task: TodoTask) => (
    <div
      key={task.id}
      className="me2-schedule-hover-cell group flex items-center gap-2.5 rounded-xl border border-line-subtle bg-surface-subtle px-3 py-2 hover:border-line-strong hover:bg-surface-hover"
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={task.completed}
        aria-disabled={task.readOnly}
        aria-label={
          task.readOnly
            ? `${task.title} (read-only)`
            : `Mark ${task.title} ${task.completed ? 'not done' : 'done'}`
        }
        onClick={() => toggleTask(task.id)}
        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${
          task.completed
            ? 'border-[var(--route-accent)] bg-[var(--route-accent)] text-white'
            : 'border-line-strong bg-surface hover:border-[var(--route-accent)]'
        } ${task.readOnly ? 'cursor-not-allowed opacity-60' : ''}`}
      >
        {task.completed && (
          <Check className="me2-check-pop h-2.5 w-2.5" strokeWidth={2.75} />
        )}
      </button>

      <div className="min-w-0 flex-1">
        <p
          className={`truncate text-[13px] font-medium leading-snug ${
            task.completed ? 'text-ink-muted line-through' : 'text-ink'
          }`}
        >
          {task.title}
        </p>
        <p className="truncate text-[11px] text-ink-muted">
          {task.listName}
          {task.source === 'google_tasks' ? ' · Google Tasks' : ''}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <DueBadge due={task.due} fallbackLabel={task.dueLabel} now={now} />
        {!task.readOnly && task.source !== 'google_tasks' && (
          <ConfirmIconButton
            label={task.title}
            onConfirm={() => deleteTask(task.id)}
            revealOnHover
          />
        )}
      </div>
    </div>
  );

  const renderAssignmentRow = (item: CourseAssignment) => (
    <div
      key={item.id}
      className="me2-schedule-hover-cell flex items-center gap-2.5 rounded-xl border border-line-subtle bg-surface-subtle px-3 py-2 hover:border-line-strong hover:bg-surface-hover"
    >
      <span
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary"
        aria-hidden="true"
      >
        <BookOpen className="h-3.5 w-3.5" />
      </span>

      <div className="min-w-0 flex-1">
        <p
          className={`truncate text-[13px] font-medium leading-snug ${
            item.submitted ? 'text-ink-muted' : 'text-ink'
          }`}
        >
          {item.title}
        </p>
        <p className="truncate text-[11px] text-ink-muted">
          {item.courseName}
          {item.points ? ` · ${item.points} pts` : ''}
        </p>
      </div>

      <DueBadge
        due={item.due}
        fallbackLabel={item.dueLabel}
        submitted={item.submitted}
        now={now}
      />
    </div>
  );

  const renderSelectedDayCard = (extraClass = '') => (
    <section
      aria-label="Selected day agenda"
      className={`me2-surface-card flex flex-col overflow-hidden rounded-2xl border border-line ${extraClass}`}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line-subtle px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate font-display text-[15px] font-bold tracking-tight text-ink">
            {selectedDayTitle}
          </h2>
          {isSelectedToday && (
            <span className="rounded-full bg-[var(--route-accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--route-accent-ink)]">
              Today
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {selectedDayEvents.length > dayInitialCount && (
            <button
              type="button"
              onClick={() =>
                setDayExtraCount((prev) =>
                  dayVisibleLimit < selectedDayEvents.length ? prev + 3 : 0
                )
              }
              className="inline-flex h-6 items-center rounded-lg border border-line bg-surface-subtle px-2 text-[10.5px] font-semibold text-ink-secondary transition-colors hover:border-line-strong hover:text-ink cursor-pointer"
            >
              {dayVisibleLimit < selectedDayEvents.length
                ? `Load ${Math.min(3, selectedDayEvents.length - dayVisibleLimit)} more`
                : 'Show less'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onCreateEvent(anchorDate)}
            title={`Add event on ${selectedDayTitle}`}
            aria-label="Add event on selected date"
            className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-line bg-surface-subtle text-ink-secondary transition-colors hover:border-line-strong hover:text-ink cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col justify-between p-3">
        {visibleDayEvents.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-line bg-surface-subtle px-3 py-4 text-center">
            <p className="text-[12.5px] font-medium text-ink">
              No events on {selectedDayTitle}
            </p>
            {selectedDayMarkers?.tasks.length ||
            selectedDayMarkers?.assignments.length ? (
              <p className="mt-0.5 text-[11px] text-ink-muted">
                {selectedDayMarkers.tasks.length} tasks ·{' '}
                {selectedDayMarkers.assignments.length} Classroom due
              </p>
            ) : (
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Select another date or add a block.
              </p>
            )}
            <button
              type="button"
              onClick={() => onCreateEvent(anchorDate)}
              className="mt-2 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink-secondary transition-colors hover:border-line-strong hover:text-ink cursor-pointer"
            >
              + Schedule event
            </button>
          </div>
        ) : (
          <div className="me2-scroll max-h-[168px] space-y-1.5 overflow-y-auto overscroll-contain pr-0.5">
            {visibleDayEvents.map((ev) => {
              const token = CALENDAR_COLORS[ev.color];
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => onSelectEvent(ev)}
                  className={`me2-schedule-hover-cell flex w-full items-center gap-2.5 rounded-xl border border-line-subtle bg-surface-subtle px-2.5 py-2 text-left hover:border-line-strong hover:bg-surface-hover hover:-translate-y-[0.5px] cursor-pointer ${
                    selectedEventId === ev.id
                      ? 'ring-1 ring-[var(--route-accent)]'
                      : ''
                  }`}
                >
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${token.dot}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-semibold text-ink">
                      {ev.title}
                    </p>
                    <p className="truncate font-mono text-[10.5px] text-ink-muted">
                      {ev.allDay ? 'All day' : ev.timeRange}
                      {ev.location ? ` · ${ev.location}` : ''}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div className="mt-2 flex items-center justify-between gap-2 pt-1 font-mono text-[10.5px] text-ink-faint">
          <span>
            {formatTimeOfDay(now).replace(/\s+/g, '').toLowerCase()}
          </span>
          <span className="mx-1 flex-1 border-t border-dotted border-line" />
          <button
            type="button"
            onClick={() => onOpenDayView(anchorDate)}
            className="font-sans text-[11px] font-medium text-ink-muted transition-colors hover:text-ink cursor-pointer"
          >
            Day timeline →
          </button>
        </div>
      </div>
    </section>
  );

  const renderTasksCard = (extraClass = '') => (
    <section
      aria-label="Tasks"
      className={`me2-surface-card flex min-h-0 flex-col overflow-hidden rounded-2xl border border-line ${extraClass}`}
    >
      <div className="shrink-0 border-b border-line-subtle px-3.5 pt-3 pb-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <h2 className="font-display text-[15px] font-bold tracking-tight text-ink">
              Tasks
            </h2>
            <span className="font-mono text-[11px] font-medium tabular-nums text-ink-muted">
              {stats.openTasks} open
              {overdueTaskCount > 0 ? ` · ${overdueTaskCount} late` : ''}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowQuickTask((prev) => !prev)}
              aria-expanded={showQuickTask}
              aria-label={showQuickTask ? 'Close quick task' : 'Add task'}
              className={`inline-flex h-6 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition-colors cursor-pointer ${
                showQuickTask
                  ? 'border-[var(--route-accent)] bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)]'
                  : 'border-line bg-surface-subtle text-ink-secondary hover:border-line-strong hover:text-ink'
              }`}
            >
              {showQuickTask ? (
                <X className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Plus className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{showQuickTask ? 'Close' : 'Add'}</span>
            </button>
          </div>
        </div>

        <div className="mt-2 flex items-center gap-2">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-surface-muted">
            <div
              className="me2-progress-fill h-full rounded-full bg-[var(--route-accent)]"
              style={{ width: `${stats.completionPercent}%` }}
            />
          </div>
          <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-ink-muted">
            {stats.completedTasks}/{stats.totalTasks}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'open', label: `Open (${stats.openTasks})` },
              { id: 'due', label: `Dated (${dueCount})` },
              { id: 'done', label: `Done (${stats.completedTasks})` },
              { id: 'google', label: 'Google' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setTaskFilter(f.id);
                resetTaskFeed();
              }}
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                taskFilter === f.id
                  ? 'bg-surface-muted text-ink'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {showQuickTask && (
          <form
            onSubmit={handleCreateQuickTask}
            className="me2-animate-popover mt-2 space-y-1.5 rounded-xl border border-line bg-surface-subtle p-2"
          >
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder="New task… (Enter to add)"
                aria-label="New task title"
                autoFocus
                className="h-7 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-[12px] text-ink placeholder:text-ink-faint focus:border-[var(--route-accent)] focus:outline-none"
              />
              <Button
                type="submit"
                variant="primary"
                size="sm"
                className="h-7 px-2.5 text-[11px]"
                disabled={!quickTitle.trim()}
              >
                Add
              </Button>
            </div>
            <div className="flex items-center gap-1">
              <input
                type="date"
                value={quickDue}
                onChange={(e) => setQuickDue(e.target.value)}
                aria-label="Task due date"
                className="h-6 rounded-md border border-line bg-surface px-1.5 text-[11px] text-ink-secondary focus:border-[var(--route-accent)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setQuickDue(todayStr)}
                className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-ink-muted hover:bg-surface-hover cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setQuickDue(tomorrowStr)}
                className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-ink-muted hover:bg-surface-hover cursor-pointer"
              >
                Tmrw
              </button>
            </div>
          </form>
        )}
      </div>

      <div
        ref={tasksScrollRef}
        className="me2-scroll min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain p-3"
      >
        {isGoogleSyncing && tasks.length === 0 ? (
          <div className="space-y-1.5">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="me2-skeleton h-10 rounded-xl" />
            ))}
          </div>
        ) : visibleTasks.length === 0 ? (
          <div className="flex h-full min-h-[120px] flex-col items-center justify-center rounded-xl border border-dashed border-line bg-surface-subtle px-3 text-center">
            <CheckCircle2
              className="h-5 w-5 text-ink-muted"
              aria-hidden="true"
            />
            <p className="mt-1.5 font-display text-[13px] font-semibold text-ink">
              {taskFilter === 'due'
                ? 'No dated tasks open'
                : taskFilter === 'done'
                  ? 'No completed tasks yet'
                  : 'All tasks clear'}
            </p>
          </div>
        ) : (
          visibleTasks.map(renderTaskRow)
        )}
      </div>

      <LoadMoreBar
        visibleCount={visibleTasks.length}
        initialCount={tasksInitialCount}
        batchSize={tasksInitialCount}
        totalItems={filteredTasks.length}
        onLoadMore={() => setTasksExtraCount((prev) => prev + tasksInitialCount)}
        onShowLess={resetTaskFeed}
        avoidFloatingAction={calendarExpanded}
      />
    </section>
  );

  const totalCourseCount = assignments.length;
  const completedCourseRatio =
    totalCourseCount > 0
      ? Math.round((buckets.submitted.length / totalCourseCount) * 100)
      : 0;

  const renderClassroomCard = (extraClass = '') => (
    <section
      aria-label="Classroom deadlines"
      className={`me2-surface-card flex min-h-0 flex-col overflow-hidden rounded-2xl border border-line ${extraClass}`}
    >
      <div className="shrink-0 border-b border-line-subtle px-3.5 pt-3 pb-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <h2 className="font-display text-[15px] font-bold tracking-tight text-ink">
              Classroom
            </h2>
            <span className="font-mono text-[11px] font-medium tabular-nums text-ink-muted">
              {buckets.active.length} active
            </span>
          </div>
        </div>

        <div className="mt-2 flex items-center gap-2">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-surface-muted">
            <div
              className="me2-progress-fill h-full rounded-full bg-[var(--route-accent)]"
              style={{ width: `${completedCourseRatio}%` }}
            />
          </div>
          <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-ink-muted">
            {buckets.submitted.length}/{totalCourseCount}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'active', label: `Active (${buckets.active.length})` },
              {
                id: 'undated',
                label: `No date (${buckets.undated.length})`,
              },
              { id: 'archived', label: `Past (${buckets.archived.length})` },
              { id: 'done', label: `Done (${buckets.submitted.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setCourseTab(item.id);
                resetCourseFeed();
              }}
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                courseTab === item.id
                  ? 'bg-surface-muted text-ink'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div
        ref={coursesScrollRef}
        className="me2-scroll min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain p-3"
      >
        {isGoogleSyncing && assignments.length === 0 ? (
          <div className="space-y-1.5">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="me2-skeleton h-10 rounded-xl" />
            ))}
          </div>
        ) : visibleCourses.length === 0 ? (
          <div className="flex h-full min-h-[110px] flex-col items-center justify-center rounded-xl border border-dashed border-line bg-surface-subtle px-3 text-center">
            <CheckCircle2
              className="h-5 w-5 text-ink-muted"
              aria-hidden="true"
            />
            <p className="mt-1.5 font-display text-[13px] font-semibold text-ink">
              {courseTab === 'active'
                ? 'No active deadlines'
                : courseTab === 'undated'
                  ? 'No undated work'
                  : courseTab === 'archived'
                    ? 'No past-due archive'
                    : 'No turned-in work yet'}
            </p>
          </div>
        ) : (
          visibleCourses.map(renderAssignmentRow)
        )}
      </div>

      <LoadMoreBar
        visibleCount={visibleCourses.length}
        initialCount={coursesInitialCount}
        batchSize={coursesInitialCount}
        totalItems={activeCoursePool.length}
        onLoadMore={() =>
          setCoursesExtraCount((prev) => prev + coursesInitialCount)
        }
        onShowLess={resetCourseFeed}
        avoidFloatingAction
      />
    </section>
  );

  const renderUpcomingCard = (extraClass = '') => (
    <section
      aria-label="Upcoming events"
      className={`me2-surface-card flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line px-4 py-3 ${extraClass}`}
    >
      <div className="flex shrink-0 items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarDays
            className="h-4 w-4 text-[var(--route-accent)]"
            aria-hidden="true"
          />
          <h2 className="font-display text-[15.5px] font-bold tracking-tight text-ink">
            Upcoming Events
          </h2>
          <span className="font-mono text-[11px] tabular-nums text-ink-muted">
            {upcomingEvents.length} scheduled
          </span>
        </div>

        {upcomingEvents.length > upcomingInitialCount && (
          <div className="flex items-center gap-1.5">
            {upcomingVisibleLimit < upcomingEvents.length && (
              <button
                type="button"
                onClick={() => setUpcomingExtraCount((prev) => prev + 6)}
                className="inline-flex h-6 items-center gap-1 rounded-lg border border-line bg-surface-subtle px-2.5 text-[11px] font-semibold text-ink transition-colors hover:border-[var(--route-accent)] hover:text-[var(--route-accent-ink)] cursor-pointer"
              >
                <span>
                  Load{' '}
                  {Math.min(6, upcomingEvents.length - upcomingVisibleLimit)}{' '}
                  more
                </span>
                <span className="font-mono text-[10px] font-medium text-ink-muted">
                  ({upcomingEvents.length - upcomingVisibleLimit} left)
                </span>
              </button>
            )}
            {upcomingExtraCount > 0 && (
              <button
                type="button"
                onClick={() => setUpcomingExtraCount(0)}
                className="inline-flex h-6 items-center rounded-lg px-2 text-[11px] font-medium text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
              >
                Show less
              </button>
            )}
          </div>
        )}
      </div>

      {visibleUpcoming.length === 0 ? (
        <p className="py-8 text-center text-[12.5px] text-ink-muted">
          No upcoming calendar events.
        </p>
      ) : (
        <div className="me2-scroll mt-2.5 grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(185px,1fr))] content-start gap-2.5 overflow-y-auto overscroll-contain pr-0.5">
          {visibleUpcoming.map((ev) => {
            const token = CALENDAR_COLORS[ev.color];
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => onSelectEvent(ev)}
                className={`me2-schedule-hover-cell flex min-h-[92px] min-w-0 flex-col justify-between rounded-xl border border-line-subtle bg-surface-subtle px-3.5 py-2.5 text-left hover:border-line-strong hover:bg-surface-hover hover:-translate-y-[1px] hover:shadow-[0_6px_18px_-8px_rgba(0,0,0,0.25)] cursor-pointer ${
                  selectedEventId === ev.id
                    ? 'ring-1 ring-[var(--route-accent)]'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 truncate font-mono text-[10.5px] font-semibold text-ink-muted">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${token.dot}`}
                      aria-hidden="true"
                    />
                    <span className="text-ink-secondary">
                      {relativeEventTag(ev.date, now)}
                    </span>
                    <span className="text-ink-faint">·</span>
                    <span>
                      {ev.date.toLocaleDateString(undefined, {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                  </span>
                  {ev.recurrence && (
                    <Repeat className="h-3 w-3 shrink-0 text-ink-faint" />
                  )}
                </div>
                <p className="mt-1.5 line-clamp-2 text-[13px] font-semibold leading-snug text-ink">
                  {ev.title}
                </p>
                <p className="mt-2 flex items-center gap-1.5 truncate font-mono text-[10.5px] text-ink-muted">
                  <Clock className="h-3 w-3 shrink-0" />
                  <span className="truncate">
                    {ev.allDay ? 'All day' : ev.timeRange}
                  </span>
                  {ev.location && (
                    <>
                      <span>·</span>
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate">{ev.location}</span>
                    </>
                  )}
                </p>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );

  const boxMeta: Record<
    ScheduleBoxId,
    { label: string; render: () => React.ReactNode }
  > = {
    calendar: {
      label: 'Calendar',
      render: () => (
        <ScheduleInteractiveCalendar
          anchorDate={anchorDate}
          cells={monthCells}
          markersMap={markersMap}
          expanded={false}
          selectedEventId={selectedEventId}
          onToggleExpand={() => setCalendarExpanded(true)}
          onSelectDay={handleSelectDay}
          onOpenDayView={onOpenDayView}
          onShiftMonth={onShiftMonth}
          onSelectEvent={onSelectEvent}
          onCreateAtDate={(date) => onCreateEvent(date)}
        />
      ),
    },
    selectedDay: {
      label: 'Selected Day',
      render: () => renderSelectedDayCard('min-h-0 flex-1'),
    },
    upcoming: {
      label: 'Upcoming Events',
      render: () => renderUpcomingCard(),
    },
    tasks: {
      label: 'Tasks',
      render: () => renderTasksCard('min-h-0 flex-1'),
    },
    classroom: {
      label: 'Classroom',
      render: () => renderClassroomCard('min-h-0 flex-1'),
    },
  };

  interface BoxRenderConfig {
    cornerEdges?: CornerResizeEdges;
    onCornerPointerDown?: (
      e: React.PointerEvent<HTMLDivElement>,
      corner: ScheduleCorner
    ) => void;
  }

  const renderBox = (
    boxId: ScheduleBoxId,
    weight: number,
    extraClass = '',
    config?: BoxRenderConfig
  ) => {
    const meta = boxMeta[boxId];
    return (
      <ScheduleBoxFrame
        key={boxId}
        boxId={boxId}
        label={meta.label}
        flexWeight={weight}
        isResizing={isResizingAny}
        isDragging={draggedBoxId === boxId}
        isDropTarget={dropTargetBoxId === boxId && draggedBoxId !== boxId}
        activeCorner={
          activeCorner?.boxId === boxId ? activeCorner.corner : null
        }
        cornerEdges={config?.cornerEdges}
        className={extraClass}
        onDragStartBox={(id) => setDraggedBoxId(id)}
        onDragOverBox={(e, id) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (dropTargetBoxId !== id) setDropTargetBoxId(id);
        }}
        onDropOnBox={handleDropOnBox}
        onDragEndBox={() => {
          setDraggedBoxId(null);
          setDropTargetBoxId(null);
        }}
        onCornerPointerDown={config?.onCornerPointerDown}
      >
        {meta.render()}
      </ScheduleBoxFrame>
    );
  };

  type TiledRow =
    | {
        type: 'single';
        id: ScheduleBoxId;
        weight: number;
        minHeightPx: number;
        minWidthPx: number;
      }
    | {
        type: 'pair';
        first: ScheduleBoxId;
        second: ScheduleBoxId;
        weight: number;
        minHeightPx: number;
        minWidthPx: number;
      };

  const buildTiledRows = (
    order: ScheduleBoxId[],
    column: 'left' | 'right',
    allowPairs: boolean
  ): TiledRow[] => {
    const rows: TiledRow[] = [];
    for (let i = 0; i < order.length; i += 1) {
      const current = order[i];
      const next = order[i + 1];
      const isPair =
        allowPairs &&
        column === 'right' &&
        ((current === 'tasks' && next === 'classroom') ||
          (current === 'classroom' && next === 'tasks'));

      if (isPair) {
        const w = (layout.boxWeights[current] + layout.boxWeights[next]) / 2;
        rows.push({
          type: 'pair',
          first: current,
          second: next,
          weight: w,
          minHeightPx: Math.max(
            BOX_MIN_SIZES[current].minHeightPx,
            BOX_MIN_SIZES[next].minHeightPx
          ),
          minWidthPx:
            BOX_MIN_SIZES[current].minWidthPx +
            BOX_MIN_SIZES[next].minWidthPx +
            12,
        });
        i += 1;
      } else {
        rows.push({
          type: 'single',
          id: current,
          weight: layout.boxWeights[current],
          minHeightPx: BOX_MIN_SIZES[current].minHeightPx,
          minWidthPx: BOX_MIN_SIZES[current].minWidthPx,
        });
      }
    }
    return rows;
  };

  const buildZoneSplitterUpdater = (
    column: 'left' | 'right',
    rows: TiledRow[],
    rowIndex: number,
    axis: 'vertical' | 'horizontal'
  ): ((moveEvent: PointerEvent) => boolean) | null => {
    const colEl = column === 'left' ? leftColRef.current : rightColRef.current;
    if (!colEl) return null;

    const rowA = rows[rowIndex];
    const rowB = rows[rowIndex + 1];
    if (!rowA || !rowB) return null;

    const bounds = colEl.getBoundingClientRect();
    const totalSize = axis === 'vertical' ? bounds.height : bounds.width;
    const splitterSpace = Math.max(0, rows.length - 1) * 12;
    const availableSize = Math.max(1, totalSize - splitterSpace);
    const totalWeight = rows.reduce((sum, r) => sum + r.weight, 0);
    const pairWeight = rowA.weight + rowB.weight;

    const minA = axis === 'vertical' ? rowA.minHeightPx : rowA.minWidthPx;
    const minB = axis === 'vertical' ? rowB.minHeightPx : rowB.minWidthPx;
    const pairSizePx = Math.max(
      minA + minB,
      (pairWeight / totalWeight) * availableSize
    );

    const startWeightA = rowA.weight;
    const startWeightB = rowB.weight;
    const startSizeA = (startWeightA / pairWeight) * pairSizePx;
    const startPos = axis === 'vertical' ? bounds.top : bounds.left;
    const offsetBeforePair =
      rows
        .slice(0, rowIndex)
        .reduce(
          (sum, r) => sum + (r.weight / totalWeight) * availableSize,
          0
        ) +
      rowIndex * 12;
    const pairStart = startPos + offsetBeforePair;

    return (moveEvent: PointerEvent) => {
      const pointerPos =
        axis === 'vertical' ? moveEvent.clientY : moveEvent.clientX;
      const rawSizeA = pointerPos - pairStart;
      const maxSizeA = Math.max(minA, pairSizePx - minB);
      const clampedSizeA = Math.min(maxSizeA, Math.max(minA, rawSizeA));

      if (Math.abs(clampedSizeA - startSizeA) < 0.5 && startWeightA === rowA.weight && startWeightB === rowB.weight) {
        // Keep updating smoothly during continuous drag
      }

      let nextWeightA = (clampedSizeA / pairSizePx) * pairWeight;
      nextWeightA = Math.min(
        MAX_BOX_WEIGHT,
        Math.max(MIN_BOX_WEIGHT, nextWeightA)
      );
      const nextWeightB = Math.min(
        MAX_BOX_WEIGHT,
        Math.max(MIN_BOX_WEIGHT, pairWeight - nextWeightA)
      );

      setLayout((prev) => {
        const nextWeights = { ...prev.boxWeights };
        if (rowA.type === 'pair') {
          nextWeights[rowA.first] = nextWeightA;
          nextWeights[rowA.second] = nextWeightA;
        } else {
          nextWeights[rowA.id] = nextWeightA;
        }
        if (rowB.type === 'pair') {
          nextWeights[rowB.first] = nextWeightB;
          nextWeights[rowB.second] = nextWeightB;
        } else {
          nextWeights[rowB.id] = nextWeightB;
        }
        return { ...prev, boxWeights: nextWeights };
      });

      return rawSizeA <= minA || rawSizeA >= maxSizeA;
    };
  };

  const handleRowSplitterPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    column: 'left' | 'right',
    rows: TiledRow[],
    rowIndex: number,
    axis: 'vertical' | 'horizontal'
  ) => {
    e.preventDefault();
    const updater = buildZoneSplitterUpdater(column, rows, rowIndex, axis);
    if (!updater) return;
    startTilingDrag(`${column}-row-${rowIndex}`, updater);
  };

  const resetRowPairWeights = (rowA: TiledRow, rowB: TiledRow) => {
    setLayout((prev) => {
      const nextWeights = { ...prev.boxWeights };
      const assignDefault = (row: TiledRow) => {
        if (row.type === 'pair') {
          nextWeights[row.first] = DEFAULT_SCHEDULE_LAYOUT.boxWeights[row.first];
          nextWeights[row.second] =
            DEFAULT_SCHEDULE_LAYOUT.boxWeights[row.second];
        } else {
          nextWeights[row.id] = DEFAULT_SCHEDULE_LAYOUT.boxWeights[row.id];
        }
      };
      assignDefault(rowA);
      assignDefault(rowB);
      return { ...prev, boxWeights: nextWeights };
    });
  };

  const handleCornerDrag = (
    e: React.PointerEvent<HTMLDivElement>,
    boxId: ScheduleBoxId,
    corner: ScheduleCorner,
    opts: {
      column: 'left' | 'right';
      rows: TiledRow[];
      rowIndex: number;
      pairFirst?: ScheduleBoxId;
      pairSecond?: ScheduleBoxId;
      pairRole?: 'first' | 'second';
    }
  ) => {
    e.preventDefault();
    e.stopPropagation();

    const updaters: ((moveEvent: PointerEvent) => boolean)[] = [];
    const { column, rows, rowIndex, pairFirst, pairSecond, pairRole } = opts;

    if (!isVerticalBoard) {
      // Vertical axis: top/bottom row splitters
      if ((corner === 'nw' || corner === 'ne') && rowIndex > 0) {
        const up = buildZoneSplitterUpdater(
          column,
          rows,
          rowIndex - 1,
          'vertical'
        );
        if (up) updaters.push(up);
      }
      if ((corner === 'sw' || corner === 'se') && rowIndex < rows.length - 1) {
        const up = buildZoneSplitterUpdater(column, rows, rowIndex, 'vertical');
        if (up) updaters.push(up);
      }

      // Horizontal axis: column main split or pair split
      const wantsRight = corner === 'ne' || corner === 'se';
      const wantsLeft = corner === 'nw' || corner === 'sw';
      if (column === 'left' && wantsRight) {
        const up = buildMainSplitUpdater();
        if (up) updaters.push(up);
      } else if (column === 'right') {
        if (pairRole === 'first' && wantsRight && pairFirst && pairSecond) {
          const up = buildPairSplitUpdater(pairFirst, pairSecond);
          if (up) updaters.push(up);
        } else if (
          pairRole === 'second' &&
          wantsLeft &&
          pairFirst &&
          pairSecond
        ) {
          const up = buildPairSplitUpdater(pairFirst, pairSecond);
          if (up) updaters.push(up);
        } else if (pairRole !== 'second' && wantsLeft) {
          const up = buildMainSplitUpdater();
          if (up) updaters.push(up);
        }
      }
    } else {
      // Vertical board: boxes sit horizontally side-by-side in each zone
      if ((corner === 'nw' || corner === 'sw') && rowIndex > 0) {
        const up = buildZoneSplitterUpdater(
          column,
          rows,
          rowIndex - 1,
          'horizontal'
        );
        if (up) updaters.push(up);
      }
      if ((corner === 'ne' || corner === 'se') && rowIndex < rows.length - 1) {
        const up = buildZoneSplitterUpdater(
          column,
          rows,
          rowIndex,
          'horizontal'
        );
        if (up) updaters.push(up);
      }

      const wantsBottom = corner === 'sw' || corner === 'se';
      const wantsTop = corner === 'nw' || corner === 'ne';
      if ((column === 'left' && wantsBottom) || (column === 'right' && wantsTop)) {
        const up = buildMainSplitUpdater();
        if (up) updaters.push(up);
      }
    }

    if (updaters.length === 0) return;

    startTilingDrag(
      `corner-${boxId}-${corner}`,
      (moveEvent) => {
        let anyLimit = false;
        for (const fn of updaters) {
          if (fn(moveEvent)) anyLimit = true;
        }
        return anyLimit;
      },
      { boxId, corner }
    );
  };

  const renderColumnBoxes = (
    order: ScheduleBoxId[],
    column: 'left' | 'right'
  ) => {
    const allowPairs = !isVerticalBoard;
    const rows = buildTiledRows(order, column, allowPairs);
    const nodes: React.ReactNode[] = [];
    const zoneAxis: 'vertical' | 'horizontal' = isVerticalBoard
      ? 'horizontal'
      : 'vertical';

    rows.forEach((row, idx) => {
      if (row.type === 'single') {
        const cornerEdges: CornerResizeEdges = isVerticalBoard
          ? {
              left: idx > 0,
              right: idx < rows.length - 1,
              top: column === 'right',
              bottom: column === 'left',
            }
          : {
              top: idx > 0,
              bottom: idx < rows.length - 1,
              left: column === 'right',
              right: column === 'left',
            };

        nodes.push(
          renderBox(row.id, row.weight, '', {
            cornerEdges,
            onCornerPointerDown: (e, corner) =>
              handleCornerDrag(e, row.id, corner, {
                column,
                rows,
                rowIndex: idx,
              }),
          })
        );
      } else {
        const firstId = row.first;
        const secondId = row.second;
        nodes.push(
          <div
            key={`${firstId}-${secondId}-pair`}
            ref={pairRowRef}
            style={{
              flexGrow: row.weight,
              flexShrink: 1,
              flexBasis: '0%',
              minHeight: `${row.minHeightPx}px`,
            }}
            className={`flex min-w-0 flex-col gap-3 xl:flex-row xl:gap-0 ${
              isResizingAny ? '' : 'me2-schedule-pane-elastic'
            }`}
          >
            {renderBox(
              firstId,
              1,
              `${
                isResizingAny ? '' : 'me2-schedule-col-transition'
              } xl:flex-none xl:w-[calc(var(--sched-pair-pct)-6px)] ${
                narrowSection === (firstId === 'tasks' ? 'tasks' : 'courses')
                  ? 'flex'
                  : compactRightTab === (firstId === 'tasks' ? 'tasks' : 'courses')
                    ? 'hidden lg:flex'
                    : 'hidden xl:flex'
              }`,
              {
                cornerEdges: {
                  top: idx > 0,
                  bottom: idx < rows.length - 1,
                  left: true,
                  right: true,
                },
                onCornerPointerDown: (e, corner) =>
                  handleCornerDrag(e, firstId, corner, {
                    column,
                    rows,
                    rowIndex: idx,
                    pairFirst: firstId,
                    pairSecond: secondId,
                    pairRole: 'first',
                  }),
              }
            )}
            <ScheduleTilingSplitter
              orientation="vertical"
              label={`Resize ${boxMeta[firstId].label} and ${boxMeta[secondId].label}`}
              active={activeSplitter === 'pair-split'}
              atLimit={limitSplitter === 'pair-split'}
              className="hidden xl:flex"
              onPointerDown={(e) =>
                handlePairSplitterPointerDown(e, firstId, secondId)
              }
              onDoubleClick={() =>
                setLayout((prev) => ({
                  ...prev,
                  pairSplitRatio: DEFAULT_SCHEDULE_LAYOUT.pairSplitRatio,
                }))
              }
            />
            {renderBox(
              secondId,
              1,
              `${
                isResizingAny ? '' : 'me2-schedule-col-transition'
              } xl:flex-none xl:w-[calc(100%-var(--sched-pair-pct)-6px)] ${
                narrowSection === (secondId === 'tasks' ? 'tasks' : 'courses')
                  ? 'flex'
                  : compactRightTab ===
                      (secondId === 'tasks' ? 'tasks' : 'courses')
                    ? 'hidden lg:flex'
                    : 'hidden xl:flex'
              }`,
              {
                cornerEdges: {
                  top: idx > 0,
                  bottom: idx < rows.length - 1,
                  left: true,
                  right: false,
                },
                onCornerPointerDown: (e, corner) =>
                  handleCornerDrag(e, secondId, corner, {
                    column,
                    rows,
                    rowIndex: idx,
                    pairFirst: firstId,
                    pairSecond: secondId,
                    pairRole: 'second',
                  }),
              }
            )}
          </div>
        );
      }

      if (idx < rows.length - 1) {
        const nextRow = rows[idx + 1];
        const splitterId = `${column}-row-${idx}`;
        nodes.push(
          <ScheduleTilingSplitter
            key={splitterId}
            orientation={isVerticalBoard ? 'vertical' : 'horizontal'}
            label="Resize tiled panes"
            active={activeSplitter === splitterId}
            atLimit={limitSplitter === splitterId}
            className="hidden lg:flex"
            onPointerDown={(e) =>
              handleRowSplitterPointerDown(e, column, rows, idx, zoneAxis)
            }
            onDoubleClick={() => resetRowPairWeights(row, nextRow)}
          />
        );
      }
    });

    return nodes;
  };

  const boardCssVars = {
    '--sched-left-pct': `${(layout.leftWidthRatio * 100).toFixed(2)}%`,
    '--sched-top-pct': `${(layout.topHeightRatio * 100).toFixed(2)}%`,
    '--sched-exp-right-pct': `${(layout.expandedRightWidthRatio * 100).toFixed(
      2
    )}%`,
    '--sched-pair-pct': `${(layout.pairSplitRatio * 100).toFixed(2)}%`,
  } as React.CSSProperties;

  return (
    <div
      style={boardCssVars}
      className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden"
    >
      {/* Mobile / narrow viewport tab switch + Layout orientation & Reset controls */}
      <div className="flex shrink-0 items-center justify-between gap-2">
        <div className="inline-flex rounded-[10px] border border-line bg-surface-subtle p-0.5 lg:hidden">
          {(
            [
              { id: 'calendar', label: `Calendar (${upcomingEvents.length})` },
              { id: 'tasks', label: `Tasks (${stats.openTasks})` },
              { id: 'courses', label: `Classroom (${buckets.active.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setNarrowSection(item.id)}
              className={`rounded-lg px-2.5 py-1 text-[12px] font-semibold cursor-pointer ${
                narrowSection === item.id
                  ? 'bg-[var(--route-accent)] text-white'
                  : 'text-ink-muted'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="ml-auto hidden items-center gap-1.5 lg:flex">
          {!calendarExpanded && (
            <div
              role="group"
              aria-label="Card layout preview"
              className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface-subtle p-1"
            >
              {/* Horizontal columns layout preview */}
              <button
                type="button"
                onClick={() =>
                  setLayout((prev) => ({ ...prev, orientation: 'horizontal' }))
                }
                aria-label="Columns layout"
                aria-pressed={layout.orientation === 'horizontal'}
                title="Columns arrangement (side-by-side)"
                className={`me2-schedule-hover-cell group/prev flex h-6 w-9 items-stretch gap-[2px] rounded-lg border p-[3px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${
                  layout.orientation === 'horizontal'
                    ? 'border-[var(--route-accent)] bg-[var(--route-accent-wash-strong)] shadow-xs'
                    : 'border-transparent bg-surface/60 hover:border-line-strong hover:bg-surface-hover'
                }`}
              >
                <span className="flex w-[34%] flex-col gap-[2px]">
                  <span
                    className={`flex-1 rounded-[2px] transition-colors ${
                      layout.orientation === 'horizontal'
                        ? 'bg-[var(--route-accent)]/75'
                        : 'bg-ink-faint/45 group-hover/prev:bg-ink-muted/70'
                    }`}
                  />
                  <span
                    className={`flex-1 rounded-[2px] transition-colors ${
                      layout.orientation === 'horizontal'
                        ? 'bg-[var(--route-accent)]/45'
                        : 'bg-ink-faint/30 group-hover/prev:bg-ink-muted/50'
                    }`}
                  />
                </span>
                <span className="flex flex-1 flex-col gap-[2px]">
                  <span
                    className={`h-[44%] rounded-[2px] transition-colors ${
                      layout.orientation === 'horizontal'
                        ? 'bg-[var(--route-accent)]/60'
                        : 'bg-ink-faint/35 group-hover/prev:bg-ink-muted/60'
                    }`}
                  />
                  <span className="flex flex-1 gap-[2px]">
                    <span
                      className={`flex-1 rounded-[2px] transition-colors ${
                        layout.orientation === 'horizontal'
                          ? 'bg-[var(--route-accent)]/40'
                          : 'bg-ink-faint/25 group-hover/prev:bg-ink-muted/45'
                      }`}
                    />
                    <span
                      className={`flex-1 rounded-[2px] transition-colors ${
                        layout.orientation === 'horizontal'
                          ? 'bg-[var(--route-accent)]/40'
                          : 'bg-ink-faint/25 group-hover/prev:bg-ink-muted/45'
                      }`}
                    />
                  </span>
                </span>
              </button>

              {/* Vertical rows layout preview */}
              <button
                type="button"
                onClick={() =>
                  setLayout((prev) => ({ ...prev, orientation: 'vertical' }))
                }
                aria-label="Rows layout"
                aria-pressed={layout.orientation === 'vertical'}
                title="Rows arrangement (top & bottom)"
                className={`me2-schedule-hover-cell group/prev flex h-6 w-9 flex-col items-stretch gap-[2px] rounded-lg border p-[3px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${
                  layout.orientation === 'vertical'
                    ? 'border-[var(--route-accent)] bg-[var(--route-accent-wash-strong)] shadow-xs'
                    : 'border-transparent bg-surface/60 hover:border-line-strong hover:bg-surface-hover'
                }`}
              >
                <span className="flex h-[46%] gap-[2px]">
                  <span
                    className={`flex-1 rounded-[2px] transition-colors ${
                      layout.orientation === 'vertical'
                        ? 'bg-[var(--route-accent)]/75'
                        : 'bg-ink-faint/45 group-hover/prev:bg-ink-muted/70'
                    }`}
                  />
                  <span
                    className={`flex-1 rounded-[2px] transition-colors ${
                      layout.orientation === 'vertical'
                        ? 'bg-[var(--route-accent)]/50'
                        : 'bg-ink-faint/35 group-hover/prev:bg-ink-muted/55'
                    }`}
                  />
                </span>
                <span className="flex flex-1 gap-[2px]">
                  <span
                    className={`flex-1 rounded-[2px] transition-colors ${
                      layout.orientation === 'vertical'
                        ? 'bg-[var(--route-accent)]/55'
                        : 'bg-ink-faint/35 group-hover/prev:bg-ink-muted/55'
                    }`}
                  />
                  <span
                    className={`flex-1 rounded-[2px] transition-colors ${
                      layout.orientation === 'vertical'
                        ? 'bg-[var(--route-accent)]/40'
                        : 'bg-ink-faint/25 group-hover/prev:bg-ink-muted/45'
                    }`}
                  />
                  <span
                    className={`flex-1 rounded-[2px] transition-colors ${
                      layout.orientation === 'vertical'
                        ? 'bg-[var(--route-accent)]/40'
                        : 'bg-ink-faint/25 group-hover/prev:bg-ink-muted/45'
                    }`}
                  />
                </span>
              </button>
            </div>
          )}

          {layoutCustomized && (
            <button
              type="button"
              onClick={() => setLayout(resetScheduleLayout())}
              className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-2.5 text-[11.5px] font-semibold text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-hover hover:text-ink cursor-pointer"
              title="Reset box arrangement and sizes to default"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Reset layout</span>
            </button>
          )}
        </div>
      </div>

      {/* EXPANDED CALENDAR LAYOUT vs COMPACT TILING LAYOUT */}
      <div
        ref={boardRowRef}
        className={`flex min-h-0 flex-1 flex-col gap-3 lg:gap-0 ${
          isVerticalBoard ? 'lg:flex-col' : 'lg:flex-row'
        }`}
      >
        {/* ZONE 1 (LEFT COLUMN or TOP ROW) */}
        <div
          ref={leftColRef}
          onDragOver={(e) => {
            if (calendarExpanded) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
          }}
          onDrop={(e) => {
            if (!calendarExpanded) handleDropOnColumn(e, 'left');
          }}
          className={`me2-scroll min-h-0 min-w-0 gap-3 overflow-auto overscroll-contain lg:gap-0 ${
            isResizingAny ? '' : 'me2-schedule-col-transition'
          } ${
            isVerticalBoard ? 'flex-col lg:flex-row' : 'flex-col'
          } ${
            calendarExpanded
              ? 'w-full flex-1 lg:w-[calc(100%-var(--sched-exp-right-pct)-6px)] lg:flex-none'
              : isVerticalBoard
                ? 'w-full shrink-0 lg:h-[calc(var(--sched-top-pct)-6px)] lg:flex-none'
                : 'w-full shrink-0 lg:w-[calc(var(--sched-left-pct)-6px)]'
          } ${narrowSection === 'calendar' ? 'flex' : 'hidden lg:flex'}`}
        >
          {calendarExpanded ? (
            <ScheduleInteractiveCalendar
              anchorDate={anchorDate}
              cells={monthCells}
              markersMap={markersMap}
              expanded
              selectedEventId={selectedEventId}
              onToggleExpand={() => setCalendarExpanded(false)}
              onSelectDay={handleSelectDay}
              onOpenDayView={onOpenDayView}
              onShiftMonth={onShiftMonth}
              onSelectEvent={onSelectEvent}
              onCreateAtDate={(date) => onCreateEvent(date)}
            />
          ) : (
            renderColumnBoxes(layout.leftOrder, 'left')
          )}
        </div>

        {/* MAIN TILING SPLITTER (desktop lg+) */}
        <ScheduleTilingSplitter
          orientation={isVerticalBoard ? 'horizontal' : 'vertical'}
          label={
            isVerticalBoard
              ? 'Resize top and bottom schedule rows'
              : 'Resize schedule columns'
          }
          active={activeSplitter === 'col-main'}
          atLimit={limitSplitter === 'col-main'}
          className="hidden lg:flex"
          onPointerDown={handleColumnDividerPointerDown}
          onDoubleClick={() =>
            setLayout((prev) => ({
              ...prev,
              leftWidthRatio: DEFAULT_SCHEDULE_LAYOUT.leftWidthRatio,
              topHeightRatio: DEFAULT_SCHEDULE_LAYOUT.topHeightRatio,
              expandedRightWidthRatio:
                DEFAULT_SCHEDULE_LAYOUT.expandedRightWidthRatio,
            }))
          }
        />

        {/* ZONE 2 (RIGHT COLUMN or BOTTOM ROW) */}
        <div
          ref={rightColRef}
          key={
            calendarExpanded
              ? 'expanded-rail'
              : `compact-rail-${layout.orientation}`
          }
          onDragOver={(e) => {
            if (calendarExpanded) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
          }}
          onDrop={(e) => {
            if (!calendarExpanded) handleDropOnColumn(e, 'right');
          }}
          className={`me2-scroll me2-schedule-rail-in min-h-0 min-w-0 gap-3 overflow-auto overscroll-contain lg:gap-0 ${
            isResizingAny ? '' : 'me2-schedule-col-transition'
          } ${
            isVerticalBoard ? 'flex-col lg:flex-row' : 'flex-col'
          } ${
            calendarExpanded
              ? 'w-full shrink-0 lg:w-[calc(var(--sched-exp-right-pct)-6px)]'
              : isVerticalBoard
                ? 'w-full flex-1 lg:h-[calc(100%-var(--sched-top-pct)-6px)] lg:flex-none'
                : 'w-full flex-1 lg:w-[calc(100%-var(--sched-left-pct)-6px)] lg:flex-none'
          } ${narrowSection === 'calendar' ? 'hidden lg:flex' : 'flex'}`}
        >
          {calendarExpanded ? (
            <div className="flex min-h-0 flex-1 flex-col gap-3">
              {renderSelectedDayCard('shrink-0 hidden lg:flex')}

              {/* Tabbed Tasks | Classroom on the side rail when calendar is expanded */}
              <div className="flex min-h-0 flex-1 flex-col gap-2">
                <div className="hidden shrink-0 items-center justify-between lg:flex">
                  <div className="inline-flex rounded-lg border border-line bg-surface-subtle p-0.5">
                    <button
                      type="button"
                      onClick={() => setCompactRightTab('tasks')}
                      className={`rounded-md px-2.5 py-1 text-[11.5px] font-semibold transition-colors cursor-pointer ${
                        compactRightTab === 'tasks'
                          ? 'bg-surface text-ink shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      Tasks ({stats.openTasks})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompactRightTab('courses')}
                      className={`rounded-md px-2.5 py-1 text-[11.5px] font-semibold transition-colors cursor-pointer ${
                        compactRightTab === 'courses'
                          ? 'bg-surface text-ink shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      Classroom ({buckets.active.length})
                    </button>
                  </div>
                </div>

                {narrowSection === 'courses'
                  ? renderClassroomCard('flex-1')
                  : narrowSection === 'tasks'
                    ? renderTasksCard('flex-1')
                    : compactRightTab === 'tasks'
                      ? renderTasksCard('flex-1')
                      : renderClassroomCard('flex-1')}
              </div>
            </div>
          ) : (
            <>
              {/* Tablet lg switcher when < xl */}
              {layout.rightOrder.includes('tasks') &&
                layout.rightOrder.includes('classroom') && (
                  <div className="mb-2 hidden items-center justify-between lg:flex xl:hidden">
                    <div className="inline-flex rounded-lg border border-line bg-surface-subtle p-0.5">
                      <button
                        type="button"
                        onClick={() => setCompactRightTab('tasks')}
                        className={`rounded-md px-3 py-1 text-[12px] font-semibold transition-colors cursor-pointer ${
                          compactRightTab === 'tasks'
                            ? 'bg-[var(--route-accent)] text-white'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        Tasks ({stats.openTasks})
                      </button>
                      <button
                        type="button"
                        onClick={() => setCompactRightTab('courses')}
                        className={`rounded-md px-3 py-1 text-[12px] font-semibold transition-colors cursor-pointer ${
                          compactRightTab === 'courses'
                            ? 'bg-[var(--route-accent)] text-white'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        Classroom ({buckets.active.length})
                      </button>
                    </div>
                  </div>
                )}

              {renderColumnBoxes(layout.rightOrder, 'right')}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
