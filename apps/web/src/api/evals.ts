import { apiRequest } from './client';
import { mapHelperId } from './mappers';
import type {
  EvalCaseResult,
  EvalCaseStatus,
  EvalDaemonStatus,
  EvalMeasurement,
  EvalRagRetrievalRow,
  EvalRagTelemetry,
  EvalSuite,
  EvalSuiteRunState,
  EvalSystemMetrics,
  EvalLiveOperations,
  EvalOperationCategory,
  EvalOperationStat,
  EvalPipelineSnapshot,
  EvalPipelineSummary,
  EvalTelemetry,
  EvalTelemetryBucket,
  EvalTelemetryLiveTurn,
  EvalTelemetryModel,
  EvalTelemetryTurn,
  EvalTrendPoint,
  ModelEvalScore,
} from '../types/evals';

interface BackendEvalMeasurement {
  area: string;
  check: string;
  value: number;
  unit: string;
  status: string;
  detail?: string;
}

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
  failed_cases?: number;
  skipped_cases?: number;
  run_state?: EvalSuiteRunState;
  case_granularity?: string;
  avg_latency_ms: number;
  p95_latency_ms: number;
  last_run_label: string;
  last_run_at?: string;
  running?: boolean;
  measurements?: BackendEvalMeasurement[];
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

interface BackendEvalTelemetryBucket {
  label: string;
  start: string;
  end: string;
  turns: number;
  completed: number;
  failed: number;
  cancelled: number;
  avg_total_ms: number;
  p95_total_ms: number;
  avg_ttft_ms: number;
  avg_queue_ms: number;
  prompt_tokens: number;
  completion_tokens: number;
  model_calls: number;
  tool_calls: number;
  rag_retrievals: number;
  error_rate_pct: number;
}

interface BackendEvalDaemonStatus {
  name: string;
  state: string;
  detail: string;
  active: boolean;
}

interface BackendEvalSystemMetrics {
  captured_at: string;
  uptime_seconds: number;
  go_version: string;
  num_cpu: number;
  goroutines: number;
  heap_alloc_mb: number;
  heap_inuse_mb: number;
  heap_sys_mb: number;
  stack_inuse_mb: number;
  gc_count: number;
  gc_pause_ms: number;
  process_rss_mb: number;
  active_turns: number;
  queue_pending_interactive: number;
  queue_pending_autonomous: number;
  queue_active: number;
  queue_rejected_total: number;
  daemons_active: number;
  daemons_total: number;
  telemetry_dir?: string;
  daemons?: BackendEvalDaemonStatus[];
}

interface BackendEvalTelemetryStorage {
  file_count: number;
  total_bytes: number;
  active_bytes: number;
  rotations: number;
  dropped_lines: number;
  sink_errors: number;
  max_file_bytes: number;
  max_files: number;
}

interface BackendEvalEgressMetrics {
  storage_location: string;
  recent_turns: number;
  local_inference_turns: number;
  cloud_inference_turns: number;
  unknown_inference_turns: number;
  local_storage_cloud_inference_turns: number;
  cloud_prompt_tokens: number | null;
  cloud_completion_tokens: number | null;
  local_prompt_tokens: number | null;
  local_completion_tokens: number | null;
}


interface BackendOperationStat {
  name: string;
  operation: string;
  count: number;
  errors: number;
  cancelled: number;
  active: number;
  total_duration_ms: number;
  avg_duration_ms: number;
  p95_duration_ms: number;
  last_duration_ms: number;
  last_status: string;
  last_at?: string;
  requests_per_minute: number;
  bytes: number;
}

interface BackendOperationCategory {
  key: string;
  count: number;
  errors: number;
  cancelled: number;
  active: number;
  total_duration_ms: number;
  avg_duration_ms: number;
  p95_duration_ms: number;
  last_duration_ms: number;
  last_status: string;
  last_at?: string;
  requests_per_minute: number;
  bytes: number;
  operations: BackendOperationStat[];
}

interface BackendPipelineCategory {
  count: number;
  errors: number;
  duration_ms: number;
}

interface BackendPipelineSnapshot {
  trace_id: string;
  turn_id: string;
  session_id: string;
  route: string;
  status: string;
  finished_at: string;
  total_ms: number;
  queue_wait_ms: number;
  planning_ms: number;
  execution_ms: number;
  first_status_ms: number;
  ttft_ms: number;
  categories: Record<string, BackendPipelineCategory>;
}

interface BackendPipelineSummary {
  count: number;
  completed: number;
  failed: number;
  cancelled: number;
  avg_total_ms: number;
  p95_total_ms: number;
  avg_category_counts: Record<string, number>;
  avg_category_ms: Record<string, number>;
  recent: BackendPipelineSnapshot[];
}

