import React from 'react';
import { Clock, Play } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import type { DailyRoutine } from '../../types/memory';

interface RoutineCardProps {
  routine: DailyRoutine;
  onRun: (routine: DailyRoutine) => void;
}

export const RoutineCard: React.FC<RoutineCardProps> = ({ routine, onRun }) => {
  return (
    <Card interactive className="flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-2">
          <HelperAvatar helperId={routine.helper} size="sm" showLabel />
          <span className="inline-flex items-center gap-1 text-[14px] tabular-nums text-ink-muted">
            <Clock className="h-3 w-3" aria-hidden="true" />
 {routine.estimatedTime}
          </span>
        </div>

        <h3 className="mt-3 text-[18px] font-semibold text-ink">
 {routine.title}
        </h3>
        <p className="mt-1 text-[16px] leading-relaxed text-ink-secondary">
 {routine.description}
        </p>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-line-subtle pt-3">
        <span className="text-[15px] text-ink-muted">
 {routine.lastRun ? `Last run: ${routine.lastRun}` : 'Not run today'}
        </span>
        <Button variant="primary" size="sm" onClick={() => onRun(routine)}>
          <Play className="h-3 w-3" aria-hidden="true" />
          Run in 1 click
        </Button>
      </div>
    </Card>
  );
};
