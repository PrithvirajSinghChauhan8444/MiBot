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
  MAX_EXPANDED_RIGHT_RATIO,
  MIN_EXPANDED_RIGHT_RATIO,
  resetScheduleLayout,
  saveScheduleLayout,
  transposeScheduleLayout,
  type ScheduleBoxId,
  type ScheduleLayoutState,
} from './scheduleLayoutStorage';
import {
  SPLITTER_SIZE_PX,
  clampSplitWeight,
  findEdgeSplit,
  getNodeAtPath,
  minSizeForNode,
  moveBoxInTree,
  resolveScheduleDropZone,
  updateScheduleSplitWeights,
  type ScheduleDropZone,
  type ScheduleEdgeSide,
  type ScheduleTilingNode,
} from './scheduleTilingTree';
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

interface ScheduleDropTarget {
  boxId: ScheduleBoxId;
  zone: ScheduleDropZone;
}

function getSplitPathKey(path: number[]): string {
  return path.length === 0 ? 'root' : path.join('.');
}

function isLeafVisibleInNarrowSection(
  id: ScheduleBoxId,
  section: NarrowSection
): boolean {
  if (id === 'calendar' || id === 'selectedDay') return section === 'calendar';
  if (id === 'tasks') return section === 'tasks';
  if (id === 'classroom') return section === 'courses';
  return section !== 'calendar';
}

