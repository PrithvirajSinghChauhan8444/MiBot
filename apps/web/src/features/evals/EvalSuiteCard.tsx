import React from 'react';
import { Clock, Eye, Play } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import type { EvalSuite } from '../../types/evals';

interface EvalSuiteCardProps {
  suite: EvalSuite;
  isSelected: boolean;
  onSelect: () => void;
  onRun: () => void;
}

export const EvalSuiteCard: React.FC<EvalSuiteCardProps> = ({
  suite,
  isSelected,
  onSelect,
  onRun,
}) => {
  const passPct = Math.round((suite.passedCases / suite.totalCases) * 100);
  const allGreen = suite.passedCases === suite.totalCases;

  return (
    <Card
      className={`flex flex-col justify-between transition-colors ${
        isSelected
          ? 'border-[var(--route-accent)] bg-surface shadow-[0_6px_18px_rgba(18,21,28,0.06)]'
          : 'bg-surface hover:border-line-strong'
      }`}
    >
      <div>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <HelperAvatar helperId={suite.targetHelper} size="sm" />
            <div>
              <h3 className="text-sm font-semibold text-ink">
 {suite.name}
              </h3>
              <span className="text-[14px] text-ink-muted">
                Last run: {suite.lastRunLabel}
              </span>
            </div>
          </div>

          <Badge tone={allGreen ? 'emerald' : 'amber'}>
 {suite.passedCases}/{suite.totalCases} passed
          </Badge>
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-ink-secondary">
 {suite.description}
        </p>

 {/* Pass rate bar */}
        <div className="mt-3.5">
          <div className="flex items-center justify-between text-[14px] text-ink-secondary">
            <span className="tabular-nums font-medium">{passPct}% pass rate</span>
            <span className="inline-flex items-center gap-1 tabular-nums text-ink-muted">
              <Clock className="h-3 w-3" aria-hidden="true" />
 {suite.avgLatencyMs}ms avg
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                allGreen ? 'bg-emerald-dot' : 'bg-amber-dot'
              }`}
              style={{ width: `${passPct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-line-subtle pt-3">
        <Button variant="ghost" size="sm" onClick={onSelect}>
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
 {isSelected ? 'Inspecting' : 'Inspect traces'}
        </Button>
        <Button variant="primary" size="sm" onClick={onRun}>
          <Play className="h-3 w-3" aria-hidden="true" />
          Run suite
        </Button>
      </div>
    </Card>
  );
};
