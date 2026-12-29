import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  CheckSquare,
  ChevronDown,
  Plus,
  X,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Checkbox } from '../../components/ui/Checkbox';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ConfirmIconButton } from '../../components/ui/ConfirmIconButton';
import { DueBadge } from '../../components/ui/DueBadge';
import { useWorkspace } from '../../state/WorkspaceContext';
import { useNow } from '../../hooks/useNow';
import { springOrInstant, SPRING_LAYOUT, SPRING_SMOOTH } from '../../lib/motion';
import {
  combineDateAndTime,
  dueUrgency,
  formatDueAbsolute,
  parseDue,
  toDateInputValue,
  type DueUrgency,
} from '../../lib/datetime';
import type { TodoTask } from '../../types/memory';

const PAGE_SIZE = 10;
const FILTER_STORAGE_KEY = 'me2.taskFilter';

const GROUPS: { key: DueUrgency; label: string }[] = [
 { key: 'overdue', label: 'Overdue' },
 { key: 'today', label: 'Today' },
 { key: 'tomorrow', label: 'Tomorrow' },
 { key: 'soon', label: 'This week' },
 { key: 'later', label: 'Later' },
 { key: 'none', label: 'No due date' },
];

type TaskFilter = 'all' | 'open' | 'overdue' | 'completed' | 'google';

const FILTERS: { id: TaskFilter; label: string }[] = [
 { id: 'all', label: 'All' },
 { id: 'open', label: 'Open' },
 { id: 'overdue', label: 'Overdue' },
 { id: 'completed', label: 'Done' },
 { id: 'google', label: 'Google' },
];

interface TasksWidgetProps {
  maxItems?: number;
  showFullLink?: boolean;
  className?: string;
}

function urgencyOf(task: TodoTask, now: Date): DueUrgency {
  const parsed = parseDue(task.due ?? task.dueLabel, now);
  return parsed ? dueUrgency(parsed, now) : 'none';
}

function loadStoredFilter(): TaskFilter {
  if (typeof window === 'undefined') return 'all';
  const stored = window.localStorage.getItem(FILTER_STORAGE_KEY);
  return FILTERS.some((filter) => filter.id === stored)
    ? (stored as TaskFilter)
    : 'all';
}