interface BackendLiveOperations {
  scope: string;
  captured_at: string;
  categories: Record<string, BackendOperationCategory>;
  pipelines: BackendPipelineSummary;
}

interface BackendEvalTelemetry {
  enabled: boolean;
  captured_at: string;
  error?: string;
  recent_turn_count: number;
  completed_turns: number;
  failed_turns: number;
  cancelled_turns?: number;
  success_rate_pct?: number;
  avg_total_ms?: number;
  p99_total_ms?: number;
  avg_ttft_ms?: number;
  turns_per_minute?: number;
  errors_per_minute?: number;
  tokens_per_minute?: number;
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
  series?: BackendEvalTelemetryBucket[];
  system?: BackendEvalSystemMetrics | null;
  rag?: BackendEvalRagTelemetry | null;
  egress?: BackendEvalEgressMetrics | null;
  storage?: BackendEvalTelemetryStorage | null;
  operations?: BackendLiveOperations | null;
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

export function mapEvalSystemMetrics(
  system: BackendEvalSystemMetrics | null | undefined
): EvalSystemMetrics | null {
  if (!system) return null;
  const daemons: EvalDaemonStatus[] = (system.daemons ?? []).map((d) => ({
    name: d.name,
    state: d.state,
    detail: d.detail,
    active: d.active,
  }));
  return {
    capturedAt: system.captured_at,
    uptimeSeconds: system.uptime_seconds,
    goVersion: system.go_version,
    numCpu: system.num_cpu,
    goroutines: system.goroutines,
    heapAllocMb: system.heap_alloc_mb,
    heapInuseMb: system.heap_inuse_mb,
    heapSysMb: system.heap_sys_mb,
    stackInuseMb: system.stack_inuse_mb,
    gcCount: system.gc_count,
    gcPauseMs: system.gc_pause_ms,
    processRssMb: system.process_rss_mb,
    activeTurns: system.active_turns,
    queuePendingInteractive: system.queue_pending_interactive,
    queuePendingAutonomous: system.queue_pending_autonomous,
    queueActive: system.queue_active,
    queueRejectedTotal: system.queue_rejected_total,
    daemonsActive: system.daemons_active,
    daemonsTotal: system.daemons_total,
    telemetryDir: system.telemetry_dir ?? '',
    daemons,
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
  const series: EvalTelemetryBucket[] = (telemetry.series ?? []).map(
    (bucket) => ({
      label: bucket.label,
      start: bucket.start,
      end: bucket.end,
      turns: bucket.turns,
      completed: bucket.completed,
      failed: bucket.failed,
      cancelled: bucket.cancelled,
      avgTotalMs: bucket.avg_total_ms,
      p95TotalMs: bucket.p95_total_ms,
      avgTtftMs: bucket.avg_ttft_ms,
      avgQueueMs: bucket.avg_queue_ms,
      promptTokens: bucket.prompt_tokens,
      completionTokens: bucket.completion_tokens,
      modelCalls: bucket.model_calls,
      toolCalls: bucket.tool_calls,
      ragRetrievals: bucket.rag_retrievals,
      errorRatePct: bucket.error_rate_pct,
    })
  );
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
    cancelledTurns: telemetry.cancelled_turns ?? 0,
    successRatePct:
      telemetry.success_rate_pct ??
      (telemetry.recent_turn_count > 0
        ? (telemetry.completed_turns / telemetry.recent_turn_count) * 100
        : 0),
    avgTotalMs: telemetry.avg_total_ms ?? telemetry.median_total_ms,
    p99TotalMs: telemetry.p99_total_ms ?? telemetry.p95_total_ms,
    avgTtftMs: telemetry.avg_ttft_ms ?? telemetry.median_ttft_ms,
    turnsPerMinute: telemetry.turns_per_minute ?? 0,
    errorsPerMinute: telemetry.errors_per_minute ?? 0,
    tokensPerMinute: telemetry.tokens_per_minute ?? 0,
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
    series,
    system: mapEvalSystemMetrics(telemetry.system),
    rag: telemetry.rag ? mapEvalRagTelemetry(telemetry.rag) : null,
    egress: telemetry.egress
      ? {
          storageLocation: telemetry.egress.storage_location,
          recentTurns: telemetry.egress.recent_turns,
          localInferenceTurns: telemetry.egress.local_inference_turns,
          cloudInferenceTurns: telemetry.egress.cloud_inference_turns,
          unknownInferenceTurns: telemetry.egress.unknown_inference_turns,
          localStorageCloudInferenceTurns:
            telemetry.egress.local_storage_cloud_inference_turns,
          cloudPromptTokens: telemetry.egress.cloud_prompt_tokens,
          cloudCompletionTokens: telemetry.egress.cloud_completion_tokens,
          localPromptTokens: telemetry.egress.local_prompt_tokens,
          localCompletionTokens: telemetry.egress.local_completion_tokens,
        }
      : null,
    storage: telemetry.storage
      ? {
          fileCount: telemetry.storage.file_count,
          totalBytes: telemetry.storage.total_bytes,
          activeBytes: telemetry.storage.active_bytes,
          rotations: telemetry.storage.rotations,
          droppedLines: telemetry.storage.dropped_lines,
          sinkErrors: telemetry.storage.sink_errors,
          maxFileBytes: telemetry.storage.max_file_bytes,
          maxFiles: telemetry.storage.max_files,
        }
      : null,
    operations: telemetry.operations ? mapLiveOperations(telemetry.operations) : null,
  };
}

function mapLiveOperations(ops: BackendLiveOperations): EvalLiveOperations {
  const categories: Record<string, EvalOperationCategory> = {};
  for (const [key, category] of Object.entries(ops.categories ?? {})) {
    const operations: EvalOperationStat[] = (category.operations ?? []).map((op) => ({
      name: op.name,
      operation: op.operation,
      count: op.count,
      errors: op.errors,
      cancelled: op.cancelled,
      active: op.active,
      totalDurationMs: op.total_duration_ms,
      avgDurationMs: op.avg_duration_ms,
      p95DurationMs: op.p95_duration_ms,
      lastDurationMs: op.last_duration_ms,
      lastStatus: op.last_status,
      lastAt: op.last_at,
      requestsPerMinute: op.requests_per_minute,
      bytes: op.bytes,
    }));
    categories[key] = {
      key: category.key,
      count: category.count,
      errors: category.errors,
      cancelled: category.cancelled,
      active: category.active,
      totalDurationMs: category.total_duration_ms,
      avgDurationMs: category.avg_duration_ms,
      p95DurationMs: category.p95_duration_ms,
      lastDurationMs: category.last_duration_ms,
      lastStatus: category.last_status,
      lastAt: category.last_at,
      requestsPerMinute: category.requests_per_minute,
      bytes: category.bytes,
      operations,
    };
  }
  const pipelines: EvalPipelineSummary = {
    count: ops.pipelines?.count ?? 0,
    completed: ops.pipelines?.completed ?? 0,
    failed: ops.pipelines?.failed ?? 0,
    cancelled: ops.pipelines?.cancelled ?? 0,
    avgTotalMs: ops.pipelines?.avg_total_ms ?? 0,
    p95TotalMs: ops.pipelines?.p95_total_ms ?? 0,
    avgCategoryCounts: ops.pipelines?.avg_category_counts ?? {},
    avgCategoryMs: ops.pipelines?.avg_category_ms ?? {},
    recent: (ops.pipelines?.recent ?? []).map(
      (p): EvalPipelineSnapshot => ({
        traceId: p.trace_id,
        turnId: p.turn_id,
        sessionId: p.session_id,
        route: p.route,
        status: p.status,
        finishedAt: p.finished_at,
        totalMs: p.total_ms,
        queueWaitMs: p.queue_wait_ms,
        planningMs: p.planning_ms,
        executionMs: p.execution_ms,
        firstStatusMs: p.first_status_ms,
        ttftMs: p.ttft_ms,
        categories: Object.fromEntries(
          Object.entries(p.categories ?? {}).map(([key, value]) => [
            key,
            {
              count: value.count,
              errors: value.errors,
              durationMs: value.duration_ms,
            },
          ])
        ),
      })
    ),
  };
  return {
    scope: ops.scope,
    capturedAt: ops.captured_at,
    categories,
    pipelines,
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
    failedCases: s.failed_cases ?? 0,
    skippedCases: s.skipped_cases ?? 0,
    runState: s.run_state ?? 'not_run',
    caseGranularity: s.case_granularity,
    avgLatencyMs: s.avg_latency_ms,
    p95LatencyMs: s.p95_latency_ms,
    lastRunLabel: s.last_run_label,
    lastRunAt: s.last_run_at,
    running: s.running,
    measurements: (s.measurements ?? []).map(
      (m): EvalMeasurement => ({
        area: m.area,
        check: m.check,
        value: m.value,
        unit: m.unit,
        status: m.status,
        detail: m.detail ?? '',
      })
    ),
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
