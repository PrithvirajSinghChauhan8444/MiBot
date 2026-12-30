import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Activity, Play, RefreshCw } from 'lucide-react';
import { springOrInstant, SPRING_LAYOUT } from '../../lib/motion';
import { USE_MOCKS } from '../../api/client';
import { useWorkspace } from '../../state/WorkspaceContext';
import '../../styles/workspaceToolsTheme.css';
import './evalsTheme.css';
import { EvalTrendChart } from './charts/EvalTrendChart';
import { LatencyComparisonChart } from './charts/LatencyComparisonChart';
import { ModelComparisonChart } from './charts/ModelComparisonChart';
import { EvalCaseTraceList } from './EvalCaseTraceList';
import { EvalSuiteCard } from './EvalSuiteCard';
import { SimulationPanel } from './SimulationPanel';
import { TelemetryMonitorPanel } from './TelemetryMonitorPanel';

type EvalsTab = 'suites' | 'simulate' | 'trends' | 'telemetry';

const TABS: { id: EvalsTab; label: string }[] = [
  { id: 'suites', label: 'Suites' },
  { id: 'simulate', label: 'Simulate' },
  { id: 'trends', label: 'Trends' },
  { id: 'telemetry', label: 'Monitoring' },
];

function formatLatencyMs(value: number): string {
  return value >= 1000
    ? `${(value / 1000).toFixed(2)}s`
    : `${Math.round(value)}ms`;
}

