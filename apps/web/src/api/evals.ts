import { apiRequest } from './client';
import { mapHelperId } from './mappers';
import type {
  EvalCaseResult,
  EvalCaseStatus,
  EvalRagRetrievalRow,
  EvalRagTelemetry,
  EvalSuite,
  EvalTelemetry,
  EvalTelemetryLiveTurn,
  EvalTelemetryModel,
  EvalTelemetryTurn,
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

interface BackendEvalTelemetryModel {
  model_id: string;
  turns: number;
  avg_total_ms: number;
  median_first_status_ms: number;
  median_ttft_ms: number;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  failed_turns: number;
}

interface BackendEvalTelemetryLiveTurn {
  trace_id: string;
  turn_id: string;
  session_id: string;
  phase: string;
  agent: string;
  operation: string;
  prompt_preview: string;
  active_tool?: string;
  active_subtask?: string;
  active_model?: string;
  elapsed_ms: number;
  active_model_call_elapsed_ms: number | null;
  last_event_age_ms: number;
  model_call_count: number;
  tool_call_count: number;
}

interface BackendEvalTelemetryTurn {
  trace_id: string;
  turn_id: string;
  session_id: string;
  prompt_preview: string;
  status: string;
  route: string;
  model_name: string;
  usage_source: string;
  finished_at: string;
  total_ms: number;
  queue_wait_ms: number;
  planning_ms: number | null;
  first_status_ms: number | null;
  time_to_first_token_ms: number | null;
  model_call_count: number;
  tool_call_count: number;
  prompt_tokens: number | null;
  completion_tokens: number | null;
}

interface BackendEvalRagRetrievalRow {
  timestamp: string;
  query_preview: string;
  category?: string;
  chunks_returned: number;
  candidate_count: number;
  index_size: number;
  top_score: number;
  embed_latency_ms: number;
  index_latency_ms: number;
  rank_latency_ms: number;
  total_latency_ms: number;
  status: string;
  error?: string;
}

interface BackendEvalRagTelemetry {
  enabled: boolean;
  captured_at: string;
  error?: string;
  recent_window: number;
  retrievals: number;
  zero_result_retrievals: number;
  failed_retrievals: number;
  zero_result_rate_pct: number;
  median_total_ms: number;
  p95_total_ms: number;
  median_embed_ms: number;
  p95_embed_ms: number;
  median_index_ms: number;
  p95_index_ms: number;
  median_rank_ms: number;
  p95_rank_ms: number;
  avg_chunks_returned: number;
  avg_top_score: number;
  index_events: number;
  failed_index_events: number;
  stored_facts: number;
  deleted_facts: number;
  rebuilt_indexes: number;
  recent_retrievals?: BackendEvalRagRetrievalRow[];
}

interface BackendEvalTelemetry {
  enabled: boolean;
  captured_at: string;
  error?: string;
  recent_turn_count: number;
  completed_turns: number;
  failed_turns: number;
  live_turn_count: number;
  median_queue_wait_ms: number;
  p95_queue_wait_ms: number;
  median_planning_ms: number;
  p95_planning_ms: number;
  median_first_status_ms: number;
  p95_first_status_ms: number;
  median_ttft_ms: number;
  p95_ttft_ms: number;
  median_total_ms: number;
  p95_total_ms: number;
  avg_model_calls: number;
  avg_tool_calls: number;
  total_prompt_tokens: number | null;
  total_completion_tokens: number | null;
  token_turn_count: number;
  provider_usage_turns: number;
  unavailable_usage_turns: number;
  models?: BackendEvalTelemetryModel[];
  live_turns?: BackendEvalTelemetryLiveTurn[];
  recent_turns?: BackendEvalTelemetryTurn[];
  rag?: BackendEvalRagTelemetry | null;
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
  telemetry: EvalTelemetry | null;
}> {
  const res = await apiRequest<{
    suites: BackendEvalSuite[];
    trend: BackendEvalTrendPoint[];
    model_scores: BackendModelScore[];
    telemetry?: BackendEvalTelemetry | null;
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
    telemetry: res.telemetry ? mapEvalTelemetry(res.telemetry) : null,
  };
}

export function mapEvalTelemetry(
  telemetry: BackendEvalTelemetry
): EvalTelemetry {
  const models: EvalTelemetryModel[] = (telemetry.models ?? []).map((m) => ({
    modelId: m.model_id,
    turns: m.turns,
    avgTotalMs: m.avg_total_ms,
    medianFirstStatusMs: m.median_first_status_ms,
    medianTtftMs: m.median_ttft_ms,
    promptTokens: m.prompt_tokens,
    completionTokens: m.completion_tokens,
    failedTurns: m.failed_turns,
  }));
  const liveTurns: EvalTelemetryLiveTurn[] = (
    telemetry.live_turns ?? []
  ).map((turn) => ({
    traceId: turn.trace_id,
    turnId: turn.turn_id,
    sessionId: turn.session_id,
    phase: turn.phase,
    agent: turn.agent,
    operation: turn.operation,
    promptPreview: turn.prompt_preview,
    activeTool: turn.active_tool ?? '',
    activeSubtask: turn.active_subtask ?? '',
    activeModel: turn.active_model ?? '',
    elapsedMs: turn.elapsed_ms,
    activeModelElapsedMs: turn.active_model_call_elapsed_ms,
    lastEventAgeMs: turn.last_event_age_ms,
    modelCallCount: turn.model_call_count,
    toolCallCount: turn.tool_call_count,
  }));
  const recent: EvalTelemetryTurn[] = (telemetry.recent_turns ?? []).map(
    (turn) => ({
      traceId: turn.trace_id,
      turnId: turn.turn_id,
      sessionId: turn.session_id,
      promptPreview: turn.prompt_preview,
      status: turn.status,
      route: turn.route,
      modelName: turn.model_name,
      usageSource: turn.usage_source,
      finishedAt: turn.finished_at,
      totalMs: turn.total_ms,
      queueWaitMs: turn.queue_wait_ms,
      planningMs: turn.planning_ms,
      firstStatusMs: turn.first_status_ms,
      firstVisibleTokenMs: turn.time_to_first_token_ms,
      modelCallCount: turn.model_call_count,
      toolCallCount: turn.tool_call_count,
      promptTokens: turn.prompt_tokens,
      completionTokens: turn.completion_tokens,
    })
  );
  return {
    enabled: telemetry.enabled,
    capturedAt: telemetry.captured_at,
    error: telemetry.error ?? '',
    recentTurns: telemetry.recent_turn_count,
    completedTurns: telemetry.completed_turns,
    failedTurns: telemetry.failed_turns,
    liveTurnCount: telemetry.live_turn_count,
    medianQueueWaitMs: telemetry.median_queue_wait_ms,
    p95QueueWaitMs: telemetry.p95_queue_wait_ms,
    medianPlanningMs: telemetry.median_planning_ms,
    p95PlanningMs: telemetry.p95_planning_ms,
    medianFirstStatusMs: telemetry.median_first_status_ms,
    p95FirstStatusMs: telemetry.p95_first_status_ms,
    medianTtftMs: telemetry.median_ttft_ms,
    p95TtftMs: telemetry.p95_ttft_ms,
    medianTotalMs: telemetry.median_total_ms,
    p95TotalMs: telemetry.p95_total_ms,
    avgModelCalls: telemetry.avg_model_calls,
    avgToolCalls: telemetry.avg_tool_calls,
    totalPromptTokens: telemetry.total_prompt_tokens,
    totalCompletionTokens: telemetry.total_completion_tokens,
    tokenTurnCount: telemetry.token_turn_count,
    providerUsageTurns: telemetry.provider_usage_turns,
    unavailableUsageTurns: telemetry.unavailable_usage_turns,
    models,
    liveTurns,
    recent,
    rag: telemetry.rag ? mapEvalRagTelemetry(telemetry.rag) : null,
  };
}

export function mapEvalRagTelemetry(
  rag: BackendEvalRagTelemetry
): EvalRagTelemetry {
  const recentRetrievals: EvalRagRetrievalRow[] = (
    rag.recent_retrievals ?? []
  ).map((row) => ({
    timestamp: row.timestamp,
    queryPreview: row.query_preview,
    category: row.category ?? '',
    chunksReturned: row.chunks_returned,
    candidateCount: row.candidate_count,
    indexSize: row.index_size,
    topScore: row.top_score,
    embedLatencyMs: row.embed_latency_ms,
    indexLatencyMs: row.index_latency_ms,
    rankLatencyMs: row.rank_latency_ms,
    totalLatencyMs: row.total_latency_ms,
    status: row.status,
    error: row.error ?? '',
  }));
  return {
    enabled: rag.enabled,
    capturedAt: rag.captured_at,
    error: rag.error ?? '',
    recentWindow: rag.recent_window,
    retrievals: rag.retrievals,
    zeroResultRetrievals: rag.zero_result_retrievals,
    failedRetrievals: rag.failed_retrievals,
    zeroResultRatePct: rag.zero_result_rate_pct,
    medianTotalMs: rag.median_total_ms,
    p95TotalMs: rag.p95_total_ms,
    medianEmbedMs: rag.median_embed_ms,
    p95EmbedMs: rag.p95_embed_ms,
    medianIndexMs: rag.median_index_ms,
    p95IndexMs: rag.p95_index_ms,
    medianRankMs: rag.median_rank_ms,
    p95RankMs: rag.p95_rank_ms,
    avgChunksReturned: rag.avg_chunks_returned,
    avgTopScore: rag.avg_top_score,
    indexEvents: rag.index_events,
    failedIndexEvents: rag.failed_index_events,
    storedFacts: rag.stored_facts,
    deletedFacts: rag.deleted_facts,
    rebuiltIndexes: rag.rebuilt_indexes,
    recentRetrievals,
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
