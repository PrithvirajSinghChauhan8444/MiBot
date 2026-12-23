import React, { useState } from 'react';
import { CalendarDays, Clock, MapPin, Plus, X } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ConfirmIconButton } from '../../components/ui/ConfirmIconButton';
import { useWorkspace } from '../../state/WorkspaceContext';
import { useNow } from '../../hooks/useNow';
import { CALENDAR_COLORS } from '../../lib/calendarColors';
import {
  formatMonthDayYear,
  formatTimeOfDay,
  isAllDayRange,
} from '../../lib/datetime';
import { EventComposer } from '../schedule/EventComposer';

interface CalendarWidgetProps {
  maxItems?: number;
  showFullLink?: boolean;
}

export const CalendarWidget: React.FC<CalendarWidgetProps> = ({
  maxItems,
  showFullLink = false,
}) => {
  const {
    scheduleEvents,
    addScheduleEvent,
    deleteScheduleEvent,
    setActiveRoute,
  } = useWorkspace();
  const now = useNow();
  const [showAdd, setShowAdd] = useState(false);

  const visibleEvents = maxItems
    ? scheduleEvents.slice(0, maxItems)
    : scheduleEvents;

  return (
    <Card className="flex flex-col bg-[#181818]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-[var(--route-accent)]" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-[#F5F5F5]">Calendar</h2>
          <Badge tone="neutral">{scheduleEvents.length}</Badge>
        </div>

        <div className="flex items-center gap-1.5">
 {showFullLink && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setActiveRoute('schedule')}
            >
              Full view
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
 {showAdd ? 'Close' : 'Event'}
          </Button>
        </div>
      </div>

 {showAdd && (
        <EventComposer
          className="mt-3"
          defaultDate={now}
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

      <div className="me2-scroll mt-3.5 max-h-[420px] space-y-2 overflow-y-auto pr-0.5">
 {visibleEvents.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#333333] bg-[#121212] px-3 py-5 text-center text-xs text-[#A2A2A2]">
            Nothing scheduled yet. Add an event to see it here.
          </div>
        ) : (
          visibleEvents.map((event) => {
            const token = CALENDAR_COLORS[event.color ?? 'blue'];
            const start = event.startIso ? new Date(event.startIso) : null;
            const validStart =
              start && !Number.isNaN(start.getTime()) ? start : null;
            const allDay = event.allDay || isAllDayRange(event.timeRange);
            const canDelete = event.source !== 'google_calendar';
            return (
              <div
                key={event.id}
                className="group flex items-start justify-between gap-2.5 rounded-xl border border-[#333333] bg-[#161616] p-3 transition-colors hover:border-[#414141] hover:bg-[#181818]"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <span
                    className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${token.dot}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold text-[#F5F5F5]">
 {event.title}
                      </span>
                      <Badge tone="iris">
 {validStart
                          ? formatMonthDayYear(validStart, now)
                          : event.dayLabel}
                      </Badge>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[15px] text-[#C4C4C4]">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock
                          className="h-3 w-3 text-[#A2A2A2]"
                          aria-hidden="true"
                        />
 {allDay
                          ? 'All day'
                          : validStart && !event.timeRange.includes('–')
                            ? formatTimeOfDay(validStart)
                            : event.timeRange}
                      </span>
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
          })
        )}
      </div>
    </Card>
  );
};
