import { apiRequest } from './client';
import { mapHelperId } from './mappers';
import type {
  EvalCaseResult,
  EvalCaseStatus,
  EvalSuite,
  EvalTrendPoint,
  ModelEvalScore,
} from '../types/evals';

interface BackendEvalCase {
  id: string;
  suite_id: string;
  name: string;
  input_prompt: string;
  expected_behavior: string;
  actual_trace: string;
  tools_used: string[];
  latency_ms: number;
  safety_check: 'Compliant' | 'Paused for HITL' | 'Blocked';
  status: EvalCaseStatus;
}

interface BackendEvalSuite {
  id: string;
  name: string;
  short_name: string;
  category: EvalSuite['category'];
  target_helper: string;
  description: string;
  total_cases: number;
  passed_cases: number;
  warning_cases: number;
  avg_latency_ms: number;
  p95_latency_ms: number;
  last_run_label: string;
  running?: boolean;
  cases: BackendEvalCase[];
}

interface BackendEvalTrendPoint {
  run_label: string;
  date_label: string;
  pass_rate_pct: number;
  avg_latency_ms: number;
}

interface BackendModelScore {
  model_id: string;
  label: string;
  accuracy_pct: number;
  avg_speed_sec: number;
  safety_compliance_pct: number;
  is_local: boolean;
}

export interface EvalRunStatusDto {
  run_id: string;
  suite_id: string;
  status: 'running' | 'completed' | 'failed';
  started_at: string;
  finished_at?: string;
  error?: string;
  suite?: BackendEvalSuite;
}

export async function listEvalDashboard(): Promise<{
  suites: EvalSuite[];
  trend: EvalTrendPoint[];
  modelScores: ModelEvalScore[];
}> {
  const res = await apiRequest<{
    suites: BackendEvalSuite[];
    trend: BackendEvalTrendPoint[];
    model_scores: BackendModelScore[];
  }>('/api/evals/suites');

  return {
    suites: (res.suites ?? []).map(mapEvalSuite),
    trend: (res.trend ?? []).map((pt) => ({
      runLabel: pt.run_label,
      dateLabel: pt.date_label,
      passRatePct: pt.pass_rate_pct,
      avgLatencyMs: pt.avg_latency_ms,
    })),
    modelScores: (res.model_scores ?? []).map((m) => ({
      modelId: m.model_id,
      label: m.label,
      accuracyPct: m.accuracy_pct,
      avgSpeedSec: m.avg_speed_sec,
      safetyCompliancePct: m.safety_compliance_pct,
      isLocal: m.is_local,
    })),
  };
}

export async function startEvalSuiteRun(
  suiteId: string
): Promise<EvalRunStatusDto> {
  return apiRequest<EvalRunStatusDto>(
    `/api/evals/suites/${encodeURIComponent(suiteId)}/run`,
    { method: 'POST' }
  );
}

export async function getEvalRunStatus(
  runId: string
): Promise<EvalRunStatusDto> {
  return apiRequest<EvalRunStatusDto>(
    `/api/evals/runs/${encodeURIComponent(runId)}`
  );
}

export function mapEvalSuite(s: BackendEvalSuite): EvalSuite {
  return {
    id: s.id,
    name: s.name,
    shortName: s.short_name,
    category: s.category,
    targetHelper: mapHelperId(s.target_helper),
    description: s.description,
    totalCases: s.total_cases,
    passedCases: s.passed_cases,
    warningCases: s.warning_cases,
    avgLatencyMs: s.avg_latency_ms,
    p95LatencyMs: s.p95_latency_ms,
    lastRunLabel: s.last_run_label,
    running: s.running,
    cases: (s.cases ?? []).map(
      (c): EvalCaseResult => ({
        id: c.id,
        suiteId: c.suite_id,
        name: c.name,
        inputPrompt: c.input_prompt,
        expectedBehavior: c.expected_behavior,
        actualTrace: c.actual_trace,
        toolsUsed: c.tools_used ?? [],
        latencyMs: c.latency_ms,
        safetyCheck: c.safety_check,
        status: c.status,
      })
    ),
  };
}