function treeHasVisibleLeaf(
  node: ScheduleTilingNode,
  section: NarrowSection
): boolean {
  if (node.kind === 'box') return isLeafVisibleInNarrowSection(node.id, section);
  return node.children.some((child) => treeHasVisibleLeaf(child, section));
}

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
  const [dropTarget, setDropTarget] = useState<ScheduleDropTarget | null>(null);
  const [activeSplitter, setActiveSplitter] = useState<string | null>(null);
  const [limitSplitter, setLimitSplitter] = useState<string | null>(null);
  const [activeCorner, setActiveCorner] = useState<{
    boxId: ScheduleBoxId;
    corner: ScheduleCorner;
  } | null>(null);
  const boardRowRef = useRef<HTMLDivElement | null>(null);
  const splitRefs = useRef(new Map<string, HTMLDivElement>());

  useEffect(() => {
    saveScheduleLayout(layout);
  }, [layout]);

  const layoutCustomized = useMemo(
    () => !isDefaultScheduleLayout(layout),
    [layout]
  );

  const isResizingAny = activeSplitter !== null || activeCorner !== null;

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

  const handleDragOverBox = (
    e: React.DragEvent,
    targetId: ScheduleBoxId
  ) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    if (!draggedBoxId || draggedBoxId === targetId) {
      setDropTarget((prev) => (prev ? null : prev));
      return;
    }
    const zone = resolveScheduleDropZone(
      e.clientX,
      e.clientY,
      e.currentTarget.getBoundingClientRect()
    );
    setDropTarget((prev) =>
      prev && prev.boxId === targetId && prev.zone === zone
        ? prev
        : { boxId: targetId, zone }
    );
  };

  const handleDropOnBox = (e: React.DragEvent, targetId: ScheduleBoxId) => {
    e.preventDefault();
    e.stopPropagation();
    const sourceId =
      draggedBoxId ?? (e.dataTransfer.getData('text/plain') as ScheduleBoxId);
    const zone =
      dropTarget && dropTarget.boxId === targetId
        ? dropTarget.zone
        : 'center';
    setDraggedBoxId(null);
    setDropTarget(null);
    if (!sourceId || sourceId === targetId) return;

    setLayout((prev) => ({
      ...prev,
      root: moveBoxInTree(prev.root, sourceId, targetId, zone),
    }));
  };

  const handleDropOnBoxEnd = () => {
    setDraggedBoxId(null);
    setDropTarget(null);
  };

  const buildExpandedSplitUpdater = ():
    | ((moveEvent: PointerEvent) => boolean)
    | null => {
    const container = boardRowRef.current;
    if (!container) return null;

    const bounds = container.getBoundingClientRect();
    const totalWidth = Math.max(1, bounds.width);
    const minRightPx = Math.max(
      280,
      ...(['selectedDay', 'tasks', 'classroom'] as ScheduleBoxId[]).map(
        (id) => BOX_MIN_SIZES[id].minWidthPx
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
  };

  const handleExpandedSplitterPointerDown = (
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    const updater = buildExpandedSplitUpdater();
    if (!updater) return;
    startTilingDrag('expanded-rail', updater);
  };

  const buildSplitUpdater = (
    splitPath: number[],
    boundaryIndex: number
  ): ((moveEvent: PointerEvent) => boolean) | null => {
    const container = splitRefs.current.get(getSplitPathKey(splitPath));
    const splitNode = getNodeAtPath(layout.root, splitPath);
    if (!container || !splitNode || splitNode.kind !== 'split') return null;
    const first = splitNode.children[boundaryIndex];
    const second = splitNode.children[boundaryIndex + 1];
    if (!first || !second) return null;

    const axis = splitNode.direction;
    const bounds = container.getBoundingClientRect();
    const totalSize = axis === 'horizontal' ? bounds.width : bounds.height;
    const weights = splitNode.weights;
    const count = splitNode.children.length;
    const totalWeight = weights.reduce((sum, weight) => sum + weight, 0) || 1;
    const pairWeight =
      (weights[boundaryIndex] ?? 1) + (weights[boundaryIndex + 1] ?? 1);
    const availableSize = Math.max(
      1,
      totalSize - SPLITTER_SIZE_PX * Math.max(0, count - 1)
    );
    const minA = minSizeForNode(first, axis);
    const minB = minSizeForNode(second, axis);
    const pairSizePx = Math.max(
      minA + minB,
      (pairWeight / totalWeight) * availableSize
    );
    const offsetBeforePair =
      weights
        .slice(0, boundaryIndex)
        .reduce(
          (sum, weight) => sum + (weight / totalWeight) * availableSize,
          0
        ) +
      boundaryIndex * SPLITTER_SIZE_PX;
    const pairStart =
      (axis === 'horizontal' ? bounds.left : bounds.top) + offsetBeforePair;

    return (moveEvent: PointerEvent) => {
      const pointer = axis === 'horizontal' ? moveEvent.clientX : moveEvent.clientY;
      const rawSizeA = pointer - pairStart;
      const maxSizeA = Math.max(minA, pairSizePx - minB);
      const clampedSizeA = Math.min(maxSizeA, Math.max(minA, rawSizeA));
      const nextWeightA = clampSplitWeight(
        (clampedSizeA / pairSizePx) * pairWeight
      );
      const nextWeightB = clampSplitWeight(pairWeight - nextWeightA);

      setLayout((prev) => {
        const nextRoot = updateScheduleSplitWeights(
          prev.root,
          splitPath,
          (currentWeights) => {
            if (currentWeights.length <= boundaryIndex + 1) return currentWeights;
            const nextWeights = [...currentWeights];
            nextWeights[boundaryIndex] = nextWeightA;
            nextWeights[boundaryIndex + 1] = nextWeightB;
            return nextWeights;
          }
        );
        return nextRoot === prev.root ? prev : { ...prev, root: nextRoot };
      });

      return rawSizeA <= minA || rawSizeA >= maxSizeA;
    };
  };

  const handleTreeSplitterPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    splitPath: number[],
    boundaryIndex: number
  ) => {
    e.preventDefault();
    const updater = buildSplitUpdater(splitPath, boundaryIndex);
    if (!updater) return;
    startTilingDrag(
      `split-${getSplitPathKey(splitPath)}-${boundaryIndex}`,
      updater
    );
  };

  const resetAdjacentSplitWeights = (
    splitPath: number[],
    boundaryIndex: number
  ) => {
    setLayout((prev) => {
      const nextRoot = updateScheduleSplitWeights(
        prev.root,
        splitPath,
        (weights) => {
          if (weights.length <= boundaryIndex + 1) return weights;
          const nextWeights = [...weights];
          const average = (nextWeights[boundaryIndex] + nextWeights[boundaryIndex + 1]) / 2;
          nextWeights[boundaryIndex] = average;
          nextWeights[boundaryIndex + 1] = average;
          return nextWeights;
        }
      );
      return nextRoot === prev.root ? prev : { ...prev, root: nextRoot };
    });
  };

  const handleCornerDrag = (
    e: React.PointerEvent<HTMLDivElement>,
    boxId: ScheduleBoxId,
    corner: ScheduleCorner
  ) => {
    e.preventDefault();
    e.stopPropagation();

    const sides: ScheduleEdgeSide[] = [];
    if (corner === 'nw' || corner === 'sw') sides.push('left');
    else sides.push('right');
    if (corner === 'nw' || corner === 'ne') sides.push('top');
    else sides.push('bottom');

    const updaters: ((moveEvent: PointerEvent) => boolean)[] = [];
    for (const side of sides) {
      const edge = findEdgeSplit(layout.root, boxId, side);
      if (!edge) continue;
      const updater = buildSplitUpdater(edge.splitPath, edge.boundaryIndex);
      if (updater) updaters.push(updater);
    }
    if (updaters.length === 0) return;

    startTilingDrag(
      `corner-${boxId}-${corner}`,
      (moveEvent) => {
        let anyLimit = false;
        for (const updater of updaters) {
          if (updater(moveEvent)) anyLimit = true;
        }
        return anyLimit;
      },
      { boxId, corner }
    );
  };

  const setBoardOrientation = (next: 'horizontal' | 'vertical') => {
    setLayout((prev) =>
      prev.orientation === next ? prev : transposeScheduleLayout(prev)
    );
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

  const renderBox = (boxId: ScheduleBoxId) => {
    const meta = boxMeta[boxId];
    const cornerEdges: CornerResizeEdges = {
      top: Boolean(findEdgeSplit(layout.root, boxId, 'top')),
      bottom: Boolean(findEdgeSplit(layout.root, boxId, 'bottom')),
      left: Boolean(findEdgeSplit(layout.root, boxId, 'left')),
      right: Boolean(findEdgeSplit(layout.root, boxId, 'right')),
    };
    const dropZone =
      dropTarget && dropTarget.boxId === boxId && draggedBoxId !== boxId
        ? dropTarget.zone
        : null;

    return (
      <ScheduleBoxFrame
        key={boxId}
        boxId={boxId}
        label={meta.label}
        flexWeight={1}
        isResizing={isResizingAny}
        isDragging={draggedBoxId === boxId}
        isDropTarget={dropZone !== null}
        dropZone={dropZone}
        activeCorner={
          activeCorner?.boxId === boxId ? activeCorner.corner : null
        }
        cornerEdges={cornerEdges}
        className="h-full w-full min-h-0"
        onDragStartBox={(id) => setDraggedBoxId(id)}
        onDragOverBox={(e, id) => handleDragOverBox(e, id)}
        onDropOnBox={handleDropOnBox}
        onDragEndBox={handleDropOnBoxEnd}
        onCornerPointerDown={(e, corner) => handleCornerDrag(e, boxId, corner)}
      >
        {meta.render()}
      </ScheduleBoxFrame>
    );
  };

  const renderLayoutNode = (
    node: ScheduleTilingNode,
    path: number[],
    isRoot = false
  ): React.ReactNode => {
    if (node.kind === 'box') return renderBox(node.id);

    const splitKey = getSplitPathKey(path);
    return (
      <div
        ref={(element) => {
          if (element) splitRefs.current.set(splitKey, element);
          else splitRefs.current.delete(splitKey);
        }}
        className={`flex min-h-0 min-w-0 flex-col gap-3 lg:gap-0 ${
          node.direction === 'horizontal' ? 'lg:flex-row' : ''
        } ${isRoot ? 'flex-1' : 'h-full w-full'}`}
      >
        {node.children.map((child, index) => {
          const childPath = [...path, index];
          const mobileVisible = treeHasVisibleLeaf(child, narrowSection);
          const splitterId = `split-${splitKey}-${index}`;
          const childKey =
            child.kind === 'box'
              ? child.id
              : `split-${child.children
                  .map((grandChild) =>
                    grandChild.kind === 'box' ? grandChild.id : 'group'
                  )
                  .join('-')}`;
          return (
            <React.Fragment key={`${splitKey}-${index}-${childKey}`}>
              <div
                className={`me2-schedule-tile-node min-h-0 min-w-0 ${
                  mobileVisible ? 'flex' : 'hidden lg:flex'
                }`}
                style={
                  {
                    flexGrow: node.weights[index] ?? 1,
                    flexShrink: 1,
                    flexBasis: '0%',
                    '--sched-min-w': `${minSizeForNode(child, 'horizontal')}px`,
                    '--sched-min-h': `${minSizeForNode(child, 'vertical')}px`,
                  } as React.CSSProperties
                }
              >
                {renderLayoutNode(child, childPath)}
              </div>
              {index < node.children.length - 1 && (
                <ScheduleTilingSplitter
                  orientation={
                    node.direction === 'horizontal' ? 'vertical' : 'horizontal'
                  }
                  label="Resize tiled panes"
                  active={activeSplitter === splitterId}
                  atLimit={limitSplitter === splitterId}
                  className="hidden lg:flex"
                  onPointerDown={(e) =>
                    handleTreeSplitterPointerDown(e, path, index)
                  }
                  onDoubleClick={() => resetAdjacentSplitWeights(path, index)}
                />
              )}
            </React.Fragment>
          );
        })}
      </div>
    );
  };

  const renderCompactTree = () => (
    <div className="me2-scroll flex min-h-0 flex-1 flex-col overflow-auto overscroll-contain lg:overflow-hidden">
      {renderLayoutNode(layout.root, [], true)}
    </div>
  );

  const boardCssVars = {
    '--sched-exp-right-pct': `${(layout.expandedRightWidthRatio * 100).toFixed(
      2
    )}%`,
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
              aria-label="Tile layout orientation"
              className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface-subtle p-1"
            >
              <button
                type="button"
                onClick={() => setBoardOrientation('horizontal')}
                aria-label="Horizontal tiling"
                aria-pressed={layout.orientation === 'horizontal'}
                title="Horizontal tiling (transpose layout)"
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

              <button
                type="button"
                onClick={() => setBoardOrientation('vertical')}
                aria-label="Vertical tiling"
                aria-pressed={layout.orientation === 'vertical'}
                title="Vertical tiling (transpose layout)"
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
        className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row lg:gap-0"
      >
        {calendarExpanded ? (
          <>
            <div
              className={`me2-scroll min-h-0 min-w-0 flex-col gap-3 overflow-auto overscroll-contain lg:gap-0 ${
                isResizingAny ? '' : 'me2-schedule-col-transition'
              } w-full flex-1 lg:w-[calc(100%-var(--sched-exp-right-pct)-6px)] lg:flex-none ${
                narrowSection === 'calendar' ? 'flex' : 'hidden lg:flex'
              }`}
            >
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
            </div>

            <ScheduleTilingSplitter
              orientation="vertical"
              label="Resize schedule columns"
              active={activeSplitter === 'expanded-rail'}
              atLimit={limitSplitter === 'expanded-rail'}
              className="hidden lg:flex"
              onPointerDown={handleExpandedSplitterPointerDown}
              onDoubleClick={() =>
                setLayout((prev) => ({
                  ...prev,
                  expandedRightWidthRatio:
                    DEFAULT_SCHEDULE_LAYOUT.expandedRightWidthRatio,
                }))
              }
            />

            <div
              key="expanded-rail"
              className={`me2-scroll me2-schedule-rail-in min-h-0 min-w-0 flex-col gap-3 overflow-auto overscroll-contain lg:gap-0 ${
                isResizingAny ? '' : 'me2-schedule-col-transition'
              } w-full shrink-0 lg:w-[calc(var(--sched-exp-right-pct)-6px)] ${
                narrowSection === 'calendar' ? 'hidden lg:flex' : 'flex'
              }`}
            >
              <div className="flex min-h-0 flex-1 flex-col gap-3">
                {renderSelectedDayCard('shrink-0 hidden lg:flex')}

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
            </div>
          </>
        ) : (
          renderCompactTree()
        )}
      </div>
    </div>
  );
};
