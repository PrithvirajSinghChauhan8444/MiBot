import React from 'react';
import { BookOpen } from 'lucide-react';
import { DonutChart } from '../../components/charts/Charts';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { useNow } from '../../hooks/useNow';
import { dueUrgency, parseDue } from '../../lib/datetime';
import type { CourseAssignment } from '../../types/memory';

interface CourseWorkloadCardProps {
  assignments: CourseAssignment[];
}

export const CourseWorkloadCard: React.FC<CourseWorkloadCardProps> = ({
  assignments,
}) => {
  const now = useNow();
  const open = assignments.filter(
    (item) => !item.submitted && parseDue(item.due ?? item.dueLabel, now) !== null
  );

  const urgencyOf = (item: CourseAssignment) => {
    const parsed = parseDue(item.due ?? item.dueLabel, now);
    return parsed ? dueUrgency(parsed, now) : 'none';
  };

  const overdue = open.filter((item) => urgencyOf(item) === 'overdue').length;
  const dueSoon = open.filter((item) => {
    const urgency = urgencyOf(item);
    return urgency === 'today' || urgency === 'tomorrow';
  }).length;
  const upcoming = open.length - overdue - dueSoon;
  const submitted = assignments.filter((item) => item.submitted).length;

  const segments = [
 { label: 'Overdue', value: overdue, color: '#A62626' },
 { label: 'Due soon', value: dueSoon, color: '#C28A3C' },
 { label: 'Upcoming', value: upcoming, color: '#7A74A8' },
 { label: 'Turned in', value: submitted, color: '#2F5E44' },
  ].filter((segment) => segment.value > 0);

  return (
    <Card className="mt-5 bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--route-accent-soft)] text-ink">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-ink">
              Course workload
            </h2>
            <p className="mt-0.5 text-[14px] text-ink-muted">
 {open.length} open · {overdue} overdue · {dueSoon} due soon
            </p>
          </div>
        </div>
        <Badge
          tone={overdue > 0 ? 'rose' : dueSoon > 0 ? 'amber' : 'emerald'}
        >
 {overdue > 0
            ? `${overdue} overdue`
            : dueSoon > 0
              ? `${dueSoon} needs prep`
              : 'All clear'}
        </Badge>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-[auto_1fr] sm:items-center">
        <DonutChart
          segments={segments}
          centerValue={String(open.length)}
          centerLabel="open"
          size="md"
          showLegend={false}
          ariaLabel={`Course workload: ${overdue} overdue, ${dueSoon} due soon, ${upcoming} upcoming, ${submitted} turned in.`}
        />

        <div className="space-y-2">
 {[
 { label: 'Overdue', value: overdue, color: '#A62626' },
 { label: 'Due soon', value: dueSoon, color: '#C28A3C' },
 { label: 'Upcoming', value: upcoming, color: '#7A74A8' },
 { label: 'Turned in', value: submitted, color: '#2F5E44' },
          ].map((segment) => (
            <div
              key={segment.label}
              className="flex items-center justify-between gap-3 rounded-xl bg-emerald-soft px-3 py-2"
            >
              <span className="inline-flex items-center gap-2 text-[14px] font-medium text-ink-secondary">
                <span
                  className="h-2 w-2 rounded-[3px]"
                  style={{ backgroundColor: segment.color }}
                  aria-hidden="true"
                />
 {segment.label}
              </span>
              <span className="tabular-nums text-[14px] font-semibold text-ink">
 {segment.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
};
