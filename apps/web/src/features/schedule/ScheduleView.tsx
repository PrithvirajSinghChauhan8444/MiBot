import React from 'react';
import { BookOpen, Mail, RefreshCw, Sparkles } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { useWorkspace } from '../../state/WorkspaceContext';
import { CalendarWidget } from '../daily/CalendarWidget';
import { TasksWidget } from '../daily/TasksWidget';
import { CourseWorkloadCard } from './CourseWorkloadCard';

export const ScheduleView: React.FC = () => {
  const {
    assignments,
    syncedEmails,
    workspaceSyncAccounts,
    submitPrompt,
    lastGoogleSyncLabel,
    syncGoogleWorkspace,
  } = useWorkspace();

  return (
    <section className="me2-scroll flex-1 overflow-y-auto bg-[#F8F9FB] px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#12151C] sm:text-2xl">
              Schedule, Tasks & Courses
            </h1>
            <p className="mt-1 text-sm text-[#545B68]">
              Manage Google Calendar events, personal Tasks checklists, and Classroom deadlines in one calm view.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={syncGoogleWorkspace}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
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
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Plan my week
            </Button>
          </div>
        </header>

        <CourseWorkloadCard assignments={assignments} />

        {workspaceSyncAccounts.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {workspaceSyncAccounts.map((acct) => (
              <div
                key={acct.email}
                className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#E5E8EE] bg-white px-2.5 py-1.5 text-[11px] text-[#545B68]"
              >
                <span className="font-medium text-[#12151C]">{acct.email}</span>
                <Badge tone={acct.calendar_ok ? 'emerald' : 'amber'}>
                  Cal
                </Badge>
                <Badge tone={acct.tasks_ok ? 'emerald' : 'amber'}>Tasks</Badge>
                <Badge tone={acct.mail_ok ? 'emerald' : 'amber'}>Mail</Badge>
              </div>
            ))}
          </div>
        )}

        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
          <CalendarWidget />
          <TasksWidget />
        </div>

        {/* Google Classroom Assignments */}
        <Card className="mt-5 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[#4B42B2]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#12151C]">
                Google Classroom Coursework
              </h2>
            </div>
            <Badge tone="neutral">University Gmail synced</Badge>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
            {assignments.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-[#E5E8EE] bg-[#F8F9FB] p-3.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] font-medium text-[#545B68]">
                      {item.courseName}
                    </span>
                    <Badge
                      tone={
                        item.status === 'due_soon'
                          ? 'amber'
                          : item.status === 'submitted'
                          ? 'emerald'
                          : 'neutral'
                      }
                    >
                      {item.dueLabel}
                    </Badge>
                  </div>
                  <h3 className="mt-2 text-xs font-semibold leading-snug text-[#12151C]">
                    {item.title}
                  </h3>
                </div>

                {item.status !== 'submitted' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="mt-3 w-full"
                    onClick={() =>
                      submitPrompt(
                        `Help me break down "${item.title}" for ${item.courseName} due ${item.dueLabel} and schedule prep time.`,
                        'productivity'
                      )
                    }
                  >
                    Prepare checklist
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Card>

        {syncedEmails.length > 0 && (
          <Card className="mt-5 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-[#4B42B2]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[#12151C]">
                  Synced Inbox Highlights
                </h2>
              </div>
              <Badge tone="neutral">{syncedEmails.length} messages</Badge>
            </div>
            <div className="mt-3 divide-y divide-[#EEF1F5]">
              {syncedEmails.slice(0, 6).map((mail) => (
                <div
                  key={mail.id}
                  className="flex flex-wrap items-start justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {mail.unread && (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-[#4B42B2]" />
                      )}
                      <span className="truncate text-xs font-semibold text-[#12151C]">
                        {mail.subject || '(No subject)'}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-[#545B68]">
                      {mail.from} · {mail.account}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      submitPrompt(
                        `Summarize and help me respond to email "${mail.subject}" from ${mail.from} on ${mail.account}.`,
                        'productivity'
                      )
                    }
                  >
                    Draft reply
                  </Button>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </section>
  );
};
