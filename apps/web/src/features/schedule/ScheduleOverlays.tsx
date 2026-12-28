import React from 'react';
import {
  Calendar,
  Clock,
  ExternalLink,
  MapPin,
  Repeat,
  Sparkles,
  X,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ConfirmIconButton } from '../../components/ui/ConfirmIconButton';
import { CALENDAR_COLORS } from '../../lib/calendarColors';
import { formatMonthDayYear } from '../../lib/datetime';
import type { PositionedEvent } from '../daily/calendarModel';
import { EventComposer, type EventComposerInput } from './EventComposer';

interface EventInspectorModalProps {
  event: PositionedEvent;
  now: Date;
  onClose: () => void;
  onDelete: (eventId: string) => void;
  onAskAssistant: (event: PositionedEvent) => void;
  onOpenDay: (date: Date) => void;
}

export const EventInspectorModal: React.FC<EventInspectorModalProps> = ({
  event,
  now,
  onClose,
  onDelete,
  onAskAssistant,
  onOpenDay,
}) => {
  const token = CALENDAR_COLORS[event.color];
  const isUrl =
    typeof event.location === 'string' &&
    /^https?:\/\//i.test(event.location.trim());

  return (
    <div
      className="me2-animate-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Event details: ${event.title}`}
    >
      <div
        className="me2-wizard-dialog me2-animate-popover relative w-full max-w-md overflow-hidden rounded-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`absolute top-0 right-0 left-0 h-1 ${token.dot}`}
          aria-hidden="true"
        />

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${token.dot}`}
                aria-hidden="true"
              />
              <span className="text-[12px] font-semibold text-ink-muted">
                {event.calendarName}
              </span>
              {event.recurrence && (
                <Badge tone="iris">
                  <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                  {event.recurrence}
                </Badge>
              )}
              {event.source === 'google_calendar' && (
                <Badge tone="neutral">Google</Badge>
              )}
            </div>
            <h2 className="mt-1.5 font-display text-[18px] font-bold leading-snug tracking-tight text-ink">
              {event.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close event details"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-2.5 rounded-xl border border-line-subtle bg-surface-subtle p-3.5 text-[13px]">
          <div className="flex items-center gap-2.5 text-ink">
            <Calendar
              className="h-4 w-4 shrink-0 text-ink-muted"
              aria-hidden="true"
            />
            <span>
              {event.date.toLocaleDateString(undefined, { weekday: 'long' })},{' '}
              {formatMonthDayYear(event.date, now)}
            </span>
          </div>

          <div className="flex items-center gap-2.5 text-ink tabular-nums">
            <Clock
              className="h-4 w-4 shrink-0 text-ink-muted"
              aria-hidden="true"
            />
            <span>{event.allDay ? 'All day' : event.timeRange}</span>
          </div>

          {event.location && (
            <div className="flex items-center gap-2.5 text-ink-secondary">
              <MapPin
                className="h-4 w-4 shrink-0 text-ink-muted"
                aria-hidden="true"
              />
              {isUrl ? (
                <a
                  href={event.location.trim()}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-w-0 items-center gap-1 text-[var(--route-accent-ink)] hover:underline"
                >
                  <span className="truncate">{event.location}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" />
                </a>
              ) : (
                <span className="truncate">{event.location}</span>
              )}
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onOpenDay(event.date);
                onClose();
              }}
            >
              View day
            </Button>
            {event.source !== 'google_calendar' && (
              <ConfirmIconButton
                label={event.title}
                onConfirm={() => {
                  onDelete(event.eventId);
                  onClose();
                }}
              />
            )}
          </div>

          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              onAskAssistant(event);
              onClose();
            }}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Prep with Me2
          </Button>
        </div>
      </div>
    </div>
  );
};

interface EventComposerModalProps {
  defaultDate: Date;
  defaultStartHour?: number;
  composerKey: string;
  onClose: () => void;
  onCreate: (input: EventComposerInput) => void;
}

export const EventComposerModal: React.FC<EventComposerModalProps> = ({
  defaultDate,
  defaultStartHour,
  composerKey,
  onClose,
  onCreate,
}) => {
  return (
    <div
      className="me2-animate-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="New schedule event"
    >
      <div
        className="me2-wizard-dialog me2-animate-popover w-full max-w-md rounded-2xl p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="font-display text-[15px] font-bold tracking-tight text-ink">
              New event
            </h2>
            <p className="font-mono text-[11px] text-ink-muted">
              {defaultDate.toLocaleDateString(undefined, {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
              })}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close new event dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <EventComposer
          key={composerKey}
          defaultDate={defaultDate}
          defaultStartHour={defaultStartHour}
          autoFocusTitle
          submitLabel="Save event"
          onCancel={onClose}
          onCreate={onCreate}
        />
      </div>
    </div>
  );
};
