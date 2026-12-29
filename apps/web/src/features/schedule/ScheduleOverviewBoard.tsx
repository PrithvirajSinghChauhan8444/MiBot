import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  MapPin,
  Plus,
  Repeat,
  X,
} from 'lucide-react';
import { Checkbox } from '../../components/ui/Checkbox';
import { ConfirmIconButton } from '../../components/ui/ConfirmIconButton';
import { DueBadge } from '../../components/ui/DueBadge';
import {
  combineDateAndTime,
  dueUrgency,
  formatMonthDayYear,
  isSameDay,
  parseDue,
  startOfDay,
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
import { ScheduleSelect } from './ScheduleSelect';
import {
  BOX_MIN_SIZES,
  DEFAULT_SCHEDULE_LAYOUT,
  isDefaultScheduleLayout,
  loadScheduleLayout,
  MAX_EXPANDED_RIGHT_RATIO,
  MIN_EXPANDED_RIGHT_RATIO,
  resetScheduleLayout,
  saveScheduleLayout,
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
  onLayoutResetReady: (reset: () => void, customized: boolean) => void;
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
  onLayoutResetReady,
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
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    saveScheduleLayout(layout);
  }, [layout]);

  const layoutCustomized = useMemo(
    () => !isDefaultScheduleLayout(layout),
    [layout]
  );

  useEffect(() => {
    onLayoutResetReady(
      () => setLayout(resetScheduleLayout()),
      layoutCustomized
    );
  }, [layoutCustomized, onLayoutResetReady]);

  const isResizingAny = activeSplitter !== null || activeCorner !== null;

  useEffect(
    () => () => {
      dragCleanupRef.current?.();
      document.body.classList.remove('me2-schedule-resizing');
      document.body.classList.remove('me2-schedule-reordering');
      document.body.style.removeProperty('--sched-resize-blur');
    },
    []
  );

  const startTilingDrag = (
    splitterId: string,
    onMoveFrame: (moveEvent: PointerEvent) => boolean,
    cornerInfo?: { boxId: ScheduleBoxId; corner: ScheduleCorner }
  ) => {
    dragCleanupRef.current?.();
    setActiveSplitter(splitterId);
    setLimitSplitter(null);
    if (cornerInfo) setActiveCorner(cornerInfo);
    document.body.classList.add('me2-schedule-resizing');

    const makePointerEvent = (x: number, y: number) =>
      ({ clientX: x, clientY: y } as PointerEvent);

    let initialized = false;
    let released = false;
    let finished = false;
    let posX = 0;
    let posY = 0;
    let targetX = 0;
    let targetY = 0;
    let velX = 0;
    let velY = 0;
    let rafId: number | null = null;
    let lastFrameTime = 0;
    let limitActive = false;

    const applyLimit = (hitLimit: boolean) => {
      if (hitLimit === limitActive) return;
      limitActive = hitLimit;
      setLimitSplitter(hitLimit ? splitterId : null);
    };

    const applyBlur = (speed: number) => {
      const blur = Math.min(1.8, Math.max(0, (speed - 140) / 850));
      document.body.style.setProperty(
        '--sched-resize-blur',
        `${blur.toFixed(2)}px`
      );
    };

    const finish = () => {
      if (finished) return;
      finished = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onRelease);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', onCancel);
      setActiveSplitter(null);
      setLimitSplitter(null);
      setActiveCorner(null);
      document.body.classList.remove('me2-schedule-resizing');
      document.body.style.removeProperty('--sched-resize-blur');
      if (dragCleanupRef.current === finish) dragCleanupRef.current = null;
    };

    const tick = (now: number) => {
      rafId = null;
      if (finished) return;
      if (lastFrameTime === 0) lastFrameTime = now;
      const dt = Math.min(0.032, Math.max(0.001, (now - lastFrameTime) / 1000));
      lastFrameTime = now;

      // Under-damped spring: follows the pointer smoothly, picks up velocity on
      // release and settles with a gentle overshoot (damping ratio ~0.63).
      const stiffness = 560;
      const damping = 30;
      velX += (-stiffness * (posX - targetX) - damping * velX) * dt;
      velY += (-stiffness * (posY - targetY) - damping * velY) * dt;
      posX += velX * dt;
      posY += velY * dt;

      const speed = Math.hypot(velX, velY);
      applyBlur(speed);
      const hitLimit = onMoveFrame(makePointerEvent(posX, posY));
      applyLimit(hitLimit);

      const atRest =
        Math.abs(posX - targetX) < 0.35 &&
        Math.abs(posY - targetY) < 0.35 &&
        speed < 5;
      if (released && atRest) {
        finish();
        return;
      }
      if (!released && atRest) {
        applyBlur(0);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    const onMove = (event: PointerEvent) => {
      if (!initialized) {
        initialized = true;
        posX = event.clientX;
        posY = event.clientY;
        targetX = event.clientX;
        targetY = event.clientY;
        velX = 0;
        velY = 0;
        lastFrameTime = 0;
      } else {
        targetX = event.clientX;
        targetY = event.clientY;
      }
      if (rafId === null && !finished) {
        lastFrameTime = 0;
        rafId = requestAnimationFrame(tick);
      }
    };

    const onRelease = () => {
      if (finished) return;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onRelease);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', onCancel);
      released = true;
      if (!initialized) {
        finish();
        return;
      }
      if (rafId === null) {
        lastFrameTime = 0;
        rafId = requestAnimationFrame(tick);
      }
      window.setTimeout(() => {
        if (!finished) finish();
      }, 750);
    };

    const onCancel = () => finish();

    dragCleanupRef.current = finish;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onRelease);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', onCancel);
  };

  const stepExpandedSplitter = (direction: -1 | 1) => {
    setLayout((prev) => {
      const next = Math.min(
        MAX_EXPANDED_RIGHT_RATIO,
        Math.max(
          MIN_EXPANDED_RIGHT_RATIO,
          prev.expandedRightWidthRatio - direction * 0.04
        )
      );
      return Math.abs(next - prev.expandedRightWidthRatio) < 0.0001
        ? prev
        : { ...prev, expandedRightWidthRatio: next };
    });
  };

  const stepTreeSplitter = (
    splitPath: number[],
    boundaryIndex: number,
    direction: -1 | 1
  ) => {
    setLayout((prev) => {
      const nextRoot = updateScheduleSplitWeights(
        prev.root,
        splitPath,
        (weights) => {
          if (weights.length <= boundaryIndex + 1) return weights;
          const pairWeight =
            weights[boundaryIndex] + weights[boundaryIndex + 1];
          const nextWeightA = clampSplitWeight(
            weights[boundaryIndex] + direction * pairWeight * 0.06
          );
          const boundedA = Math.min(
            pairWeight - 0.08,
            Math.max(0.08, nextWeightA)
          );
          const nextWeights = [...weights];
          nextWeights[boundaryIndex] = boundedA;
          nextWeights[boundaryIndex + 1] = pairWeight - boundedA;
          return nextWeights;
        }
      );
      return nextRoot === prev.root ? prev : { ...prev, root: nextRoot };
    });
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
    document.body.classList.remove('me2-schedule-reordering');
    if (!sourceId || sourceId === targetId) return;

    setLayout((prev) => ({
      ...prev,
      root: moveBoxInTree(prev.root, sourceId, targetId, zone),
    }));
  };

  const handleDropOnBoxEnd = () => {
    setDraggedBoxId(null);
    setDropTarget(null);
    document.body.classList.remove('me2-schedule-reordering');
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

  const [taskFilter, setTaskFilter] = useState<TaskFilter>('open');
  const [showQuickTask, setShowQuickTask] = useState(false);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickDue, setQuickDue] = useState('');

  const [courseTab, setCourseTab] = useState<CourseTab>('active');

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
  };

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

  const activeCoursePool =
    courseTab === 'active'
      ? buckets.active
      : courseTab === 'undated'
        ? buckets.undated
        : courseTab === 'archived'
          ? buckets.archived
          : buckets.submitted;

  const resetTaskFeed = () => {
    if (tasksScrollRef.current) tasksScrollRef.current.scrollTop = 0;
  };

  const resetCourseFeed = () => {
    if (coursesScrollRef.current) coursesScrollRef.current.scrollTop = 0;
  };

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

  const overdueTaskCount = tasks.filter((t) => {
    if (t.completed) return false;
    const parsed = parseDue(t.due ?? t.dueLabel, now);
    return parsed ? dueUrgency(parsed, now) === 'overdue' : false;
  }).length;

  const selectedDayTitle = anchorDate.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const renderTaskRow = (task: TodoTask) => (
    <div
      key={task.id}
      className="me2-schedule-hover-cell group flex items-center gap-2.5 rounded-xl bg-[var(--sched-item)] px-3 py-2 hover:bg-[var(--sched-item-hover)]"
    >
      <Checkbox
        checked={task.completed}
        onChange={() => toggleTask(task.id)}
        disabled={task.readOnly}
        label={
          task.readOnly
            ? `${task.title} (read-only)`
            : `Mark ${task.title} ${task.completed ? 'not done' : 'done'}`
        }
        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${
          task.completed
            ? 'me2-sched-emerald-fill'
            : 'border-ink-faint bg-transparent hover:border-[var(--route-accent)]'
        } ${task.readOnly ? 'cursor-not-allowed opacity-60' : ''}`}
      />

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
      className="me2-schedule-hover-cell flex items-center gap-2.5 rounded-xl bg-[var(--sched-item)] px-3 py-2 hover:bg-[var(--sched-item-hover)]"
    >
      <span
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--sched-item-hover)] text-ink-secondary"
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

  const renderSelectedDayCard = (extraClass = '') => {
    const markerTaskCount = selectedDayMarkers?.tasks.length ?? 0;
    const markerCourseCount = selectedDayMarkers?.assignments.length ?? 0;
    const markerSummary = [
      markerTaskCount > 0
        ? `${markerTaskCount} ${markerTaskCount === 1 ? 'task' : 'tasks'} due`
        : null,
      markerCourseCount > 0
        ? `${markerCourseCount} Classroom due`
        : null,
    ]
      .filter(Boolean)
      .join(' · ');

    return (
      <section
        aria-label="Selected day agenda"
        className={`me2-sched-card me2-sched-card--day flex flex-col overflow-hidden ${extraClass}`}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 px-5 pt-4 pb-2">
          <h2 className="truncate font-display text-[18px] font-bold tracking-[-0.03em] text-ink">
            {selectedDayTitle}
          </h2>
          <button
            type="button"
            onClick={() => onOpenDayView(anchorDate)}
            className="shrink-0 text-[12px] font-semibold text-ink-muted transition-colors hover:text-ink cursor-pointer"
          >
            Open day →
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-2 px-4 pb-4">
          {selectedDayEvents.length === 0 ? (
            <p className="py-6 text-center text-[13px] leading-relaxed text-ink-muted">
              No events scheduled
              {markerSummary ? ` · ${markerSummary}` : ''}
            </p>
          ) : (
            <div className="me2-scroll min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain pr-0.5">
              {selectedDayEvents.map((ev) => {
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onSelectEvent(ev)}
                    data-event-color={ev.color}
                    className={`me2-schedule-hover-cell flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:-translate-y-[0.5px] cursor-pointer ${
                      selectedEventId === ev.id
                        ? 'ring-2 ring-[var(--route-accent)]'
                        : ''
                    }`}
                  >
                    <span
                      className="me2-sched-dot h-2 w-2 shrink-0 rounded-full"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold">
                        {ev.title}
                      </p>
                      <p className="truncate text-[11px] opacity-70">
                        {ev.allDay ? 'All day' : ev.timeRange}
                        {ev.location ? ` · ${ev.location}` : ''}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {selectedDayEvents.length > 0 &&
            (markerTaskCount > 0 || markerCourseCount > 0) && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {markerTaskCount > 0 && (
                  <span className="rounded-full bg-[var(--sched-item)] px-2.5 py-1 text-[11px] font-medium text-ink-secondary">
                    {markerTaskCount}{' '}
                    {markerTaskCount === 1 ? 'task' : 'tasks'} due
                  </span>
                )}
                {markerCourseCount > 0 && (
                  <span className="rounded-full bg-[var(--sched-item)] px-2.5 py-1 text-[11px] font-medium text-ink-secondary">
                    {markerCourseCount} Classroom due
                  </span>
                )}
              </div>
            )}
        </div>
      </section>
    );
  };

  const renderTasksCard = (extraClass = '') => (
    <section
      aria-label="Tasks"
      className={`me2-sched-card me2-sched-card--tasks flex min-h-0 flex-col overflow-hidden ${extraClass}`}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 px-5 pt-4 pb-2">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="font-display text-[18px] font-bold tracking-[-0.03em] text-ink">
            Tasks
          </h2>
          <span className="truncate text-[12px] font-medium tabular-nums text-ink-muted">
            {stats.openTasks} open
            {overdueTaskCount > 0 ? ` · ${overdueTaskCount} late` : ''}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <ScheduleSelect
            value={taskFilter}
            options={[
              { value: 'open', label: 'Open' },
              { value: 'due', label: 'Dated' },
              { value: 'done', label: 'Done' },
              { value: 'google', label: 'Google' },
            ]}
            onChange={(next) => {
              setTaskFilter(next);
              resetTaskFeed();
            }}
            ariaLabel="Filter tasks"
            align="end"
            className="me2-sched-select h-7 rounded-full pr-6 pl-2.5 text-[11.5px] font-semibold cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)]"
          />

          <button
            type="button"
            onClick={() => setShowQuickTask((prev) => !prev)}
            aria-expanded={showQuickTask}
            aria-label={showQuickTask ? 'Close quick task' : 'Add task'}
            title={showQuickTask ? 'Close quick task' : 'Add task'}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors cursor-pointer ${
              showQuickTask
                ? 'me2-sched-inverse'
                : 'bg-[var(--sched-item)] text-ink-secondary hover:bg-[var(--sched-item-hover)] hover:text-ink'
            }`}
          >
            {showQuickTask ? (
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {showQuickTask && (
        <form
          onSubmit={handleCreateQuickTask}
          className="me2-animate-popover mx-4 mb-2 flex flex-wrap items-center gap-1.5 rounded-2xl bg-[var(--sched-item)] p-2"
        >
          <input
            type="text"
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder="New task…"
            aria-label="New task title"
            autoFocus
            className="h-7 min-w-0 flex-1 rounded-xl bg-[var(--sched-item-hover)] px-2.5 text-[12px] text-ink placeholder:text-ink-faint focus:outline-none"
          />
          <input
            type="date"
            value={quickDue}
            onChange={(e) => setQuickDue(e.target.value)}
            aria-label="Task due date"
            className="h-7 rounded-xl bg-[var(--sched-item-hover)] px-2 text-[11px] text-ink-secondary focus:outline-none"
          />
          <button
            type="submit"
            disabled={!quickTitle.trim()}
            className="me2-sched-inverse inline-flex h-7 items-center rounded-xl px-3 text-[11.5px] font-semibold transition-opacity disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
          >
            Add
          </button>
        </form>
      )}

      <div
        ref={tasksScrollRef}
        className="me2-scroll min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain p-4 pt-2"
      >
        {isGoogleSyncing && tasks.length === 0 ? (
          <div className="space-y-1.5">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="me2-skeleton h-10 rounded-xl" />
            ))}
          </div>
        ) : filteredTasks.length === 0 ? (
          <p className="flex h-full min-h-[96px] items-center justify-center px-3 text-center text-[13px] text-ink-muted">
            {taskFilter === 'due'
              ? 'No dated tasks open'
              : taskFilter === 'done'
                ? 'No completed tasks yet'
                : 'All tasks clear'}
          </p>
        ) : (
          filteredTasks.map(renderTaskRow)
        )}
      </div>
    </section>
  );

  const renderClassroomCard = (extraClass = '') => (
    <section
      aria-label="Classroom deadlines"
      className={`me2-sched-card me2-sched-card--courses flex min-h-0 flex-col overflow-hidden ${extraClass}`}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 px-5 pt-4 pb-2">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="font-display text-[18px] font-bold tracking-[-0.03em] text-ink">
            Classroom
          </h2>
          <span className="truncate text-[12px] font-medium tabular-nums text-ink-muted">
            {buckets.active.length} active
          </span>
        </div>

        <div className="shrink-0">
          <ScheduleSelect
            value={courseTab}
            options={[
              { value: 'active', label: 'Active' },
              { value: 'undated', label: 'No date' },
              { value: 'archived', label: 'Past' },
              { value: 'done', label: 'Done' },
            ]}
            onChange={(next) => {
              setCourseTab(next);
              resetCourseFeed();
            }}
            ariaLabel="Filter Classroom work"
            align="end"
            className="me2-sched-select h-7 rounded-full pr-6 pl-2.5 text-[11.5px] font-semibold cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)]"
          />
        </div>
      </div>

      <div
        ref={coursesScrollRef}
        className="me2-scroll min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain p-4 pt-2"
      >
        {isGoogleSyncing && assignments.length === 0 ? (
          <div className="space-y-1.5">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="me2-skeleton h-10 rounded-xl" />
            ))}
          </div>
        ) : activeCoursePool.length === 0 ? (
          <p className="flex h-full min-h-[96px] items-center justify-center px-3 text-center text-[13px] text-ink-muted">
            {courseTab === 'active'
              ? 'No active deadlines'
              : courseTab === 'undated'
                ? 'No undated work'
                : courseTab === 'archived'
                  ? 'No past-due archive'
                  : 'No turned-in work yet'}
          </p>
        ) : (
          activeCoursePool.map(renderAssignmentRow)
        )}
      </div>
    </section>
  );

  const renderUpcomingCard = (extraClass = '') => (
    <section
      aria-label="Upcoming events"
      className={`me2-sched-card me2-sched-card--events flex min-h-0 flex-1 flex-col overflow-hidden px-5 py-4 ${extraClass}`}
    >
      <div className="flex shrink-0 items-baseline gap-2">
        <h2 className="font-display text-[18px] font-bold tracking-[-0.03em] text-[var(--sched-heading)]">
          Upcoming
        </h2>
        <span className="text-[12px] font-medium tabular-nums text-[var(--sched-muted)]">
          {upcomingEvents.length}
        </span>
      </div>

      {upcomingEvents.length === 0 ? (
        <p className="py-8 text-center text-[13px] text-[var(--sched-muted)]">
          No upcoming events.
        </p>
      ) : (
        <div className="me2-scroll mt-3 grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(200px,1fr))] content-start gap-2.5 overflow-y-auto overscroll-contain pr-0.5">
          {upcomingEvents.map((ev) => {
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => onSelectEvent(ev)}
                data-event-color={ev.color}
                className={`me2-schedule-hover-cell flex min-h-[98px] min-w-0 flex-col justify-between rounded-2xl px-3.5 py-3 text-left hover:-translate-y-[1px] cursor-pointer ${
                  selectedEventId === ev.id
                    ? 'ring-2 ring-[var(--route-accent)]'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 text-[10.5px] font-semibold opacity-75">
                  <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                    <span
                      className="me2-sched-dot h-1.5 w-1.5 shrink-0 rounded-full"
                      aria-hidden="true"
                    />
                    <span>{relativeEventTag(ev.date, now)}</span>
                    <span>·</span>
                    <span className="truncate">
                      {ev.date.toLocaleDateString(undefined, {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                  </span>
                  {ev.recurrence && (
                    <Repeat className="h-3 w-3 shrink-0" aria-hidden="true" />
                  )}
                </div>
                <p className="mt-2 shrink-0 line-clamp-2 text-[14px] font-semibold leading-snug">
                  {ev.title}
                </p>
                <p className="mt-2 flex shrink-0 items-center gap-1.5 truncate text-[11px] font-medium opacity-70">
                  <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {ev.allDay ? 'All day' : ev.timeRange}
                  </span>
                  {ev.location && (
                    <>
                      <span>·</span>
                      <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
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
        onDragStartBox={(id) => {
          setDraggedBoxId(id);
          document.body.classList.add('me2-schedule-reordering');
        }}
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
                  onKeyStep={(direction) =>
                    stepTreeSplitter(path, index, direction)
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
      <div className="flex shrink-0 items-center lg:hidden">
        <ScheduleSelect
          value={narrowSection}
          options={[
            { value: 'calendar', label: `Calendar (${upcomingEvents.length})` },
            { value: 'tasks', label: `Tasks (${stats.openTasks})` },
            { value: 'courses', label: `Classroom (${buckets.active.length})` },
          ]}
          onChange={(next) => setNarrowSection(next)}
          ariaLabel="Schedule section"
          align="start"
          className="h-8 rounded-full border border-line bg-surface-subtle pr-8 pl-3 text-[12px] font-semibold text-ink cursor-pointer"
        />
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
              onKeyStep={stepExpandedSplitter}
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
                  <div className="hidden shrink-0 items-center lg:flex">
                    <ScheduleSelect
                      value={compactRightTab}
                      options={[
                        {
                          value: 'tasks',
                          label: `Tasks (${stats.openTasks})`,
                        },
                        {
                          value: 'courses',
                          label: `Classroom (${buckets.active.length})`,
                        },
                      ]}
                      onChange={(next) => setCompactRightTab(next)}
                      ariaLabel="Right rail panel"
                      align="start"
                      className="me2-sched-select h-7 rounded-full pr-6 pl-2.5 text-[11.5px] font-semibold cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)]"
                    />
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
