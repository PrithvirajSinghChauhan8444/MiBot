import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Clock,
  Mail,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import { USE_MOCKS } from '../../api/client';
import { DAILY_ROUTINES } from '../../data/mockRoutines';
import { useWorkspace } from '../../state/WorkspaceContext';
import { DailyAgendaCard } from './DailyAgendaCard';
import { TasksWidget } from './TasksWidget';
import { WeatherWidget } from './WeatherWidget';

const PAGE_SIZE = 10;
type SecondaryTab = 'inbox' | 'deadlines' | 'routines';

export const DailyHubView: React.FC = () => {
  const {
    submitPrompt,
    pendingApprovalCount,
    setActiveRoute,
    config,
    tasks,
    assignments,
    notifications,
    scheduleEvents,
    lastGoogleSyncLabel,
    syncGoogleWorkspace,
  } = useWorkspace();

  const [secondaryTab, setSecondaryTab] = useState<SecondaryTab>('deadlines');
  const [inboxLimit, setInboxLimit] = useState(PAGE_SIZE);
  const [deadlinesLimit, setDeadlinesLimit] = useState(PAGE_SIZE);

  const isSyncing = lastGoogleSyncLabel === 'Syncing…';
  const firstName = config.userName.trim().split(' ')[0] || 'there';
  const todayBadge = USE_MOCKS
    ? 'Sat, Dec 6'
    : new Date().toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });

  const inboxNotifications = notifications.filter((n) => n.kind === 'inbox');
  const openTaskCount = tasks.filter((t) => !t.completed).length;
  const inboxCount = USE_MOCKS ? 2 : inboxNotifications.length;

  const visibleInbox = inboxNotifications.slice(0, inboxLimit);
  const remainingInbox = Math.max(0, inboxNotifications.length - visibleInbox.length);

  const visibleDeadlines = assignments.slice(0, deadlinesLimit);
  const remainingDeadlines = Math.max(0, assignments.length - visibleDeadlines.length);

  const routines = USE_MOCKS
    ? DAILY_ROUTINES
    : scheduleEvents.slice(0, 6).map((ev) => ({
        id: ev.id,
        title: ev.title,
        helper: 'productivity' as const,
        estimatedTime: ev.timeRange,
        prompt: `Run scheduled routine: ${ev.title}`,
      }));

  return (
    <section className="flex h-full min-h-0 flex-1 flex-col overflow-hidden px-4 py-4 sm:px-6 lg:px-7 lg:py-5">
      <div className="mx-auto flex h-full min-h-0 w-full max-w-[1200px] flex-col gap-3.5">
        {/* Zone 1: Compact Editorial Header */}
        <header className="me2-animate-stagger flex shrink-0 flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold tracking-tight text-[#14171F] sm:text-2xl">
                Good afternoon, {firstName}
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#DDD9FB] bg-[#EEECFC] px-2.5 py-0.5 text-[11px] font-semibold text-[#4B3BC8]">
                <Sparkles
                  className="me2-sparkle-pulse h-3 w-3 text-[#F5B82E]"
                  aria-hidden="true"
                />
                {todayBadge}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#767C8E] tabular-nums">
              {scheduleEvents.length} scheduled · {openTaskCount} open{' '}
              {openTaskCount === 1 ? 'task' : 'tasks'} · {inboxCount} inbox{' '}
              {inboxCount === 1 ? 'highlight' : 'highlights'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <WeatherWidget variant="pill" />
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
            {pendingApprovalCount > 0 && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setActiveRoute('approvals')}
              >
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="tabular-nums">
                  {pendingApprovalCount} waiting for OK
                </span>
              </Button>
            )}
          </div>
        </header>

        {/* Zone 2: Viewport-Locked Bento Grid (Zero Page Scroll) */}
        <div
          className="me2-animate-stagger grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12"
          style={{ animationDelay: '45ms' }}
        >
          {/* Left: Agenda / Full Calendar */}
          <div className="flex min-h-0 flex-col lg:col-span-7">
            <DailyAgendaCard />
          </div>

          {/* Right: Tasks (flex-1) + Tabbed Secondary Panel (fixed compact height) */}
          <div className="flex min-h-0 flex-col gap-3.5 lg:col-span-5">
            <TasksWidget showFullLink className="min-h-0 flex-1" />

            <Card
              padding="md"
              className="flex h-[220px] shrink-0 flex-col overflow-hidden bg-white"
            >
              <div className="flex shrink-0 items-center justify-between gap-2">
                <div className="inline-flex rounded-full border border-[#E6E6F0] bg-[#F7F7FB] p-0.5">
                  <button
                    type="button"
                    onClick={() => setSecondaryTab('deadlines')}
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                      secondaryTab === 'deadlines'
                        ? 'bg-white text-[#14171F] shadow-[0_1px_2px_rgba(20,23,31,0.06)]'
                        : 'text-[#767C8E] hover:text-[#14171F]'
                    }`}
                  >
                    <BookOpen className="h-3 w-3 text-[#5B4AE6]" aria-hidden="true" />
                    <span>Deadlines</span>
                    <span className="tabular-nums text-[10px] text-[#767C8E]">
                      {assignments.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSecondaryTab('inbox')}
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                      secondaryTab === 'inbox'
                        ? 'bg-white text-[#14171F] shadow-[0_1px_2px_rgba(20,23,31,0.06)]'
                        : 'text-[#767C8E] hover:text-[#14171F]'
                    }`}
                  >
                    <Mail className="h-3 w-3 text-[#B45309]" aria-hidden="true" />
                    <span>Inbox</span>
                    <span className="tabular-nums text-[10px] text-[#767C8E]">
                      {inboxCount}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSecondaryTab('routines')}
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                      secondaryTab === 'routines'
                        ? 'bg-white text-[#14171F] shadow-[0_1px_2px_rgba(20,23,31,0.06)]'
                        : 'text-[#767C8E] hover:text-[#14171F]'
                    }`}
                  >
                    <Play className="h-3 w-3 text-[#5B4AE6]" aria-hidden="true" />
                    <span>Routines</span>
                    <span className="tabular-nums text-[10px] text-[#767C8E]">
                      {routines.length}
                    </span>
                  </button>
                </div>

                {secondaryTab === 'deadlines' ? (
                  <button
                    type="button"
                    onClick={() => setActiveRoute('schedule')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5B4AE6] hover:text-[#4B3BC8] cursor-pointer"
                  >
                    <span>All</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                ) : secondaryTab === 'inbox' ? (
                  <button
                    type="button"
                    onClick={() =>
                      submitPrompt(
                        'Summarize my urgent emails today and show any pending reply drafts.',
                        'productivity'
                      )
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5B4AE6] hover:text-[#4B3BC8] cursor-pointer"
                  >
                    <span>Triage</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                ) : (
                  <span className="text-[10.5px] font-medium text-[#767C8E]">
                    1-click run
                  </span>
                )}
              </div>

              <div className="me2-scroll mt-2.5 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
                {secondaryTab === 'deadlines' && (
                  <>
                    {isSyncing && visibleDeadlines.length === 0 ? (
                      <div className="space-y-2">
                        {[0, 1].map((i) => (
                          <div key={i} className="me2-skeleton h-11 rounded-xl" />
                        ))}
                      </div>
                    ) : visibleDeadlines.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#E6E6F0] bg-[#F7F7FB] px-3 py-4 text-xs text-[#767C8E]">
                        No upcoming deadlines synced.
                      </div>
                    ) : (
                      <>
                        {visibleDeadlines.map((item) => (
                          <div
                            key={item.id}
                            className="me2-interactive-row flex items-center justify-between gap-2 rounded-xl bg-[#F7F7FB] px-3 py-2"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-[#14171F]">
                                {item.title}
                              </div>
                              <div className="truncate text-[10.5px] text-[#767C8E]">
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
                        {remainingDeadlines > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDeadlinesLimit((prev) => prev + PAGE_SIZE)
                            }
                            className="me2-interactive-row flex w-full items-center justify-center rounded-xl border border-[#E6E6F0] bg-white py-1.5 text-[11px] font-semibold text-[#5B4AE6] hover:bg-[#F8F7FE] cursor-pointer"
                          >
                            Load {Math.min(PAGE_SIZE, remainingDeadlines)} more (
                            {remainingDeadlines} left)
                          </button>
                        )}
                      </>
                    )}
                  </>
                )}

                {secondaryTab === 'inbox' && (
                  <>
                    {isSyncing && visibleInbox.length === 0 && !USE_MOCKS ? (
                      <div className="space-y-2">
                        {[0, 1].map((i) => (
                          <div key={i} className="me2-skeleton h-11 rounded-xl" />
                        ))}
                      </div>
                    ) : USE_MOCKS ? (
                      <>
                        <div className="me2-interactive-row flex items-center justify-between gap-2 rounded-xl bg-[#FAF8F4] px-3 py-2">
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-[#14171F]">
                              Prof. Miller · Final Submission
                            </div>
                            <div className="truncate text-[10.5px] text-[#767C8E]">
                              Confirmation reply draft ready
                            </div>
                          </div>
                          <Badge tone="iris">Draft</Badge>
                        </div>
                        <div className="me2-interactive-row flex items-center justify-between gap-2 rounded-xl bg-[#FAF8F4] px-3 py-2">
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-[#14171F]">
                              City Power · Electricity Bill
                            </div>
                            <div className="truncate text-[10.5px] text-[#767C8E]">
                              $64.20 · Reminder added
                            </div>
                          </div>
                          <Badge tone="amber">Due Dec 3</Badge>
                        </div>
                      </>
                    ) : visibleInbox.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#E6E6F0] bg-[#F7F7FB] px-3 py-4 text-xs text-[#767C8E]">
                        No inbox alerts yet. Click &ldquo;Triage&rdquo; to check unread mail.
                      </div>
                    ) : (
                      <>
                        {visibleInbox.map((notif) => (
                          <div
                            key={notif.id}
                            className="me2-interactive-row flex items-center justify-between gap-2 rounded-xl bg-[#FAF8F4] px-3 py-2"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-[#14171F]">
                                {notif.title}
                              </div>
                              <div className="truncate text-[10.5px] text-[#767C8E]">
                                {notif.description}
                              </div>
                            </div>
                            <Badge tone={notif.unread ? 'amber' : 'neutral'}>
                              {notif.timeAgo}
                            </Badge>
                          </div>
                        ))}
                        {remainingInbox > 0 && (
                          <button
                            type="button"
                            onClick={() => setInboxLimit((prev) => prev + PAGE_SIZE)}
                            className="me2-interactive-row flex w-full items-center justify-center rounded-xl border border-[#E6E6F0] bg-white py-1.5 text-[11px] font-semibold text-[#5B4AE6] hover:bg-[#F8F7FE] cursor-pointer"
                          >
                            Load {Math.min(PAGE_SIZE, remainingInbox)} older (
                            {remainingInbox} left)
                          </button>
                        )}
                      </>
                    )}
                  </>
                )}

                {secondaryTab === 'routines' && (
                  <>
                    {routines.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#E6E6F0] bg-[#F7F7FB] px-3 py-4 text-xs text-[#767C8E]">
                        No quick routines configured.
                      </div>
                    ) : (
                      routines.map((routine) => (
                        <button
                          key={routine.id}
                          type="button"
                          onClick={() => submitPrompt(routine.prompt, routine.helper)}
                          className="me2-interactive-row group flex w-full items-center justify-between gap-2 rounded-xl border border-transparent bg-[#F7F7FB] px-3 py-2 text-left hover:border-[#DDD9FB] hover:bg-[#F3F2FC] cursor-pointer"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <HelperAvatar helperId={routine.helper} size="xs" />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-[#14171F]">
                                {routine.title}
                              </div>
                              <div className="mt-0.5 flex items-center gap-1 text-[10.5px] tabular-nums text-[#767C8E]">
                                <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                                {routine.estimatedTime}
                              </div>
                            </div>
                          </div>
                          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EEECFC] text-[#5B4AE6] transition-colors group-hover:bg-[#5B4AE6] group-hover:text-white">
                            <Play className="h-2.5 w-2.5" aria-hidden="true" />
                          </span>
                        </button>
                      ))
                    )}
                  </>
                )}
              </div>
            </Card>
          </div>
        </div>
      </div>
    </section>
  );
};
