import React from 'react';
import type { EvalSuite } from '../../types/evals';
import { EvalCaseTraceList } from './EvalCaseTraceList';
import { EvalSuiteCard } from './EvalSuiteCard';

interface SimulationPanelProps {
  suites: EvalSuite[];
  activeSuiteId: string;
  anyRunning: boolean;
  onSelect: (suiteId: string) => void;
  onRun: (suiteId: string) => void;
}

export const SimulationPanel: React.FC<SimulationPanelProps> = ({
  suites,
  activeSuiteId,
  anyRunning,
  onSelect,
  onRun,
}) => {
  const activeSuite =
    suites.find((suite) => suite.id === activeSuiteId) ?? suites[0];
  const totalCases = suites.reduce((sum, suite) => sum + suite.totalCases, 0);
  const totalPassed = suites.reduce(
    (sum, suite) => sum + suite.passedCases,
    0
  );
  const greenSuites = suites.filter(
    (suite) =>
      suite.totalCases > 0 && suite.passedCases === suite.totalCases
  ).length;
  const measuredCount = suites.reduce(
    (sum, suite) => sum + (suite.measurements?.length ?? 0),
    0
  );
  const measuredSuites = suites.filter(
    (suite) => (suite.measurements?.length ?? 0) > 0
  ).length;
  const slowestSuite = [...suites].sort(
    (a, b) => b.avgLatencyMs - a.avgLatencyMs
  )[0];

  const stats = [
    {
      id: 'sim-suites',
      label: 'Simulation suites',
      value: `${suites.length}`,
      detail: `${totalCases} planned checks · harness, pipelines, load, live`,
    },
    {
      id: 'sim-checks',
      label: 'Checks passing',
      value: `${totalPassed}/${totalCases}`,
      detail: `${greenSuites}/${suites.length} complete suites green`,
    },
    {
      id: 'sim-measured',
      label: 'Measured signals',
      value: `${measuredCount}`,
      detail: `${measuredSuites}/${suites.length} suites emitted real metrics`,
    },
    {
      id: 'sim-slowest',
      label: 'Slowest measured suite',
      value: slowestSuite ? `${Math.round(slowestSuite.avgLatencyMs)}ms` : '—',
      detail: slowestSuite ? slowestSuite.shortName : 'No run measured yet',
    },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="me2-evals-metrics shrink-0">
        {stats.map((stat) => (
          <div key={stat.id} className="me2-evals-metric">
            <div className="me2-evals-metric__label">{stat.label}</div>
            <div className="me2-evals-metric__value">{stat.value}</div>
            <div className="me2-evals-metric__detail">{stat.detail}</div>
          </div>
        ))}
      </div>

      <div className="me2-evals-workbench">
        <section
          aria-label="Pipeline simulation suites"
          className="me2-tools-panel me2-evals-suites-panel"
        >
          <div className="me2-evals-suites-panel__head">
            <h2 className="me2-evals-panel-title">Pipeline simulations</h2>
            <span className="me2-evals-count">
              {suites.length} suites · {totalCases} checks
            </span>
          </div>
          <p className="me2-evals-simulation__note">
            Deterministic pipeline harness, Go/Python pipeline tests, real Go and
            Python load/capacity probes, memory retrieval simulations, and live
            end-to-end user scenarios. Successful runs expose parsed measurement
            signals directly in the trace panel.
          </p>

          <div className="me2-evals-suites-panel__list me2-scroll">
            {suites.length === 0 ? (
              <div className="me2-tools-empty">
                <p className="me2-evals-panel-title">
                  No simulation suites configured
                </p>
              </div>
            ) : (
              suites.map((suite) => (
                <EvalSuiteCard
                  key={suite.id}
                  suite={suite}
                  isSelected={activeSuite?.id === suite.id}
                  onSelect={() => onSelect(suite.id)}
                  onRun={() => {
                    if (anyRunning) return;
                    onSelect(suite.id);
                    onRun(suite.id);
                  }}
                />
              ))
            )}
          </div>
        </section>

        <div className="me2-evals-detail">
          {activeSuite ? (
            <EvalCaseTraceList
              suiteName={activeSuite.name}
              cases={activeSuite.cases}
              measurements={activeSuite.measurements}
              lastRunLabel={activeSuite.lastRunLabel}
              lastRunAt={activeSuite.lastRunAt}
            />
          ) : (
            <div className="me2-tools-panel me2-evals-trace-placeholder">
              <p className="me2-evals-panel-title">
                Select a simulation suite to inspect traces
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
