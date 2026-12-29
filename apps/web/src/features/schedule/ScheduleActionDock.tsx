import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Plus,
  X,
} from 'lucide-react';
import { springOrInstant, SPRING_LAYOUT } from '../../lib/motion';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Checkbox';
import { ConfirmIconButton } from '../../components/ui/ConfirmIconButton';
import { DueBadge } from '../../components/ui/DueBadge';
import {
  combineDateAndTime,
  dueUrgency,
  parseDue,
  toDateInputValue,
} from '../../lib/datetime';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { CourseAssignment, TodoTask } from '../../types/memory';
import {
  buildActionQueue,
  computeWorkloadStats,
  paginateItems,
  splitAssignmentsByRecency,
} from './scheduleHelpers';

type DockTab = 'queue' | 'tasks' | 'courses';
type TaskSubFilter = 'open' | 'overdue' | 'done' | 'google';
type CourseSubFilter = 'active' | 'undated' | 'archived' | 'done';

interface ScheduleActionDockProps {
  now: Date;
  className?: string;
}

const PAGE_SIZE = 6;

export const ScheduleActionDock: React.FC<ScheduleActionDockProps> = ({
  now,
  className = '',
}) => {
  const {
    tasks,
    assignments,
    toggleTask,
    deleteTask,
    addTask,
    isGoogleSyncing,
  } = useWorkspace();

  const prefersReducedMotion = useReducedMotion();
  const [tab, setTab] = useState<DockTab>('queue');
  const [page, setPage] = useState(0);
  const [taskFilter, setTaskFilter] = useState<TaskSubFilter>('open');
  const [courseFilter, setCourseFilter] = useState<CourseSubFilter>('active');
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [dueDate, setDueDate] = useState('');

  const stats = useMemo(
    () => computeWorkloadStats(tasks, assignments, now),
    [tasks, assignments, now]
  );

  const buckets = useMemo(
    () => splitAssignmentsByRecency(assignments, now, 30),
    [assignments, now]
  );

  const queueItems = useMemo(
    () => buildActionQueue(tasks, buckets.active, now),
    [tasks, buckets.active, now]
  );

  const completedTasks = useMemo(
    () => tasks.filter((t) => t.completed),
    [tasks]
  );

  const filteredTasks = useMemo(() => {
    if (taskFilter === 'done') return completedTasks;
    const open = tasks.filter((t) => !t.completed);
    if (taskFilter === 'overdue') {
      return open.filter((t) => {
        const parsed = parseDue(t.due ?? t.dueLabel, now);
        return parsed ? dueUrgency(parsed, now) === 'overdue' : false;
      });
    }
    if (taskFilter === 'google') {
      return tasks.filter((t) => t.source === 'google_tasks');
    }
    return open;
  }, [tasks, completedTasks, taskFilter, now]);

  const filteredCourses = useMemo(() => {
    if (courseFilter === 'undated') return buckets.undated;
    if (courseFilter === 'archived') return buckets.archived;
    if (courseFilter === 'done') return buckets.submitted;
    return buckets.active;
  }, [buckets, courseFilter]);

  const activeSlice = useMemo(() => {
    if (tab === 'queue') return paginateItems(queueItems, page, PAGE_SIZE);
    if (tab === 'tasks') return paginateItems(filteredTasks, page, PAGE_SIZE);
    return paginateItems(filteredCourses, page, PAGE_SIZE);
  }, [tab, queueItems, filteredTasks, filteredCourses, page]);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const due = dueDate
      ? (combineDateAndTime(dueDate, '17:00')?.toISOString() ?? dueDate)
      : 'Today';
    addTask(taskTitle, due, 'Personal');
    setTaskTitle('');
    setDueDate('');
    setShowQuickAdd(false);
    setPage(0);
  };

  const renderTaskRow = (task: TodoTask) => (
    <div
      key={task.id}
      className="group flex items-center gap-2 rounded-xl border border-transparent bg-surface-subtle px-2.5 py-2 transition-colors hover:border-[var(--route-accent-border)] hover:bg-surface-hover"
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
            ? 'border-[var(--route-accent)] bg-[var(--route-accent)] text-white'
            : 'border-line-strong bg-surface hover:border-[var(--route-accent)]'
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
          {task.source === 'google_tasks' ? ' · Google' : ''}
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
      className="flex items-center gap-2 rounded-xl border border-line-subtle bg-surface-subtle px-2.5 py-2 transition-colors hover:border-line"
    >
      <span
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)]"
        aria-hidden="true"
      >
        <BookOpen className="h-3 w-3" />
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

  const totalCourseItems = assignments.length;
  const workloadSegments = [
    { label: 'Active', value: buckets.active.length, color: '#C28A3C' },
    { label: 'No date', value: buckets.undated.length, color: '#7A74A8' },
    { label: 'Past >30d', value: buckets.archived.length, color: '#A62626' },
    { label: 'Done', value: buckets.submitted.length, color: '#2F5E44' },
  ];

  const todayStr = toDateInputValue(now);
  const tomorrowStr = toDateInputValue(
    new Date(now.getTime() + 24 * 60 * 60 * 1000)
  );

  return (
    <section
      aria-label="Tasks and coursework queue"
      className={`me2-surface-card flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border ${className}`}
    >
      {/* Top dock header with segmented tabs + pager + quick-add */}
      <div className="shrink-0 border-b border-line-subtle px-3 pt-2.5 pb-2">
        <div className="flex items-center justify-between gap-1.5">
          <div
            role="tablist"
            aria-label="Action queue sections"
            className="inline-flex rounded-[10px] border border-line bg-surface-subtle p-0.5"
          >
            {(
              [
                { id: 'queue', label: 'All', count: queueItems.length },
                { id: 'tasks', label: 'Tasks', count: stats.openTasks },
                {
                  id: 'courses',
                  label: 'Courses',
                  count: buckets.active.length,
                },
              ] as const
            ).map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setTab(item.id);
                    setPage(0);
                  }}
                  className={`relative isolate inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-semibold transition-colors cursor-pointer ${
                    active ? 'text-white' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="me2-action-dock-tab"
                      aria-hidden="true"
                      className="absolute inset-0 -z-10 rounded-lg bg-[var(--route-accent)] shadow-[0_1px_4px_rgba(var(--route-accent-rgb),0.3)]"
                      transition={springOrInstant(prefersReducedMotion, SPRING_LAYOUT)}
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                  <span
                    className={`relative z-10 tabular-nums text-[11px] ${
                      active ? 'text-white/85' : 'text-ink-faint'
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1">
            {activeSlice.totalPages > 1 && (
              <div className="inline-flex items-center rounded-lg border border-line bg-surface-subtle p-0.5">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={activeSlice.page === 0}
                  aria-label="Previous page"
                  className="inline-flex h-5 w-5 items-center justify-center rounded text-ink-muted hover:bg-surface-hover hover:text-ink disabled:opacity-35 cursor-pointer disabled:cursor-default"
                >
                  <ChevronLeft className="h-3 w-3" />
                </button>
                <span className="px-1 text-[10px] font-semibold tabular-nums text-ink-secondary">
                  {activeSlice.page + 1}/{activeSlice.totalPages}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPage((p) =>
                      Math.min(activeSlice.totalPages - 1, p + 1)
                    )
                  }
                  disabled={activeSlice.page >= activeSlice.totalPages - 1}
                  aria-label="Next page"
                  className="inline-flex h-5 w-5 items-center justify-center rounded text-ink-muted hover:bg-surface-hover hover:text-ink disabled:opacity-35 cursor-pointer disabled:cursor-default"
                >
                  <ChevronRight className="h-3 w-3" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowQuickAdd((prev) => !prev)}
              aria-expanded={showQuickAdd}
              aria-label={showQuickAdd ? 'Close quick task' : 'Quick add task'}
              title={showQuickAdd ? 'Close' : 'Add task'}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                showQuickAdd
                  ? 'border-[var(--route-accent-border)] bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)]'
                  : 'border-line bg-surface text-ink-secondary hover:border-line-strong hover:text-ink'
              }`}
            >
              {showQuickAdd ? (
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Slim completion progress bar */}
        <div className="mt-2 flex items-center gap-2">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-surface-muted">
            <div
              className="me2-progress-fill h-full rounded-full bg-[var(--route-accent)]"
              style={{ width: `${stats.completionPercent}%` }}
            />
          </div>
          <span className="shrink-0 text-[11px] font-medium tabular-nums text-ink-muted">
            {stats.completedTasks}/{stats.totalTasks} done
          </span>
        </div>

        {/* Ultra-compact inline quick-add bar */}
        {showQuickAdd && (
          <form
            onSubmit={handleQuickAdd}
            className="me2-animate-popover mt-2 space-y-1.5 rounded-xl border border-[var(--route-accent-border)] bg-[var(--route-accent-wash)] p-2"
          >
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="New task… (Enter to save)"
                aria-label="New task title"
                autoFocus
                className="h-7 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-[12px] text-ink placeholder:text-ink-faint focus:border-[var(--route-accent)] focus:outline-none"
              />
              <Button
                type="submit"
                variant="primary"
                size="sm"
                className="me2-sched-primary-btn h-7 px-2.5 text-[11px]"
                disabled={!taskTitle.trim()}
              >
                Add
              </Button>
            </div>
            <div className="flex items-center gap-1">
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                aria-label="Task due date"
                className="h-6 rounded-md border border-line bg-surface px-1.5 text-[11px] text-ink-secondary focus:border-[var(--route-accent)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setDueDate(todayStr)}
                className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium cursor-pointer ${
                  dueDate === todayStr
                    ? 'bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)]'
                    : 'text-ink-muted hover:bg-surface-hover'
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setDueDate(tomorrowStr)}
                className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium cursor-pointer ${
                  dueDate === tomorrowStr
                    ? 'bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)]'
                    : 'text-ink-muted hover:bg-surface-hover'
                }`}
              >
                Tmrw
              </button>
            </div>
          </form>
        )}

        {/* Contextual sub-bar for Tasks or Courses */}
        {tab === 'tasks' && (
          <div className="mt-2 flex items-center gap-1">
            {(
              [
                { id: 'open', label: 'Open' },
                { id: 'overdue', label: 'Overdue' },
                { id: 'done', label: 'Done' },
                { id: 'google', label: 'Google' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setTaskFilter(f.id);
                  setPage(0);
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
        )}

        {tab === 'courses' && totalCourseItems > 0 && (
          <div className="mt-2 space-y-1.5">
            <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
              {workloadSegments
                .filter((s) => s.value > 0)
                .map((s) => (
                  <div
                    key={s.label}
                    style={{
                      width: `${(s.value / totalCourseItems) * 100}%`,
                      backgroundColor: s.color,
                    }}
                    title={`${s.label}: ${s.value}`}
                  />
                ))}
            </div>
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'active', label: `Active (${buckets.active.length})` },
                  {
                    id: 'undated',
                    label: `No date (${buckets.undated.length})`,
                  },
                  {
                    id: 'archived',
                    label: `Past (${buckets.archived.length})`,
                  },
                  { id: 'done', label: `Done (${buckets.submitted.length})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setCourseFilter(f.id);
                    setPage(0);
                  }}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                    courseFilter === f.id
                      ? 'bg-surface-muted text-ink'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Zero-scroll paged list body (pb-12 clears the bottom-right Ask Me2 pill) */}
      <div className="min-h-0 flex-1 space-y-1.5 overflow-hidden px-2.5 pt-2 pb-12">
        {isGoogleSyncing && tasks.length === 0 && assignments.length === 0 ? (
          <div className="space-y-1.5">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="me2-skeleton h-11 rounded-xl" />
            ))}
          </div>
        ) : tab === 'queue' ? (
          queueItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line bg-surface-subtle px-3 py-5 text-center text-[12px] text-ink-muted">
              All clear. Use <span className="font-semibold text-ink">+</span>{' '}
              to add a task.
            </div>
          ) : (
            (activeSlice.items as typeof queueItems).map((entry) =>
              entry.kind === 'task'
                ? renderTaskRow(entry.task)
                : renderAssignmentRow(entry.assignment)
            )
          )
        ) : tab === 'tasks' ? (
          filteredTasks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line bg-surface-subtle px-3 py-5 text-center text-[12px] text-ink-muted">
              {taskFilter === 'overdue'
                ? 'Nothing overdue.'
                : taskFilter === 'done'
                  ? 'No completed tasks yet.'
                  : taskFilter === 'google'
                    ? 'No Google Tasks synced.'
                    : 'No open tasks.'}
            </div>
          ) : (
            (activeSlice.items as TodoTask[]).map(renderTaskRow)
          )
        ) : filteredCourses.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-surface-subtle px-3 py-5 text-center text-[12px] text-ink-muted">
            {courseFilter === 'active'
              ? 'No active deadlines.'
              : courseFilter === 'undated'
                ? 'No undated work.'
                : courseFilter === 'archived'
                  ? 'No past-due archive.'
                  : 'No turned-in work yet.'}
          </div>
        ) : (
          (activeSlice.items as CourseAssignment[]).map(renderAssignmentRow)
        )}
      </div>
    </section>
  );
};
