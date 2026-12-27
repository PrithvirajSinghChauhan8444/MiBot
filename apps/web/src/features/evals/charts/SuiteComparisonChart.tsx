import React from 'react';
import { Card } from '../../../components/ui/Card';
import type { EvalSuite } from '../../../types/evals';

interface SuiteComparisonChartProps {
  suites: EvalSuite[];
  selectedSuiteId: string;
  onSelectSuite: (id: string) => void;
}

export const SuiteComparisonChart: React.FC<SuiteComparisonChartProps> = ({
  suites,
  selectedSuiteId,
  onSelectSuite,
}) => {
  return (
    <Card className="bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-ink">
            Suite Pass / Warning Breakdown
          </h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Click any bar to inspect that suite’s recorded traces below.
          </p>
        </div>

        <div className="flex items-center gap-3 text-[14px] text-ink-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-dot" />
            Passed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-dot" />
            Warning
          </span>
        </div>
      </div>

      <div className="mt-4 space-y-3">
 {suites.map((suite) => {
          const passPct = (suite.passedCases / suite.totalCases) * 100;
          const warnPct = (suite.warningCases / suite.totalCases) * 100;
          const failPct = Math.max(0, 100 - passPct - warnPct);
          const isSelected = suite.id === selectedSuiteId;

          return (
            <button
              key={suite.id}
              type="button"
              onClick={() => onSelectSuite(suite.id)}
              className={`block w-full rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                isSelected
                  ? 'border-[var(--route-accent)] bg-surface-card'
                  : 'border-transparent hover:border-line hover:bg-surface'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-ink">
 {suite.shortName}
                </span>
                <span className="tabular-nums text-ink-secondary">
 {suite.passedCases}/{suite.totalCases} passed (
 {Math.round(passPct)}%)
                </span>
              </div>

              <div className="mt-1.5 flex h-3 w-full overflow-hidden rounded-full bg-surface-muted">
                <div
                  className="h-full bg-emerald-dot transition-all duration-300"
                  style={{ width: `${passPct}%` }}
                />
 {warnPct > 0 && (
                  <div
                    className="h-full bg-amber-dot transition-all duration-300"
                    style={{ width: `${warnPct}%` }}
                  />
                )}
 {failPct > 0 && (
                  <div
                    className="h-full bg-rose-soft transition-all duration-300"
                    style={{ width: `${failPct}%` }}
                  />
                )}
              </div>
            </button>
          );
        })}
      </div>
    </Card>
  );
};
