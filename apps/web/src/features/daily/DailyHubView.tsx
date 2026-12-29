import React, { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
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
import { DueBadge } from '../../components/ui/DueBadge';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import { USE_MOCKS } from '../../api/client';
import { DAILY_ROUTINES } from '../../data/mockRoutines';
import { useWorkspace } from '../../state/WorkspaceContext';
import { useNow } from '../../hooks/useNow';
import { parseDue } from '../../lib/datetime';
import { springOrInstant, SPRING_LAYOUT } from '../../lib/motion';
import { resolveUserFirstName } from '../../lib/userName';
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
    isGoogleSyncing,
    syncGoogleWorkspace,
  } = useWorkspace();
  const prefersReducedMotion = useReducedMotion();
  const now = useNow();

  const [secondaryTab, setSecondaryTab] = useState<SecondaryTab>('deadlines');
  const [inboxLimit, setInboxLimit] = useState(PAGE_SIZE);
  const [deadlinesLimit, setDeadlinesLimit] = useState(PAGE_SIZE);
  const [deadlineDone, setDeadlineDone] = useState(false);

  const firstName = resolveUserFirstName(config.userName);
  const todayBadge = now.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const hour = now.getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const inboxNotifications = notifications.filter((n) => n.kind === 'inbox');
  const openTaskCount = tasks.filter((t) => !t.completed).length;
  const inboxCount = USE_MOCKS ? 2 : inboxNotifications.length;

  const openAssignments = assignments.filter(
    (item) =>
      !item.submitted && parseDue(item.due ?? item.dueLabel, now) !== null
  );
  const submittedAssignments = assignments.filter((item) => item.submitted);
  const deadlineSource = deadlineDone ? submittedAssignments : openAssignments;
  const visibleInbox = inboxNotifications.slice(0, inboxLimit);
  const remainingInbox = Math.max(0, inboxNotifications.length - visibleInbox.length);

  const visibleDeadlines = deadlineSource.slice(0, deadlinesLimit);
  const remainingDeadlines = Math.max(
    0,
    deadlineSource.length - visibleDeadlines.length
  );

  const routines = USE_MOCKS
    ? DAILY_ROUTINES
    : scheduleEvents
        .filter((event) => event.recurrence)
        .slice(0, 6)
        .map((ev) => ({
          id: ev.id,
          title: ev.title,
          helper: 'productivity' as const,
          estimatedTime: ev.timeRange,
          prompt: `Run scheduled routine: ${ev.title}`,
        }));

  return (
    <section className="flex h-full min-h-0 flex-1 flex-col overflow-hidden px-3 py-3 sm:px-4 lg:px-4 lg:py-4">
      <div className="flex h-full min-h-0 w-full flex-col gap-3">
 {/* Zone 1: Compact Editorial Header */}
        <header className="me2-animate-stagger flex shrink-0 flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
 {greeting}, {firstName}
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--route-accent-border)] bg-[var(--route-accent-soft)] px-2.5 py-0.5 text-[14px] font-semibold text-[var(--route-accent-ink)]">
                <Sparkles
                  className="me2-sparkle-pulse h-3 w-3 text-amber-ink"
                  aria-hidden="true"
                />
 {todayBadge}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
 {scheduleEvents.length} scheduled · {openTaskCount} open{' '}
 {openTaskCount === 1 ? 'task' : 'tasks'} · {inboxCount} inbox{' '}
 {inboxCount === 1 ? 'highlight' : 'highlights'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <WeatherWidget variant="pill" />
            <div className="flex items-center gap-1.5">
              <span className="text-[14px] font-medium tabular-nums text-ink-muted">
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
          <div className="flex min-h-0 flex-col lg:col-span-6 xl:col-span-8">
            <DailyAgendaCard />
          </div>

 {/* Right: Tasks and Secondary Panel share height 60/40 by content need */}
          <div className="flex min-h-0 flex-col gap-3.5 lg:col-span-6 xl:col-span-4">
            <TasksWidget showFullLink className="min-h-0 flex-[3]" />

            <Card
              padding="md"
              className="flex min-h-[190px] flex-[2] flex-col overflow-hidden bg-surface"
            >
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      {
                        id: 'deadlines' as const,
                        label: 'Deadlines',
                        count: openAssignments.length,
                        icon: (
                          <BookOpen className="h-3 w-3 text-[var(--route-accent)]" aria-hidden="true" />
                        ),
                      },
                      {
                        id: 'inbox' as const,
                        label: 'Inbox',
                        count: inboxCount,
                        icon: <Mail className="h-3 w-3 text-amber-ink" aria-hidden="true" />,
                      },
                      {
                        id: 'routines' as const,
                        label: 'Routines',
                        count: routines.length,
                        icon: (
                          <Play className="h-3 w-3 text-[var(--route-accent)]" aria-hidden="true" />
                        ),
                      },
                    ]
                  ).map((tab) => {
                    const active = secondaryTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSecondaryTab(tab.id)}
                        className={`me2-pressable-soft relative isolate inline-flex items-center gap-1.5 rounded-full h-7 px-2.5 text-[14px] font-semibold cursor-pointer ${
                          active
                            ? 'text-ink'
                            : 'text-ink-muted hover:bg-surface-inset hover:text-ink'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="me2-daily-secondary-pill"
                            aria-hidden="true"
                            className="absolute inset-0 -z-10 rounded-full bg-[var(--route-accent-soft)]"
                            transition={springOrInstant(prefersReducedMotion, SPRING_LAYOUT)}
                          />
                        )}
                        {tab.icon}
                        <span>{tab.label}</span>
                        <span className="tabular-nums text-[13px] text-ink-muted">
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

 {secondaryTab === 'deadlines' ? (
                  <button
                    type="button"
                    onClick={() => setActiveRoute('schedule')}
                    className="me2-pressable inline-flex items-center gap-1 text-[14px] font-semibold text-[var(--route-accent)] hover:text-[var(--route-accent-ink)] cursor-pointer"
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
                    className="me2-pressable inline-flex items-center gap-1 text-[14px] font-semibold text-[var(--route-accent)] hover:text-[var(--route-accent-ink)] cursor-pointer"
                  >
                    <span>Triage</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                ) : (
                  <span className="text-[14px] font-medium text-ink-muted">
                    1-click run
                  </span>
                )}
              </div>

              <div className="me2-scroll mt-2.5 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
 {secondaryTab === 'deadlines' && (
                  <>
                    <div className="flex items-center gap-1 pb-1">
 {[
 { done: false, label: 'Open', count: openAssignments.length },
 {
                          done: true,
                          label: 'Turned in',
                          count: submittedAssignments.length,
                        },
                      ].map((option) => {
                        const active = deadlineDone === option.done;
                        return (
                          <button
                            key={option.label}
                            type="button"
                            onClick={() => {
                              setDeadlineDone(option.done);
                              setDeadlinesLimit(PAGE_SIZE);
                            }}
                            aria-pressed={active}
                            className={`me2-pressable-soft relative isolate inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[13px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${
                              active
                                ? 'text-[var(--route-accent-ink)]'
                                : 'text-ink-muted hover:bg-surface-inset hover:text-ink'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="me2-deadline-filter-pill"
                                aria-hidden="true"
                                className="absolute inset-0 -z-10 rounded-full bg-[var(--route-accent-soft)]"
                                transition={springOrInstant(prefersReducedMotion, SPRING_LAYOUT)}
                              />
                            )}
                            <span className="relative z-10">{option.label}</span>
                            <span className="relative z-10 tabular-nums font-medium opacity-70">
                              {option.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>

 {isGoogleSyncing && visibleDeadlines.length === 0 ? (
                      <div className="space-y-2">
 {[0, 1].map((i) => (
                          <div key={i} className="me2-skeleton h-11 rounded-xl" />
                        ))}
                      </div>
                    ) : visibleDeadlines.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-line bg-surface-inset px-3 py-4 text-xs text-ink-muted">
 {deadlineDone
                          ? 'No turned-in coursework yet.'
                          : 'No upcoming deadlines synced.'}
                      </div>
                    ) : (
                      <>
 {visibleDeadlines.map((item) => (
                          <div
                            key={item.id}
                            className="me2-interactive-row flex items-center justify-between gap-2 rounded-xl bg-surface-inset px-3 py-2"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-ink">
 {item.title}
                              </div>
                              <div className="truncate text-[14px] text-ink-muted">
 {item.courseName}
 {item.points ? ` · ${item.points} pts` : ''}
                              </div>
                            </div>
                            <DueBadge
                              due={item.due}
                              fallbackLabel={item.dueLabel}
                              now={now}
                            />
                          </div>
                        ))}
 {remainingDeadlines > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDeadlinesLimit((prev) => prev + PAGE_SIZE)
                            }
                            className="me2-interactive-row flex w-full items-center justify-center rounded-xl border border-line bg-surface py-1.5 text-[14px] font-semibold text-[var(--route-accent)] hover:bg-[var(--route-accent-wash)] cursor-pointer"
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
 {isGoogleSyncing && visibleInbox.length === 0 && !USE_MOCKS ? (
                      <div className="space-y-2">
 {[0, 1].map((i) => (
                          <div key={i} className="me2-skeleton h-11 rounded-xl" />
                        ))}
                      </div>
                    ) : USE_MOCKS ? (
                      <>
                        <div className="me2-interactive-row flex items-center justify-between gap-2 rounded-xl bg-surface-inset px-3 py-2">
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-ink">
                              Prof. Miller · Final Submission
                            </div>
                            <div className="truncate text-[14px] text-ink-muted">
                              Confirmation reply draft ready
                            </div>
                          </div>
                          <Badge tone="iris">Draft</Badge>
                        </div>
                        <div className="me2-interactive-row flex items-center justify-between gap-2 rounded-xl bg-surface-inset px-3 py-2">
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-ink">
                              City Power · Electricity Bill
                            </div>
                            <div className="truncate text-[14px] text-ink-muted">
                              $64.20 · Reminder added
                            </div>
                          </div>
                          <Badge tone="amber">Due Dec 3</Badge>
                        </div>
                      </>
                    ) : visibleInbox.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-line bg-surface-inset px-3 py-4 text-xs text-ink-muted">
                        No inbox alerts yet. Click &ldquo;Triage&rdquo; to check unread mail.
                      </div>
                    ) : (
                      <>
 {visibleInbox.map((notif) => (
                          <div
                            key={notif.id}
                            className="me2-interactive-row flex items-center justify-between gap-2 rounded-xl bg-surface-inset px-3 py-2"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-ink">
 {notif.title}
                              </div>
                              <div className="truncate text-[14px] text-ink-muted">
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
                            className="me2-interactive-row flex w-full items-center justify-center rounded-xl border border-line bg-surface py-1.5 text-[14px] font-semibold text-[var(--route-accent)] hover:bg-[var(--route-accent-wash)] cursor-pointer"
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
                      <div className="rounded-xl border border-dashed border-line bg-surface-inset px-3 py-4 text-xs text-ink-muted">
                        No quick routines configured.
                      </div>
                    ) : (
                      routines.map((routine) => (
                        <button
                          key={routine.id}
                          type="button"
                          onClick={() => submitPrompt(routine.prompt, routine.helper)}
                          className="me2-interactive-row group flex w-full items-center justify-between gap-2 rounded-xl border border-transparent bg-surface-inset px-3 py-2 text-left hover:border-[var(--route-accent-border)] hover:bg-[var(--route-accent-wash-strong)] cursor-pointer"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <HelperAvatar helperId={routine.helper} size="xs" />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-ink">
 {routine.title}
                              </div>
                              <div className="mt-0.5 flex items-center gap-1 text-[14px] tabular-nums text-ink-muted">
                                <Clock className="h-2.5 w-2.5" aria-hidden="true" />
 {routine.estimatedTime}
                              </div>
                            </div>
                          </div>
                          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--route-accent-soft)] text-[var(--route-accent)] transition-colors group-hover:bg-[var(--route-accent)] group-hover:text-white">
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
