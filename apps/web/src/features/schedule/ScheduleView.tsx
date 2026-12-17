import React, { useState } from 'react';
import { BookOpen, CheckSquare, Mail, RefreshCw, Sparkles } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { useWorkspace } from '../../state/WorkspaceContext';
import { DailyCalendarPanel } from '../daily/DailyCalendarPanel';
import { TasksWidget } from '../daily/TasksWidget';

const PAGE_SIZE = 10;
type ScheduleSideTab = 'deadlines' | 'tasks' | 'mail';

export const ScheduleView: React.FC = () => {
  const {
    assignments,
    syncedEmails,
    tasks,
    workspaceSyncAccounts,
    submitPrompt,
    lastGoogleSyncLabel,
    syncGoogleWorkspace,
  } = useWorkspace();

  const [sideTab, setSideTab] = useState<ScheduleSideTab>('deadlines');
  const [assignmentsLimit, setAssignmentsLimit] = useState(PAGE_SIZE);
  const [emailsLimit, setEmailsLimit] = useState(PAGE_SIZE);

  const isSyncing = lastGoogleSyncLabel === 'Syncing…';
  const dueSoonCount = assignments.filter((a) => a.status === 'due_soon').length;
  const upcomingCount = assignments.filter((a) => a.status === 'upcoming').length;
  const doneCount = assignments.filter((a) => a.status === 'submitted').length;
  const openTaskCount = tasks.filter((t) => !t.completed).length;

  const visibleAssignments = assignments.slice(0, assignmentsLimit);
  const remainingAssignments = Math.max(
    0,
    assignments.length - visibleAssignments.length
  );

  const visibleEmails = syncedEmails.slice(0, emailsLimit);
  const remainingEmails = Math.max(
    0,
    syncedEmails.length - visibleEmails.length
  );

  return (
    <section className="flex h-full min-h-0 flex-1 flex-col overflow-hidden px-4 py-4 sm:px-6 lg:px-7 lg:py-5">
      <div className="mx-auto flex h-full min-h-0 w-full max-w-[1200px] flex-col gap-3.5">
        {/* Header */}
        <header className="me2-animate-stagger flex shrink-0 flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#14171F] sm:text-2xl">
              Schedule &amp; Courses
            </h1>
            <p className="mt-0.5 text-xs text-[#767C8E]">
              Events, coursework deadlines, tasks, and synced mail in one viewport.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {workspaceSyncAccounts.map((acct) => (
              <div
                key={acct.email}
                className="hidden items-center gap-1.5 rounded-full border border-[#E6E6F0] bg-white px-2.5 py-1 text-[11px] text-[#4E5466] sm:inline-flex"
              >
                <span className="max-w-[140px] truncate font-medium text-[#14171F]">
                  {acct.email}
                </span>
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    acct.calendar_ok && acct.tasks_ok
                      ? 'bg-[#116B45]'
                      : 'bg-[#F5B82E]'
                  }`}
                  title="Sync status"
                />
              </div>
            ))}

            <Button
              variant="secondary"
              size="sm"
              onClick={syncGoogleWorkspace}
              disabled={isSyncing}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-[#5B4AE6] ${
                  isSyncing ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              />
              <span className="tabular-nums">{lastGoogleSyncLabel}</span>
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
            >
              <Sparkles
                className="h-3.5 w-3.5 text-[#F5B82E]"
                aria-hidden="true"
              />
              Plan my week
            </Button>
          </div>
        </header>

        {/* Split-Pane Workspace (Zero Page Scroll) */}
        <div
          className="me2-animate-stagger grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12"
          style={{ animationDelay: '45ms' }}
        >
          {/* Left: Interactive 24h Calendar */}
          <div className="flex min-h-0 flex-col lg:col-span-8">
            <DailyCalendarPanel />
          </div>

          {/* Right: Tabbed Courses / Tasks / Synced Mail */}
          <div className="flex min-h-0 flex-col gap-2.5 lg:col-span-4">
            <div className="flex shrink-0 items-center justify-between">
              <div className="inline-flex rounded-full border border-[#E6E6F0] bg-white p-0.5 shadow-[0_1px_3px_rgba(20,23,31,0.03)]">
                <button
                  type="button"
                  onClick={() => setSideTab('deadlines')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                    sideTab === 'deadlines'
                      ? 'bg-[#5B4AE6] text-white shadow-[0_1px_4px_rgba(91,74,230,0.28)]'
                      : 'text-[#4E5466] hover:text-[#14171F]'
                  }`}
                >
                  <BookOpen className="h-3 w-3" aria-hidden="true" />
                  <span>Deadlines</span>
                  <span className="tabular-nums opacity-80">
                    {assignments.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSideTab('tasks')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                    sideTab === 'tasks'
                      ? 'bg-[#5B4AE6] text-white shadow-[0_1px_4px_rgba(91,74,230,0.28)]'
                      : 'text-[#4E5466] hover:text-[#14171F]'
                  }`}
                >
                  <CheckSquare className="h-3 w-3" aria-hidden="true" />
                  <span>Tasks</span>
                  <span className="tabular-nums opacity-80">{openTaskCount}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSideTab('mail')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                    sideTab === 'mail'
                      ? 'bg-[#5B4AE6] text-white shadow-[0_1px_4px_rgba(91,74,230,0.28)]'
                      : 'text-[#4E5466] hover:text-[#14171F]'
                  }`}
                >
                  <Mail className="h-3 w-3" aria-hidden="true" />
                  <span>Mail</span>
                  <span className="tabular-nums opacity-80">
                    {syncedEmails.length}
                  </span>
                </button>
              </div>
            </div>

            {sideTab === 'tasks' ? (
              <TasksWidget className="min-h-0 flex-1" />
            ) : sideTab === 'deadlines' ? (
              <Card
                padding="md"
                className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white"
              >
                <div className="flex shrink-0 items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[#14171F]">
                    Coursework &amp; Deadlines
                  </h2>
                  <div className="flex items-center gap-1 text-[10.5px] font-medium tabular-nums">
                    {dueSoonCount > 0 && (
                      <Badge tone="amber">{dueSoonCount} soon</Badge>
                    )}
                    <Badge tone="iris">{upcomingCount} open</Badge>
                    {doneCount > 0 && (
                      <Badge tone="emerald">{doneCount} done</Badge>
                    )}
                  </div>
                </div>

                <div className="me2-scroll mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
                  {isSyncing && visibleAssignments.length === 0 ? (
                    <div className="space-y-2">
                      {[0, 1, 2].map((i) => (
                        <div key={i} className="me2-skeleton h-12 rounded-2xl" />
                      ))}
                    </div>
                  ) : visibleAssignments.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#E6E6F0] bg-[#F7F7FB] px-3 py-5 text-center text-xs text-[#767C8E]">
                      No coursework deadlines synced.
                    </div>
                  ) : (
                    <>
                      {visibleAssignments.map((item) => (
                        <div
                          key={item.id}
                          className="me2-interactive-row flex items-center justify-between gap-2 rounded-2xl bg-[#F7F7FB] px-3 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-[#14171F]">
                              {item.title}
                            </div>
                            <div className="truncate text-[11px] text-[#767C8E]">
                              {item.courseName} · {item.dueLabel}
                            </div>
                          </div>
                          <Badge
                            tone={
                              item.status === 'due_soon'
                                ? 'amber'
                                : item.status === 'submitted'
                                ? 'emerald'
                                : 'neutral'
                            }
                          >
                            {item.status === 'due_soon'
                              ? 'Due Soon'
                              : item.status === 'submitted'
                              ? 'Done'
                              : 'Upcoming'}
                          </Badge>
                        </div>
                      ))}
                      {remainingAssignments > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setAssignmentsLimit((prev) => prev + PAGE_SIZE)
                          }
                          className="me2-interactive-row flex w-full items-center justify-center rounded-xl border border-[#E6E6F0] bg-white py-1.5 text-[11px] font-semibold text-[#5B4AE6] hover:bg-[#F8F7FE] cursor-pointer"
                        >
                          Load {Math.min(PAGE_SIZE, remainingAssignments)} more (
                          {remainingAssignments} left)
                        </button>
                      )}
                    </>
                  )}
                </div>
              </Card>
            ) : (
              <Card
                padding="md"
                className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white"
              >
                <div className="flex shrink-0 items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[#14171F]">
                    Synced Inbox Highlights
                  </h2>
                  <Badge tone="neutral">{syncedEmails.length} messages</Badge>
                </div>

                <div className="me2-scroll mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
                  {isSyncing && visibleEmails.length === 0 ? (
                    <div className="space-y-2">
                      {[0, 1, 2].map((i) => (
                        <div key={i} className="me2-skeleton h-12 rounded-2xl" />
                      ))}
                    </div>
                  ) : visibleEmails.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#E6E6F0] bg-[#F7F7FB] px-3 py-5 text-center text-xs text-[#767C8E]">
                      No synced emails available right now.
                    </div>
                  ) : (
                    <>
                      {visibleEmails.map((mail) => (
                        <div
                          key={mail.id}
                          className="me2-interactive-row flex items-center justify-between gap-2 rounded-2xl bg-[#FAF8F4] px-3 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-[#14171F]">
                              {mail.subject || '(No subject)'}
                            </div>
                            <div className="truncate text-[11px] text-[#767C8E]">
                              {mail.from}
                            </div>
                          </div>
                          <Badge tone={mail.unread ? 'amber' : 'neutral'}>
                            {mail.unread ? 'Unread' : 'Read'}
                          </Badge>
                        </div>
                      ))}
                      {remainingEmails > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setEmailsLimit((prev) => prev + PAGE_SIZE)
                          }
                          className="me2-interactive-row flex w-full items-center justify-center rounded-xl border border-[#E6E6F0] bg-white py-1.5 text-[11px] font-semibold text-[#5B4AE6] hover:bg-[#F8F7FE] cursor-pointer"
                        >
                          Load {Math.min(PAGE_SIZE, remainingEmails)} older (
                          {remainingEmails} left)
                        </button>
                      )}
                    </>
                  )}
                </div>
              </Card>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
