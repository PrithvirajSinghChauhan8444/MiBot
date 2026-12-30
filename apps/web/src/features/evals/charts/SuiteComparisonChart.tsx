import React from 'react';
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
    <section className="me2-tools-panel me2-evals-chart">
      <div className="me2-evals-chart__head">
        <div>
          <h2 className="me2-evals-chart__title">
            Suite Pass / Warning Breakdown
          </h2>
          <p className="me2-evals-chart__desc">
            Click any bar to inspect that suite&apos;s recorded traces below.
          </p>
        </div>

        <div className="me2-evals-legend">
          <span className="me2-evals-legend__item">
            <span className="me2-evals-legend__swatch me2-evals-legend__swatch--pass" />
            Passed
          </span>
          <span className="me2-evals-legend__item">
            <span className="me2-evals-legend__swatch me2-evals-legend__swatch--warn" />
            Warning
          </span>
        </div>
      </div>

      <div className="me2-evals-chart__body me2-evals-suite-bars">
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
              data-active={isSelected}
              aria-pressed={isSelected}
              className="me2-evals-suite-bar"
            >
              <div className="me2-evals-suite-bar__meta">
                <span className="me2-evals-suite-bar__name">
                  {suite.shortName}
                </span>
                <span className="me2-evals-suite-bar__count">
                  {suite.passedCases}/{suite.totalCases} passed (
                  {Math.round(passPct)}%)
                </span>
              </div>

              <div className="me2-evals-suite-bar__track">
                <div
                  className="me2-evals-suite-bar__seg me2-evals-suite-bar__seg--pass"
                  style={{ width: `${passPct}%` }}
                />
                {warnPct > 0 && (
                  <div
                    className="me2-evals-suite-bar__seg me2-evals-suite-bar__seg--warn"
                    style={{ width: `${warnPct}%` }}
                  />
                )}
                {failPct > 0 && (
                  <div
                    className="me2-evals-suite-bar__seg me2-evals-suite-bar__seg--fail"
                    style={{ width: `${failPct}%` }}
                  />
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
