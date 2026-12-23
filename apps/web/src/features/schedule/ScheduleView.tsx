import React from 'react';
import { BookOpen, RefreshCw, Sparkles } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { DueBadge } from '../../components/ui/DueBadge';
import { useWorkspace } from '../../state/WorkspaceContext';
import { useNow } from '../../hooks/useNow';
import { dueUrgency, parseDue } from '../../lib/datetime';
import { DailyCalendarPanel } from '../daily/DailyCalendarPanel';
import { TasksWidget } from '../daily/TasksWidget';

export const ScheduleView: React.FC = () => {
  const {
    assignments,
    workspaceSyncAccounts,
    submitPrompt,
    lastGoogleSyncLabel,
    isGoogleSyncing,
    syncGoogleWorkspace,
  } = useWorkspace();
  const now = useNow();

  const openAssignments = assignments.filter((item) => !item.submitted);
  const overdueCount = openAssignments.filter((item) => {
    const parsed = parseDue(item.due ?? item.dueLabel, now);
    return parsed ? dueUrgency(parsed, now) === 'overdue' : false;
  }).length;

  const courseworkPanel = (
    <Card padding="md" className="flex flex-col overflow-hidden bg-[#181818]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#F5F5F5]">
          <BookOpen className="h-3.5 w-3.5 text-[var(--route-accent)]" aria-hidden="true" />
          Coursework
        </h2>
        <span className="text-[14px] font-medium tabular-nums text-[#A2A2A2]">
 {openAssignments.length} open
 {overdueCount > 0 ? ` · ${overdueCount} overdue` : ''}
        </span>
      </div>

      <ul className="mt-2 space-y-1.5">
 {isGoogleSyncing && openAssignments.length === 0 ? (
          [0, 1, 2].map((item) => (
            <li
              key={item}
              className="me2-skeleton h-12 rounded-xl"
              aria-hidden="true"
            />
          ))
        ) : openAssignments.length === 0 ? (
          <li className="rounded-xl border border-dashed border-[#333333] px-3 py-4 text-center text-[14px] text-[#A2A2A2]">
            No open coursework.
          </li>
        ) : (
          openAssignments.slice(0, 6).map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-[#303030] bg-[#1C1C1C] px-3 py-2"
            >
              <div className="min-w-0">
                <div className="truncate text-[15px] font-semibold text-[#F5F5F5]">
 {item.title}
                </div>
                <div className="truncate text-[14px] text-[#A2A2A2]">
 {item.courseName}
 {item.points ? ` · ${item.points} pts` : ''}
                </div>
              </div>
              <DueBadge
                due={item.due}
                fallbackLabel={item.dueLabel}
                now={now}
              />
            </li>
          ))
        )}
 {openAssignments.length > 6 && (
          <li className="pt-1 text-center text-[14px] font-medium text-[#A2A2A2]">
            +{openAssignments.length - 6} more in Deadlines
          </li>
        )}
      </ul>
    </Card>
  );

  return (
    <section className="flex h-full min-h-0 flex-1 flex-col overflow-hidden px-3 py-3 sm:px-4 lg:px-4 lg:py-4">
      <div className="mx-auto flex h-full min-h-0 w-full flex-col gap-3">
 {/* Header */}
        <header className="me2-animate-stagger flex shrink-0 flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#F5F5F5] sm:text-2xl">
              Schedule
            </h1>
            <p className="mt-0.5 text-xs text-[#A2A2A2]">
              Month at a glance, week in detail.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
 {workspaceSyncAccounts.map((acct) => (
              <div
                key={acct.email}
                className="hidden items-center gap-1.5 rounded-full border border-[#333333] bg-[#181818] px-2.5 py-1 text-[14px] text-[#C4C4C4] sm:inline-flex"
              >
                <span className="max-w-[140px] truncate font-medium text-[#F5F5F5]">
 {acct.email}
                </span>
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    acct.calendar_ok && acct.tasks_ok
                      ? 'bg-[#5FD3A4]'
                      : 'bg-[#403315]'
                  }`}
                  title="Sync status"
                />
              </div>
            ))}

            <div className="flex items-center gap-1.5">
              <span className="text-[14px] font-medium tabular-nums text-[#A2A2A2]">
 {lastGoogleSyncLabel}
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={syncGoogleWorkspace}
                disabled={isGoogleSyncing}
                aria-label="Sync Google Workspace"
                title="Sync Google Workspace"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-[var(--route-accent)] ${
                    isGoogleSyncing ? 'animate-spin' : ''
                  }`}
                  aria-hidden="true"
                />
              </Button>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() =>
                submitPrompt(
 'Plan my week around my calendar events, open tasks, and upcoming Classroom deadlines.',
 'productivity'
                )
              }
            >
              <Sparkles
                className="h-3.5 w-3.5 text-[#DAC79D]"
                aria-hidden="true"
              />
              Plan my week
            </Button>
          </div>
        </header>

 {/* Calendar workspace: week grid beside the month grid */}
        <div
          className="me2-animate-stagger flex min-h-0 flex-1 flex-col"
          style={{ animationDelay: '45ms' }}
        >
          <DailyCalendarPanel
            layout="split"
            sideExtra={
              <>
                <TasksWidget className="min-h-[280px] shrink-0" />
 {courseworkPanel}
              </>
            }
          />
        </div>
      </div>
    </section>
  );
};
