import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { formatMonthDayYear } from '../../lib/datetime';
import type { PositionedEvent } from '../daily/calendarModel';
import { EventComposer, type EventComposerInput } from './EventComposer';

const MODAL_EXIT_MS = 150;

/** Exit-animated dismissal with Escape support shared by schedule dialogs. */
function useScheduleModalDismiss(onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [closing, setClosing] = useState(false);
  const timerRef = useRef<number | null>(null);

  const requestClose = useCallback(() => {
    if (timerRef.current !== null) return;
    setClosing(true);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      onCloseRef.current();
    }, MODAL_EXIT_MS);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      requestClose();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [requestClose]);

  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    },
    []
  );

  return { closing, requestClose };
}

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
  const { closing, requestClose } = useScheduleModalDismiss(onClose);
  const isUrl =
    typeof event.location === 'string' &&
    /^https?:\/\//i.test(event.location.trim());

  return (
    <div
      className="me2-sched-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      data-state={closing ? 'closing' : 'open'}
      onClick={requestClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Event details: ${event.title}`}
    >
      <div
        className="me2-wizard-dialog me2-sched-dialog me2-sched-dialog-anim relative w-full max-w-md overflow-hidden rounded-[24px] p-6"
        data-state={closing ? 'closing' : 'open'}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          data-event-color={event.color}
          className="absolute top-0 right-0 left-0 h-1"
          aria-hidden="true"
        />

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                data-event-color={event.color}
                className="h-2 w-2 shrink-0 rounded-full"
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
            <h2 className="me2-sched-dialog-title mt-1.5 font-display text-[20px] font-bold leading-snug tracking-[-0.03em] text-ink">
              {event.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={requestClose}
            aria-label="Close event details"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--sched-item)] text-[var(--sched-muted)] transition-colors hover:bg-[var(--sched-item-hover)] hover:text-[var(--sched-heading)] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="me2-sched-detail mt-4 space-y-2.5 rounded-xl border p-3.5 text-[13px]">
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

          <button
            type="button"
            onClick={() => {
              onAskAssistant(event);
              onClose();
            }}
            className="me2-sched-primary-btn inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-semibold cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Prep with Me2
          </button>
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
  const { closing, requestClose } = useScheduleModalDismiss(onClose);
  return (
    <div
      className="me2-sched-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      data-state={closing ? 'closing' : 'open'}
      onClick={requestClose}
      role="dialog"
      aria-modal="true"
      aria-label="New schedule event"
    >
      <div
        className="me2-wizard-dialog me2-sched-dialog me2-sched-dialog-anim w-full max-w-lg rounded-[24px] p-6"
        data-state={closing ? 'closing' : 'open'}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="me2-sched-dialog-title font-display text-[22px] font-bold tracking-[-0.03em] text-ink">
              New event
            </h2>
            <p className="mt-0.5 text-[13px] font-medium text-[var(--sched-muted)]">
              {defaultDate.toLocaleDateString(undefined, {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
              })}
            </p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close new event dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--sched-item)] text-[var(--sched-muted)] transition-colors hover:bg-[var(--sched-item-hover)] hover:text-[var(--sched-heading)] cursor-pointer"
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
          onCancel={requestClose}
          onCreate={onCreate}
          className="me2-sched-composer"
        />
      </div>
    </div>
  );
};