export const TasksWidget: React.FC<TasksWidgetProps> = ({
  maxItems,
  showFullLink = false,
  className = 'h-full min-h-0',
}) => {
  const {
    tasks,
    toggleTask,
    deleteTask,
    addTask,
    setActiveRoute,
    isGoogleSyncing,
  } = useWorkspace();
  const prefersReducedMotion = useReducedMotion();
  const now = useNow();
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [completedOpen, setCompletedOpen] = useState(false);
  const [filter, setFilter] = useState<TaskFilter>(loadStoredFilter);

  useEffect(() => {
    window.localStorage.setItem(FILTER_STORAGE_KEY, filter);
  }, [filter]);

  const openTasks = tasks.filter((task) => !task.completed);
  const completedTasks = tasks.filter((task) => task.completed);
  const completionPercent =
    tasks.length > 0
      ? Math.round((completedTasks.length / tasks.length) * 100)
      : 0;

  const counts: Record<TaskFilter, number> = {
    all: tasks.length,
    open: openTasks.length,
    overdue: openTasks.filter((task) => urgencyOf(task, now) === 'overdue')
      .length,
    completed: completedTasks.length,
    google: tasks.filter((task) => task.source === 'google_tasks').length,
  };

  const filteredOpen =
    filter === 'all' || filter === 'open'
      ? openTasks
      : filter === 'overdue'
        ? openTasks.filter((task) => urgencyOf(task, now) === 'overdue')
        : filter === 'google'
          ? openTasks.filter((task) => task.source === 'google_tasks')
          : [];
  const filteredCompleted =
    filter === 'completed'
      ? completedTasks
      : filter === 'google'
        ? completedTasks.filter((task) => task.source === 'google_tasks')
        : filter === 'all'
          ? completedTasks
          : [];

  const limit = maxItems ?? visibleCount;
  const visibleOpen = filteredOpen.slice(0, limit);
  const remainingCount = Math.max(0, filteredOpen.length - visibleOpen.length);
  const showCompletedSection = filteredCompleted.length > 0;
  const completedExpanded = completedOpen;

  const grouped = GROUPS.map((group) => ({
    ...group,
    tasks: visibleOpen.filter((task) => urgencyOf(task, now) === group.key),
  })).filter((group) => group.tasks.length > 0);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const due =
      dueDate && dueTime
        ? (combineDateAndTime(dueDate, dueTime)?.toISOString() ?? dueDate)
        : dueDate || 'No due date';
    addTask(title, due, 'Personal');
    setTitle('');
    setDueDate('');
    setDueTime('');
    setShowAdd(false);
  };

  const renderTaskRow = (task: TodoTask) => {
    const parsed = parseDue(task.due ?? task.dueLabel, now);
    const dueDetail = parsed
      ? formatDueAbsolute(parsed)
      : task.dueLabel || 'No due date';
    return (
      <div
        key={task.id}
        className="group flex items-start gap-2.5 rounded-2xl border border-transparent bg-surface-inset px-3 py-2.5 text-left transition-colors hover:border-[var(--route-accent-border)] hover:bg-[var(--route-accent-wash-strong)]"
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
          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${
            task.completed
              ? 'border-[var(--route-accent)] bg-[var(--route-accent)] text-white'
              : 'border-line-strong bg-surface hover:border-[var(--route-accent)]'
          } ${task.readOnly ? 'cursor-not-allowed opacity-60' : ''}`}
        />

        <div className="min-w-0 flex-1">
          <div
            className={`truncate text-xs font-medium transition-colors ${
              task.completed ? 'text-ink-muted line-through' : 'text-ink'
            }`}
          >
 {task.title}
          </div>
          <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[14px] text-ink-muted">
            <span className="truncate">{task.listName}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{dueDetail}</span>
 {task.source === 'google_tasks' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="shrink-0">Google Tasks</span>
              </>
            )}
          </div>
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
  };

  return (
    <Card
      padding="md"
      className={`flex flex-col overflow-hidden bg-surface ${className}`}
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-[var(--route-accent-soft)] text-[var(--route-accent)]">
            <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <h2 className="text-sm font-semibold text-ink">Tasks</h2>
          <Badge tone={openTasks.length > 0 ? 'iris' : 'emerald'}>
 {openTasks.length} open
          </Badge>
        </div>

        <div className="flex items-center gap-1.5">
 {showFullLink && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setActiveRoute('schedule')}
            >
              All
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowAdd((prev) => !prev)}
            aria-expanded={showAdd}
          >
 {showAdd ? (
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
 {showAdd ? 'Close' : 'Task'}
          </Button>
        </div>
      </div>

      <div className="mt-2.5 flex shrink-0 flex-wrap items-center gap-1">
 {FILTERS.map((item) => {
          const active = filter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setFilter(item.id);
                if (item.id === 'completed') setCompletedOpen(true);
              }}
              aria-pressed={active}
              className={`me2-pressable-soft relative isolate inline-flex items-center gap-1 rounded-full px-2 py-1 text-[13px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${
                active
                  ? 'text-[var(--route-accent-ink)]'
                  : 'text-ink-muted hover:bg-surface-inset hover:text-ink'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="me2-task-filter-pill"
                  aria-hidden="true"
                  className="absolute inset-0 -z-10 rounded-full bg-[var(--route-accent-soft)]"
                  transition={springOrInstant(prefersReducedMotion, SPRING_LAYOUT)}
                />
              )}
              <span className="relative z-10">{item.label}</span>
              <span className="relative z-10 tabular-nums font-medium opacity-70">
                {counts[item.id]}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 shrink-0">
        <div className="flex items-center justify-between text-[14px] text-ink-muted">
          <span className="tabular-nums">
 {completedTasks.length} of {tasks.length} completed
          </span>
          <span className="font-semibold tabular-nums text-[var(--route-accent)]">
 {completionPercent}%
          </span>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--route-accent-soft)]">
          <div
            className="me2-progress-fill h-full rounded-full bg-[var(--route-accent)]"
            style={{ width: `${completionPercent}%` }}
          />
        </div>
      </div>

 {showAdd && (
        <form
          onSubmit={handleCreate}
          className="me2-animate-popover mt-3 shrink-0 space-y-2 rounded-2xl border border-[var(--route-accent-border)] bg-[var(--route-accent-wash)] p-3"
        >
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="New task (e.g., Renew library books)"
            aria-label="Task title"
            className="h-8 w-full rounded-xl border border-[var(--route-accent-border)] bg-surface px-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-[var(--route-accent)] focus:outline-none"
          />
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              aria-label="Task due date"
              className="h-8 flex-1 rounded-xl border border-[var(--route-accent-border)] bg-surface px-2.5 text-xs text-ink focus:border-[var(--route-accent)] focus:outline-none"
            />
            <input
              type="time"
              value={dueTime}
              onChange={(e) => setDueTime(e.target.value)}
              aria-label="Task due time"
              className="h-8 w-24 rounded-xl border border-[var(--route-accent-border)] bg-surface px-2.5 text-xs tabular-nums text-ink focus:border-[var(--route-accent)] focus:outline-none"
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setDueDate(toDateInputValue(new Date()))}
            >
              Today
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                setDueDate(
                  toDateInputValue(new Date(Date.now() + 24 * 60 * 60 * 1000))
                )
              }
            >
              Tomorrow
            </Button>
          </div>
          <div className="flex justify-end">
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={!title.trim()}
            >
              Save
            </Button>
          </div>
        </form>
      )}

      <div className="me2-scroll mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
 {isGoogleSyncing && tasks.length === 0 ? (
          <div className="space-y-2">
 {[0, 1, 2, 3].map((i) => (
              <div key={i} className="me2-skeleton h-12 rounded-2xl" />
            ))}
          </div>
        ) : !showCompletedSection && grouped.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface-inset px-3 py-6 text-center text-xs text-ink-muted">
 {filter === 'overdue'
              ? 'Nothing overdue. Nice.'
              : filter === 'completed'
                ? 'No completed tasks yet.'
                : filter === 'google'
                  ? 'No Google Tasks synced.'
                  : 'All clear! Add a task above when something comes up.'}
          </div>
        ) : (
          <>
 {grouped.map((group) => (
              <section key={group.key} aria-label={group.label}>
                <h3 className="mb-1 px-1 text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
 {group.label}
                  <span className="ml-1 tabular-nums font-medium">
 {group.tasks.length}
                  </span>
                </h3>
                <div className="space-y-1.5">
 {group.tasks.map(renderTaskRow)}
                </div>
              </section>
            ))}

 {!maxItems && remainingCount > 0 && (
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="me2-interactive-row mt-2 flex w-full items-center justify-center gap-1.5 rounded-2xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-[var(--route-accent)] hover:border-[var(--route-accent-border)] hover:bg-[var(--route-accent-wash)] cursor-pointer"
              >
                Show {Math.min(PAGE_SIZE, remainingCount)} more (
 {remainingCount} left)
              </button>
            )}

 {showCompletedSection && (
              <section aria-label="Completed tasks">
                <button
                  type="button"
                  onClick={() => setCompletedOpen((prev) => !prev)}
                  aria-expanded={completedExpanded}
                  className="me2-pressable-soft flex w-full items-center gap-1 rounded-lg px-1 py-1 text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-muted hover:bg-surface-inset cursor-pointer"
                >
                  <motion.span
                    aria-hidden="true"
                    className="inline-flex"
                    animate={{ rotate: completedExpanded ? 0 : -90 }}
                    transition={springOrInstant(prefersReducedMotion, SPRING_SMOOTH)}
                  >
                    <ChevronDown className="h-3 w-3" />
                  </motion.span>
                  Completed
                  <span className="tabular-nums font-medium">
 {filteredCompleted.length}
                  </span>
                </button>
 {completedExpanded && (
                  <div className="mt-1 space-y-1.5">
 {filteredCompleted.map(renderTaskRow)}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </Card>
  );
};
