import React, { useState } from 'react';
import { Check, CheckSquare, Plus, X } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { useWorkspace } from '../../state/WorkspaceContext';

const PAGE_SIZE = 10;

interface TasksWidgetProps {
  maxItems?: number;
  showFullLink?: boolean;
  className?: string;
}

export const TasksWidget: React.FC<TasksWidgetProps> = ({
  maxItems,
  showFullLink = false,
  className = 'h-full min-h-0',
}) => {
  const {
    tasks,
    toggleTask,
    addTask,
    setActiveRoute,
    lastGoogleSyncLabel,
  } = useWorkspace();
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [dueLabel, setDueLabel] = useState('Today');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const isSyncing = lastGoogleSyncLabel === 'Syncing…';
  const openTaskCount = tasks.filter((t) => !t.completed).length;
  const completedTaskCount = tasks.length - openTaskCount;
  const completionPercent =
    tasks.length > 0
      ? Math.round((completedTaskCount / tasks.length) * 100)
      : 0;
  const limit = maxItems ?? visibleCount;
  const visibleTasks = tasks.slice(0, limit);
  const remainingCount = Math.max(0, tasks.length - visibleTasks.length);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    addTask(title, dueLabel, 'Personal');
    setTitle('');
    setShowAdd(false);
  };

  return (
    <Card
      padding="md"
      className={`flex flex-col overflow-hidden bg-white ${className}`}
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-[#EEECFC] text-[#5B4AE6]">
            <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <h2 className="text-sm font-semibold text-[#14171F]">Tasks</h2>
          <Badge tone={openTaskCount > 0 ? 'iris' : 'emerald'}>
            {openTaskCount} open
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

      {/* Slim inline progress bar */}
      <div className="mt-3 shrink-0">
        <div className="flex items-center justify-between text-[11px] text-[#767C8E]">
          <span className="tabular-nums">
            {completedTaskCount} of {tasks.length} completed
          </span>
          <span className="font-semibold tabular-nums text-[#5B4AE6]">
            {completionPercent}%
          </span>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#EEECFC]">
          <div
            className="me2-progress-fill h-full rounded-full bg-[#5B4AE6]"
            style={{ width: `${completionPercent}%` }}
          />
        </div>
      </div>

      {showAdd && (
        <form
          onSubmit={handleCreate}
          className="me2-animate-popover mt-3 shrink-0 space-y-2 rounded-2xl border border-[#DDD9FB] bg-[#F8F7FE] p-3"
        >
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="New task (e.g., Renew library books)"
            className="h-8 w-full rounded-xl border border-[#DDD9FB] bg-white px-2.5 text-xs text-[#14171F] placeholder-[#767C8E] focus:border-[#5B4AE6] focus:outline-none"
          />
          <div className="flex items-center justify-between gap-2">
            <input
              type="text"
              value={dueLabel}
              onChange={(e) => setDueLabel(e.target.value)}
              placeholder="Due (e.g., Tomorrow)"
              aria-label="Task due date"
              className="h-8 flex-1 rounded-xl border border-[#DDD9FB] bg-white px-2.5 text-xs text-[#14171F] focus:border-[#5B4AE6] focus:outline-none"
            />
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

      <div className="me2-scroll mt-3 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
        {isSyncing && visibleTasks.length === 0 ? (
          <div className="space-y-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="me2-skeleton h-12 rounded-2xl" />
            ))}
          </div>
        ) : visibleTasks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E6E6F0] bg-[#F7F7FB] px-3 py-6 text-center text-xs text-[#767C8E]">
            All clear! Add a task above when something comes up.
          </div>
        ) : (
          <>
            {visibleTasks.map((task) => (
              <button
                key={task.id}
                type="button"
                onClick={() => toggleTask(task.id)}
                className="me2-interactive-row group flex w-full items-start gap-2.5 rounded-2xl border border-transparent bg-[#F7F7FB] px-3 py-2.5 text-left hover:border-[#DDD9FB] hover:bg-[#F3F2FC] cursor-pointer"
              >
                <span
                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border transition-all duration-150 ${
                    task.completed
                      ? 'border-[#5B4AE6] bg-[#5B4AE6] text-white'
                      : 'border-[#C7C5DC] bg-white group-hover:border-[#5B4AE6]'
                  }`}
                >
                  {task.completed && (
                    <Check
                      className="me2-check-pop h-2.5 w-2.5"
                      strokeWidth={2.5}
                    />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div
                    className={`truncate text-xs font-medium transition-colors ${
                      task.completed
                        ? 'line-through text-[#767C8E]'
                        : 'text-[#14171F]'
                    }`}
                  >
                    {task.title}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#767C8E]">
                    <span>{task.listName}</span>
                    <span>·</span>
                    <span>{task.dueLabel}</span>
                  </div>
                </div>
              </button>
            ))}

            {!maxItems && remainingCount > 0 && (
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="me2-interactive-row mt-2 flex w-full items-center justify-center gap-1.5 rounded-2xl border border-[#E6E6F0] bg-white px-3 py-2 text-xs font-semibold text-[#5B4AE6] hover:border-[#DDD9FB] hover:bg-[#F8F7FE] cursor-pointer"
              >
                Load {Math.min(PAGE_SIZE, remainingCount)} older{' '}
                {remainingCount === 1 ? 'task' : 'tasks'} ({remainingCount} left)
              </button>
            )}
          </>
        )}
      </div>
    </Card>
  );
};
