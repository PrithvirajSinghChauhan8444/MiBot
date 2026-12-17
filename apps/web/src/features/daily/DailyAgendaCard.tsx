import React, { useState } from 'react';
import {
  CalendarDays,
  Clock,
  MapPin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { CalendarColorName } from '../../types/memory';
import { DailyCalendarPanel } from './DailyCalendarPanel';

const PAGE_SIZE = 10;

type ScheduleMode = 'agenda' | 'calendar';

const COLOR_DOT_CLASSES: Record<CalendarColorName, string> = {
  blue: 'bg-[#3B82F6]',
  green: 'bg-[#10B981]',
  purple: 'bg-[#5B4AE6]',
  orange: 'bg-[#F59E0B]',
  red: 'bg-[#EF4444]',
};

export const DailyAgendaCard: React.FC = () => {
  const {
    scheduleEvents,
    addScheduleEvent,
    deleteScheduleEvent,
    setActiveRoute,
    lastGoogleSyncLabel,
  } = useWorkspace();

  const [mode, setMode] = useState<ScheduleMode>('agenda');
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [dayLabel, setDayLabel] = useState('Today');
  const [timeRange, setTimeRange] = useState('03:00 PM – 03:30 PM');
  const [color, setColor] = useState<CalendarColorName>('purple');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const isSyncing = lastGoogleSyncLabel === 'Syncing…';
  const visibleEvents = scheduleEvents.slice(0, visibleCount);
  const remainingCount = Math.max(0, scheduleEvents.length - visibleEvents.length);

  if (mode === 'calendar') {
    return (
      <div key="calendar" className="me2-panel-switch flex h-full min-h-0 flex-col gap-2.5">
        <div className="flex shrink-0 items-center justify-between px-1">
          <div className="inline-flex rounded-full border border-[#E6E6F0] bg-white p-0.5 shadow-[0_1px_3px_rgba(20,23,31,0.03)]">
            <button
              type="button"
              onClick={() => setMode('agenda')}
              className="rounded-full px-3 py-1 text-xs font-medium text-[#4E5466] transition-all duration-150 hover:text-[#14171F] active:scale-95 cursor-pointer"
            >
              Agenda
            </button>
            <button
              type="button"
              onClick={() => setMode('calendar')}
              className="rounded-full bg-[#5B4AE6] px-3 py-1 text-xs font-semibold text-white shadow-[0_1px_4px_rgba(91,74,230,0.28)] transition-all duration-150 active:scale-95 cursor-pointer"
            >
              Full Calendar
            </button>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setActiveRoute('schedule')}
          >
            Open Schedule page
          </Button>
        </div>
        <div className="min-h-0 flex-1">
          <DailyCalendarPanel />
        </div>
      </div>
    );
  }

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    addScheduleEvent({
      title: title.trim(),
      dayLabel,
      timeRange,
      calendarName: 'Personal Schedule',
      color,
    });
    setTitle('');
    setShowAdd(false);
  };

  return (
    <Card
      key="agenda"
      padding="md"
      className="me2-panel-switch flex h-full min-h-0 flex-col overflow-hidden bg-white"
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-[#EEECFC] text-[#5B4AE6]">
            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <h2 className="text-sm font-semibold text-[#14171F]">
            Today&apos;s Agenda
          </h2>
          <Badge tone="neutral">{scheduleEvents.length}</Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-[#E6E6F0] bg-[#F7F7FB] p-0.5">
            <button
              type="button"
              onClick={() => setMode('agenda')}
              className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-[#14171F] shadow-[0_1px_2px_rgba(20,23,31,0.06)] cursor-pointer"
            >
              Agenda
            </button>
            <button
              type="button"
              onClick={() => setMode('calendar')}
              className="rounded-full px-2.5 py-1 text-[11px] font-medium text-[#767C8E] transition-colors hover:text-[#14171F] cursor-pointer"
            >
              Calendar
            </button>
          </div>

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
            {showAdd ? 'Close' : 'Event'}
          </Button>
        </div>
      </div>

      {showAdd && (
        <form
          onSubmit={handleCreate}
          className="me2-animate-popover mt-3 shrink-0 space-y-2.5 rounded-2xl border border-[#DDD9FB] bg-[#F8F7FE] p-3"
        >
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Event title (e.g., Design sync with team)"
            className="h-8 w-full rounded-xl border border-[#DDD9FB] bg-white px-2.5 text-xs text-[#14171F] placeholder-[#767C8E] focus:border-[#5B4AE6] focus:outline-none"
          />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input
              type="text"
              value={dayLabel}
              onChange={(e) => setDayLabel(e.target.value)}
              placeholder="Day (e.g., Today)"
              aria-label="Event day"
              className="h-8 rounded-xl border border-[#DDD9FB] bg-white px-2.5 text-xs text-[#14171F] focus:border-[#5B4AE6] focus:outline-none"
            />
            <input
              type="text"
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value)}
              placeholder="Time window"
              aria-label="Event time"
              className="h-8 rounded-xl border border-[#DDD9FB] bg-white px-2.5 text-xs text-[#14171F] focus:border-[#5B4AE6] focus:outline-none"
            />
            <select
              value={color}
              onChange={(e) => setColor(e.target.value as CalendarColorName)}
              aria-label="Event color"
              className="h-8 rounded-xl border border-[#DDD9FB] bg-white px-2 text-xs text-[#14171F] focus:border-[#5B4AE6] focus:outline-none"
            >
              <option value="purple">Iris</option>
              <option value="blue">Blue</option>
              <option value="green">Emerald</option>
              <option value="orange">Amber</option>
              <option value="red">Rose</option>
            </select>
          </div>
          <div className="flex justify-end">
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={!title.trim()}
            >
              Add Event
            </Button>
          </div>
        </form>
      )}

      <div className="me2-scroll mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
        {isSyncing && visibleEvents.length === 0 ? (
          <div className="space-y-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="me2-skeleton h-14 rounded-2xl" />
            ))}
          </div>
        ) : visibleEvents.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E6E6F0] bg-[#F7F7FB] px-4 py-8 text-center text-xs text-[#767C8E]">
            No events scheduled. Click <span className="font-semibold text-[#5B4AE6]">+ Event</span> or switch to Calendar to plan your day.
          </div>
        ) : (
          <>
            {visibleEvents.map((ev) => (
              <div
                key={ev.id}
                className="me2-interactive-row group flex items-start justify-between gap-3 rounded-2xl border border-transparent bg-[#F7F7FB] px-3.5 py-2.5 hover:border-[#DDD9FB] hover:bg-white"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                      COLOR_DOT_CLASSES[ev.color ?? 'purple']
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-semibold text-[#14171F]">
                        {ev.title}
                      </span>
                      <Badge tone="iris">{ev.dayLabel}</Badge>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[11.5px] text-[#4E5466]">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="h-3 w-3 text-[#767C8E]" aria-hidden="true" />
                        {ev.timeRange}
                      </span>
                      {ev.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-[#767C8E]" aria-hidden="true" />
                          {ev.location}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => deleteScheduleEvent(ev.id)}
                  title="Remove event"
                  aria-label={`Remove ${ev.title}`}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#767C8E] opacity-0 transition-all hover:bg-[#FDECEB] hover:text-[#A62626] group-hover:opacity-100 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}

            {remainingCount > 0 && (
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="me2-interactive-row mt-2 flex w-full items-center justify-center gap-1.5 rounded-2xl border border-[#E6E6F0] bg-white px-3 py-2 text-xs font-semibold text-[#5B4AE6] hover:border-[#DDD9FB] hover:bg-[#F8F7FE] cursor-pointer"
              >
                Load {Math.min(PAGE_SIZE, remainingCount)} older{' '}
                {remainingCount === 1 ? 'event' : 'events'} ({remainingCount} left)
              </button>
            )}
          </>
        )}
      </div>
    </Card>
  );
};
