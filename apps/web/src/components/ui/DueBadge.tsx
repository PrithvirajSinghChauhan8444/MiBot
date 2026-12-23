import React from 'react';
import { Badge } from './Badge';
import {
  dueUrgency,
  formatDueShort,
  parseDue,
  type DueUrgency,
} from '../../lib/datetime';

const URGENCY_TONE: Record<
  DueUrgency,
 'neutral' | 'emerald' | 'amber' | 'rose' | 'iris'
> = {
  overdue: 'rose',
  today: 'amber',
  tomorrow: 'amber',
  soon: 'iris',
  later: 'neutral',
  none: 'neutral',
};

interface DueBadgeProps {
  /** Parseable due value (ISO or a human label). */
  due?: string;
  /** Display-only fallback when `due` cannot be parsed. */
  fallbackLabel?: string;
  submitted?: boolean;
  now: Date;
}

/** One consistent due/overdue chip for tasks, deadlines and events. */
export const DueBadge: React.FC<DueBadgeProps> = ({
  due,
  fallbackLabel,
  submitted,
  now,
}) => {
  if (submitted) return <Badge tone="emerald">Turned in</Badge>;

  const parsed = parseDue(due, now);
  if (!parsed) {
    const fallback =
      fallbackLabel && !/^no due date$/i.test(fallbackLabel)
        ? fallbackLabel
        : undefined;
    return fallback ? <Badge tone="neutral">{fallback}</Badge> : null;
  }
  const urgency = dueUrgency(parsed, now);
  return (
    <Badge tone={URGENCY_TONE[urgency]}>{formatDueShort(parsed, now)}</Badge>
  );
};
