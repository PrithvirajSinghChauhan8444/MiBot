import React from 'react';
import { Play } from 'lucide-react';
import type { EvalSuite } from '../../types/evals';

function formatLatencyMs(value: number): string {
  return value >= 1000
    ? `${(value / 1000).toFixed(2)}s`
    : `${Math.round(value)}ms`;
}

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
  const allGreen =
    suite.passedCases === suite.totalCases && suite.totalCases > 0;

  return (
    <article
      className="me2-evals-suite-row"
      data-selected={isSelected}
    >
      <button
        type="button"
        className="me2-evals-suite-row__main"
        aria-pressed={isSelected}
        onClick={onSelect}
      >
        <span className="me2-evals-suite-row__copy">
          <span className="me2-evals-suite-row__head">
            <span className="me2-evals-suite-row__name">{suite.name}</span>
            <span
              className={`me2-evals-suite-row__result ${
                allGreen ? 'is-pass' : 'is-warn'
              }`}
            >
              {suite.passedCases}/{suite.totalCases} passed
            </span>
          </span>
          <span className="me2-evals-suite-row__desc">
            {suite.description}
          </span>
          <span className="me2-evals-suite-row__meta">
            <span>{formatLatencyMs(suite.avgLatencyMs)} avg</span>
            <span>{suite.lastRunLabel}</span>
            {(suite.measurements?.length ?? 0) > 0 && (
              <span>{suite.measurements?.length} measured metrics</span>
            )}
            {suite.warningCases > 0 && (
              <span className="me2-evals-suite-row__warn">
                {suite.warningCases} warning
              </span>
            )}
          </span>
        </span>
      </button>

      <button
        type="button"
        className="me2-evals-suite-row__run"
        disabled={suite.running}
        aria-label={suite.running ? `Running ${suite.name}` : `Run ${suite.name}`}
        title={suite.running ? 'Running…' : 'Run suite'}
        onClick={onRun}
      >
        <Play
          className={`h-3 w-3 ${suite.running ? 'animate-pulse' : ''}`}
          aria-hidden="true"
        />
        <span>{suite.running ? 'Running' : 'Run'}</span>
      </button>
    </article>
  );
};