export const EvalsView: React.FC = () => {
  const {
    evalSuites,
    evalTrend,
    modelEvalScores,
    evalTelemetry,
    refreshEvals,
    runEvalSuite,
  } = useWorkspace();
  const [tab, setTab] = useState<EvalsTab>('suites');
  const [runningAll, setRunningAll] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [telemetryLive, setTelemetryLive] = useState(true);
  const [selectedSuiteId, setSelectedSuiteId] = useState<string>(
    evalSuites[0]?.id ?? ''
  );
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (USE_MOCKS || tab !== 'telemetry' || !telemetryLive) return;
    const timer = window.setInterval(() => {
      void refreshEvals().catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [refreshEvals, tab, telemetryLive]);

  const anySuiteRunning = runningAll || evalSuites.some((s) => s.running);

  const coreSuites = evalSuites.filter((s) => s.category !== 'simulation');
  const simulationSuites = evalSuites.filter(
    (s) => s.category === 'simulation'
  );
  const activeSuite =
    coreSuites.find((s) => s.id === selectedSuiteId) ?? coreSuites[0];

  const totalCases = coreSuites.reduce((sum, s) => sum + s.totalCases, 0);
  const totalPassed = coreSuites.reduce((sum, s) => sum + s.passedCases, 0);
  const passRate =
    totalCases > 0 ? Math.round((totalPassed / totalCases) * 100) : 0;
  const avgLatency = Math.round(
    coreSuites.reduce((sum, s) => sum + s.avgLatencyMs, 0) /
      Math.max(coreSuites.length, 1)
  );
  const greenSuites = coreSuites.filter(
    (s) => s.totalCases > 0 && s.passedCases === s.totalCases
  ).length;

  const safetySuites = coreSuites.filter(
    (s) =>
      s.category === 'safety' ||
      s.id.includes('safety') ||
      s.id.includes('hitl')
  );
  const safetyTotal = safetySuites.reduce((sum, s) => sum + s.totalCases, 0);
  const safetyPassed = safetySuites.reduce(
    (sum, s) => sum + s.passedCases,
    0
  );
  const safetyCompliance =
    safetyTotal > 0
      ? `${Math.round((safetyPassed / safetyTotal) * 100)}%`
      : '—';

  const usingRealTelemetry =
    !USE_MOCKS && evalTelemetry !== null && evalTelemetry.recentTurns > 0;

  const realSuccessRate =
    usingRealTelemetry && evalTelemetry
      ? `${Math.round(evalTelemetry.successRatePct)}%`
      : '—';
  const system = evalTelemetry?.system ?? null;
  const pendingQueue = system
    ? system.queuePendingInteractive + system.queuePendingAutonomous
    : 0;
  const activeTurnCount =
    evalTelemetry?.liveTurnCount ?? system?.activeTurns ?? 0;

  const stats = [
    {
      id: 'pass-rate',
      label: 'Suite pass rate',
      value: `${passRate}%`,
      detail: `${totalPassed} of ${totalCases} checks · ${greenSuites}/${coreSuites.length} suites green`,
    },
    {
      id: 'turn-success',
      label: 'Turn success rate',
      value: realSuccessRate,
      detail: usingRealTelemetry && evalTelemetry
        ? `${evalTelemetry.completedTurns} ok · ${evalTelemetry.failedTurns} failed · ${evalTelemetry.cancelledTurns} cancelled`
        : 'Run a chat turn to capture telemetry',
    },
    {
      id: 'latency',
      label: usingRealTelemetry ? 'Turn latency' : 'Average suite latency',
      value: usingRealTelemetry
        ? formatLatencyMs(evalTelemetry.medianTotalMs)
        : formatLatencyMs(avgLatency),
      detail: usingRealTelemetry
        ? `p95 ${formatLatencyMs(evalTelemetry.p95TotalMs)} · p99 ${formatLatencyMs(evalTelemetry.p99TotalMs)}`
        : 'Tools and model calls',
    },
    {
      id: 'runtime',
      label: 'Runtime & queue',
      value: system ? `${system.heapAllocMb.toFixed(0)} MB` : safetyCompliance,
      detail: system
        ? `${system.goroutines} goroutines · ${activeTurnCount} active · ${pendingQueue} queued · ${system.daemonsActive}/${system.daemonsTotal} daemons`
        : 'Live runtime metrics unavailable',
    },
  ];

  const suitesToRun = tab === 'simulate' ? simulationSuites : coreSuites;

  const handleRunAll = async () => {
    if (anySuiteRunning || suitesToRun.length === 0) return;
    setRunningAll(true);
    try {
      const suiteIds = suitesToRun.map((s) => s.id);
      for (const suiteId of suiteIds) {
        setSelectedSuiteId(suiteId);
        await runEvalSuite(suiteId);
      }
    } finally {
      setRunningAll(false);
    }
  };

  const handleRefresh = async () => {
    if (USE_MOCKS || refreshing) return;
    setRefreshing(true);
    try {
      await refreshEvals().catch(() => undefined);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <section className="me2-tools-page me2-evals-page flex h-full min-h-0 flex-1 flex-col overflow-hidden px-3 py-3 sm:px-4 lg:px-5 lg:py-4">
      <div className="mx-auto flex h-full min-h-0 w-full flex-col gap-3">
        <header className="me2-animate-stagger flex shrink-0 flex-nowrap items-center justify-between gap-3 overflow-x-auto">
          <div className="flex min-w-0 flex-nowrap items-center gap-3">
            <span className="me2-tools-mark shrink-0" aria-hidden="true">
              <Activity className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="me2-tools-title truncate">Evals &amp; Benchmarks</h1>
              <p className="me2-tools-subtitle">
                Regression suites, pipeline simulations, traces, and telemetry.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-nowrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={USE_MOCKS || refreshing}
              aria-label="Refresh evals and telemetry"
              title="Refresh evals and telemetry"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-surface text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              className="me2-tools-btn me2-tools-btn--primary"
              disabled={anySuiteRunning || suitesToRun.length === 0}
              onClick={() => void handleRunAll()}
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              {anySuiteRunning
                ? 'Running suites…'
                : tab === 'simulate'
                  ? 'Run all simulations'
                  : 'Run all suites'}
            </button>
          </div>
        </header>

        <nav
          aria-label="Evals sections"
          className="me2-evals-top-tabs shrink-0"
        >
          {TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-active={active}
                aria-pressed={active}
                onClick={() => setTab(item.id)}
                className="me2-evals-top-tab"
              >
                {active && (
                  <motion.span
                    layoutId="me2-evals-tab-pill"
                    aria-hidden="true"
                    className="me2-evals-top-tab__pill"
                    transition={springOrInstant(
                      prefersReducedMotion,
                      SPRING_LAYOUT
                    )}
                  />
                )}
                <span className="me2-evals-top-tab__label">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex min-h-0 flex-1 flex-col">
          {tab === 'suites' && (
            <div className="flex min-h-0 flex-1 flex-col gap-4">
              <div className="me2-evals-metrics shrink-0">
                {stats.map((stat) => (
                  <div key={stat.id} className="me2-evals-metric">
                    <div className="me2-evals-metric__label">
                      {stat.label}
                    </div>
                    <div className="me2-evals-metric__value">
                      {stat.value}
                    </div>
                    <div className="me2-evals-metric__detail">
                      {stat.detail}
                    </div>
                  </div>
                ))}
              </div>

              <div className="me2-evals-workbench">
                <section
                  aria-label="Eval suites"
                  className="me2-tools-panel me2-evals-suites-panel"
                >
                  <div className="me2-evals-suites-panel__head">
                    <h2 className="me2-evals-panel-title">Suites</h2>
                    <span className="me2-evals-count">
                      {coreSuites.length} suites · {totalCases} checks
                    </span>
                  </div>

                  <div className="me2-evals-suites-panel__list me2-scroll">
                    {coreSuites.length === 0 ? (
                      <div className="me2-tools-empty">
                        <p className="me2-evals-panel-title">
                          No eval suites configured
                        </p>
                      </div>
                    ) : (
                      coreSuites.map((suite) => (
                        <EvalSuiteCard
                          key={suite.id}
                          suite={suite}
                          isSelected={activeSuite?.id === suite.id}
                          onSelect={() => setSelectedSuiteId(suite.id)}
                          onRun={() => {
                            if (anySuiteRunning) return;
                            setSelectedSuiteId(suite.id);
                            void runEvalSuite(suite.id);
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
                        Select a suite to inspect traces
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'simulate' && (
            <SimulationPanel
              suites={simulationSuites}
              activeSuiteId={
                simulationSuites.find((s) => s.id === selectedSuiteId)?.id ??
                simulationSuites[0]?.id ??
                ''
              }
              anyRunning={anySuiteRunning}
              onSelect={setSelectedSuiteId}
              onRun={(suiteId) => {
                if (anySuiteRunning) return;
                void runEvalSuite(suiteId);
              }}
            />
          )}

          {tab === 'trends' && (
            <div className="me2-evals-scroll flex min-h-0 flex-1 flex-col overflow-y-auto pr-1">
              <div className="me2-evals-charts me2-evals-charts--trends">
                <EvalTrendChart data={evalTrend} />
                <LatencyComparisonChart suites={evalSuites} />
                <ModelComparisonChart models={modelEvalScores} />
              </div>
            </div>
          )}

          {tab === 'telemetry' && (
            <div className="me2-evals-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
              <TelemetryMonitorPanel
                telemetry={USE_MOCKS ? null : evalTelemetry}
                live={telemetryLive}
                refreshing={refreshing}
                onToggleLive={() => setTelemetryLive((value) => !value)}
                onRefresh={() => void handleRefresh()}
              />
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
