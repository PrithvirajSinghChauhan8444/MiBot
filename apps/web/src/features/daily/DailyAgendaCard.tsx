import React, { useState } from 'react';
import { CalendarDays, Clock, MapPin, Plus, Repeat, X } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ConfirmIconButton } from '../../components/ui/ConfirmIconButton';
import { useWorkspace } from '../../state/WorkspaceContext';
import { useNow } from '../../hooks/useNow';
import {
  endOfDay,
  expandRecurrence,
  formatTimeOfDay,
  isAllDayRange,
  isSameDay,
  parseDue,
  startOfDay,
} from '../../lib/datetime';
import { CALENDAR_COLORS } from '../../lib/calendarColors';
import type { ScheduleEvent } from '../../types/memory';
import { EventComposer } from '../schedule/EventComposer';

const PAGE_SIZE = 10;

interface AgendaEntry {
  event: ScheduleEvent;
  occurrence: Date;
  allDay: boolean;
  isStart: boolean;
}

function occurrencesForDay(event: ScheduleEvent, day: Date): Date[] {
  const parsedStart = event.startIso
    ? new Date(event.startIso)
    : parseDue(event.dayLabel)?.date;
  if (!parsedStart || Number.isNaN(parsedStart.getTime())) return [];

  if (event.recurrence) {
    return expandRecurrence({
      start: parsedStart,
      expr: event.recurrence,
      rangeStart: startOfDay(day),
      rangeEnd: endOfDay(day),
      limit: 8,
    });
  }
  if (isSameDay(parsedStart, day)) return [parsedStart];

  if (event.endIso) {
    const end = new Date(event.endIso);
    if (
      !Number.isNaN(end.getTime()) &&
      startOfDay(day) >= startOfDay(parsedStart) &&
      startOfDay(day) <= startOfDay(end)
    ) {
      return [startOfDay(day)];
    }
  }
  return [];
}

export const DailyAgendaCard: React.FC = () => {
  const {
    scheduleEvents,
    addScheduleEvent,
    deleteScheduleEvent,
    setActiveRoute,
    isGoogleSyncing,
  } = useWorkspace();
  const now = useNow();
  const [showAdd, setShowAdd] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const entries: AgendaEntry[] = scheduleEvents
    .flatMap((event) => {
      const allDay = event.allDay || isAllDayRange(event.timeRange);
      return occurrencesForDay(event, now).map((occurrence) => {
        const start = event.startIso ? new Date(event.startIso) : occurrence;
        return {
          event,
          occurrence,
          allDay,
          isStart: isSameDay(start, now),
        };
      });
    })
    .sort((a, b) => {
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      return a.occurrence.getTime() - b.occurrence.getTime();
    });

  const visibleEntries = entries.slice(0, visibleCount);
  const remainingCount = Math.max(0, entries.length - visibleEntries.length);

  return (
    <Card
      padding="md"
      className="me2-panel-switch flex h-full min-h-0 flex-col overflow-hidden bg-[#181818]"
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-[var(--route-accent-soft)] text-[var(--route-accent)]">
            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <h2 className="text-sm font-semibold text-[#F5F5F5]">
            Today&apos;s agenda
          </h2>
          <Badge tone="neutral">{entries.length}</Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setActiveRoute('schedule')}
          >
            Open schedule
          </Button>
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
 {showAdd ? 'Close' : 'Event'}
          </Button>
        </div>
      </div>

      <p className="mt-1 shrink-0 text-[14px] font-medium text-[#A2A2A2]">
 {now.toLocaleDateString(undefined, {
          weekday: 'long',
          month: 'long',
          day: 'numeric',
        })}
 {' · '}
 {entries.length} {entries.length === 1 ? 'item' : 'items'}
      </p>

 {showAdd && (
        <EventComposer
          className="me2-animate-popover mt-3 shrink-0"
          defaultDate={now}
          submitLabel="Add event"
          autoFocusTitle
          onCancel={() => setShowAdd(false)}
          onCreate={(input) => {
            addScheduleEvent({
              title: input.title,
              timeRange: input.timeRange,
              dayLabel: input.dayLabel,
              calendarName: 'Personal Schedule',
              color: input.color,
              location: input.location,
              startIso: input.startIso,
              recurrence: input.recurrence,
            });
            setShowAdd(false);
          }}
        />
      )}

      <div className="me2-scroll mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
 {isGoogleSyncing && entries.length === 0 ? (
          <div className="space-y-2">
 {[0, 1, 2, 3].map((i) => (
              <div key={i} className="me2-skeleton h-14 rounded-2xl" />
            ))}
          </div>
        ) : entries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#333333] bg-[#121212] px-4 py-8 text-center text-xs text-[#A2A2A2]">
            Nothing on today&apos;s agenda. Click{' '}
            <span className="font-semibold text-[var(--route-accent)]">+ Event</span> or open
            the schedule to plan the day.
          </div>
        ) : (
          <>
 {visibleEntries.map((entry) => {
              const { event, occurrence, allDay, isStart } = entry;
              const token = CALENDAR_COLORS[event.color ?? 'purple'];
              const canDelete = event.source !== 'google_calendar';
              return (
                <div
                  key={`${event.id}-${occurrence.getTime()}`}
                  className="group flex items-start justify-between gap-3 rounded-2xl border border-transparent bg-[#121212] px-3.5 py-2.5 hover:border-[var(--route-accent-border)] hover:bg-[#181818]"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${token.dot}`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[16px] font-semibold text-[#F5F5F5]">
 {event.title}
                        </span>
 {event.recurrence && (
                          <Badge tone="iris">
                            <Repeat
                              className="h-2.5 w-2.5"
                              aria-hidden="true"
                            />
                            Repeats
                          </Badge>
                        )}
 {!isStart && !event.recurrence && (
                          <Badge tone="neutral">Continues</Badge>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-[15px] text-[#C4C4C4]">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock
                            className="h-3 w-3 text-[#A2A2A2]"
                            aria-hidden="true"
                          />
 {allDay
                            ? 'All day'
                            : isStart
                              ? event.timeRange
                              : `Started ${formatTimeOfDay(occurrence)}`}
                        </span>
                        <span className="truncate">{event.calendarName}</span>
 {event.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin
                              className="h-3 w-3 text-[#A2A2A2]"
                              aria-hidden="true"
                            />
                            <span className="truncate">{event.location}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

 {canDelete && (
                    <ConfirmIconButton
                      label={event.title}
                      onConfirm={() => deleteScheduleEvent(event.id)}
                      revealOnHover
                    />
                  )}
                </div>
              );
            })}

 {remainingCount > 0 && (
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="me2-interactive-row mt-2 flex w-full items-center justify-center gap-1.5 rounded-2xl border border-[#333333] bg-[#181818] px-3 py-2 text-xs font-semibold text-[var(--route-accent)] hover:border-[var(--route-accent-border)] hover:bg-[var(--route-accent-wash)] cursor-pointer"
              >
                Show {Math.min(PAGE_SIZE, remainingCount)} more (
 {remainingCount} left)
              </button>
            )}
          </>
        )}
      </div>
    </Card>
  );
};
