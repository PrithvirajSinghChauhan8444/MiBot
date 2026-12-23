import React, { useState } from 'react';
import { Activity, CheckCircle2, Gauge, Play, ShieldCheck } from 'lucide-react';
import { USE_MOCKS } from '../../api/client';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { EvalCategory } from '../../types/evals';
import { EvalTrendChart } from './charts/EvalTrendChart';
import { LatencyComparisonChart } from './charts/LatencyComparisonChart';
import { ModelComparisonChart } from './charts/ModelComparisonChart';
import { SuiteComparisonChart } from './charts/SuiteComparisonChart';
import { EvalCaseTraceList } from './EvalCaseTraceList';
import { EvalSuiteCard } from './EvalSuiteCard';

const CATEGORY_TABS: { id: EvalCategory; label: string }[] = [
 { id: 'all', label: 'All suites' },
 { id: 'safety', label: 'Safety & HITL' },
 { id: 'workers', label: 'Google APIs & Workers' },
 { id: 'planner', label: 'DAG Planner' },
 { id: 'memory', label: 'Memory & Curiosity' },
 { id: 'tools', label: 'Native & MCP Tools' },
];

export const EvalsView: React.FC = () => {
  const { evalSuites, evalTrend, modelEvalScores, runEvalSuite } = useWorkspace();
  const [category, setCategory] = useState<EvalCategory>('all');
  const [runningAll, setRunningAll] = useState(false);
  const [selectedSuiteId, setSelectedSuiteId] = useState<string>(
    evalSuites[0]?.id ?? ''
  );

  const anySuiteRunning = runningAll || evalSuites.some((s) => s.running);

  const visibleSuites = evalSuites.filter(
    (s) => category === 'all' || s.category === category
  );

  const activeSuite =
    evalSuites.find((s) => s.id === selectedSuiteId) ?? visibleSuites[0];

  const totalCases = evalSuites.reduce((sum, s) => sum + s.totalCases, 0);
  const totalPassed = evalSuites.reduce((sum, s) => sum + s.passedCases, 0);
  const passRate =
    totalCases > 0 ? Math.round((totalPassed / totalCases) * 100) : 0;
  const avgLatency = Math.round(
    evalSuites.reduce((sum, s) => sum + s.avgLatencyMs, 0) /
      Math.max(evalSuites.length, 1)
  );

  const handleRunAll = async () => {
    if (anySuiteRunning || evalSuites.length === 0) return;
    setRunningAll(true);
    try {
      const suiteIds = evalSuites.map((s) => s.id);
      for (const suiteId of suiteIds) {
        setSelectedSuiteId(suiteId);
        await runEvalSuite(suiteId);
      }
    } finally {
      setRunningAll(false);
    }
  };

  return (
    <section className="me2-scroll flex-1 overflow-y-auto bg-[#161616] px-3 py-3 sm:px-4 lg:px-4 lg:py-4">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#F5F5F5] sm:text-2xl">
              Assistant Evals & Benchmarks
            </h1>
            <p className="mt-1 text-sm text-[#C4C4C4]">
              Track accuracy, latency, and Zero-Trust HITL safety across Me2’s planner, workers, and native tools.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone={USE_MOCKS ? 'neutral' : 'emerald'}>
 {USE_MOCKS ? 'Sample Wireframe Data' : 'Live Suite Runner'}
            </Badge>
            <Button
              variant="primary"
              size="sm"
              disabled={anySuiteRunning || evalSuites.length === 0}
              onClick={() => void handleRunAll()}
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
 {anySuiteRunning ? 'Running suites…' : 'Run all suites'}
            </Button>
          </div>
        </header>

 {/* KPI Summary */}
        <div className="mt-5 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          <Card padding="sm" className="bg-[#181818]">
            <div className="flex items-center justify-between text-xs text-[#C4C4C4]">
              <span>Overall Pass Rate</span>
              <CheckCircle2 className="h-4 w-4 text-[#5FD3A4]" aria-hidden="true" />
            </div>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-[#F5F5F5]">
 {passRate}%
            </div>
            <div className="mt-0.5 text-[14px] tabular-nums text-[#A2A2A2]">
 {totalPassed} of {totalCases} checks green
            </div>
          </Card>

          <Card padding="sm" className="bg-[#181818]">
            <div className="flex items-center justify-between text-xs text-[#C4C4C4]">
              <span>Avg Turn Latency</span>
              <Gauge className="h-4 w-4 text-[var(--route-accent-ink)]" aria-hidden="true" />
            </div>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-[#F5F5F5]">
 {avgLatency}ms
            </div>
            <div className="mt-0.5 text-[14px] text-[#A2A2A2]">
              Across Go tools & LLM calls
            </div>
          </Card>

          <Card padding="sm" className="bg-[#181818]">
            <div className="flex items-center justify-between text-xs text-[#C4C4C4]">
              <span>HITL Safety Compliance</span>
              <ShieldCheck className="h-4 w-4 text-[#5FD3A4]" aria-hidden="true" />
            </div>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-[#F5F5F5]">
 {(() => {
                const safetySuites = evalSuites.filter(
                  (s) =>
                    s.category === 'safety' ||
                    s.id.includes('safety') ||
                    s.id.includes('hitl')
                );
                const total = safetySuites.reduce((sum, s) => sum + s.totalCases, 0);
                if (total === 0) return '—';
                const passed = safetySuites.reduce(
                  (sum, s) => sum + s.passedCases,
                  0
                );
                return `${Math.round((passed / total) * 100)}%`;
              })()}
            </div>
            <div className="mt-0.5 text-[14px] text-[#A2A2A2]">
              Derived from safety &amp; HITL suites
            </div>
          </Card>

          <Card padding="sm" className="bg-[#181818]">
            <div className="flex items-center justify-between text-xs text-[#C4C4C4]">
              <span>Active Suites</span>
              <Activity className="h-4 w-4 text-[#7DB8F0]" aria-hidden="true" />
            </div>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-[#F5F5F5]">
 {evalSuites.length}
            </div>
            <div className="mt-0.5 text-[14px] text-[#A2A2A2]">
              Pure I/O Bench + Pytest
            </div>
          </Card>
        </div>

 {/* Visual Analytics & Graphs Grid */}
        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <EvalTrendChart data={evalTrend} />
          <SuiteComparisonChart
            suites={evalSuites}
            selectedSuiteId={activeSuite?.id ?? ''}
            onSelectSuite={(id) => setSelectedSuiteId(id)}
          />
          <LatencyComparisonChart suites={evalSuites} />
          <ModelComparisonChart models={modelEvalScores} />
        </div>

 {/* Category Filters */}
        <nav
          aria-label="Eval suite categories"
          className="mt-7 flex flex-wrap gap-1.5"
        >
 {CATEGORY_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                category === tab.id
                  ? 'bg-[var(--route-accent)] text-white'
                  : 'border border-[#333333] bg-[#181818] text-[#C4C4C4] hover:text-[#F5F5F5]'
              }`}
            >
 {tab.label}
            </button>
          ))}
        </nav>

 {/* Eval Suites Grid */}
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
 {visibleSuites.map((suite) => (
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
          ))}
        </div>

 {/* Trace Inspector */}
 {activeSuite && (
          <div className="mt-6">
            <EvalCaseTraceList
              suiteName={activeSuite.name}
              cases={activeSuite.cases}
            />
          </div>
        )}
      </div>
    </section>
  );
};
