import type { HelperId } from './agent';

export type EvalCategory =
  | 'all'
  | 'planner'
  | 'workers'
  | 'safety'
  | 'memory'
  | 'tools'
  | 'quality'
  | 'observability'
  | 'simulation';

export type EvalCaseStatus =
  | 'not_run'
  | 'passed'
  | 'warning'
  | 'failed'
  | 'skipped';

export type EvalSuiteRunState =
  | 'not_run'
  | 'running'
  | 'completed'
  | 'failed';

export interface EvalCaseResult {
  id: string;
  suiteId: string;
  name: string;
  inputPrompt: string;
  expectedBehavior: string;
  actualTrace: string;
  toolsUsed: string[];
  latencyMs: number;
  safetyCheck: 'Compliant' | 'Paused for HITL' | 'Blocked';
  status: EvalCaseStatus;
}

export interface EvalMeasurement {
  area: string;
  check: string;
  value: number;
  unit: string;
  status: string;
  detail: string;
}

export interface EvalSuite {
  id: string;
  name: string;
  shortName: string;
  category: Exclude<EvalCategory, 'all'>;
  targetHelper: HelperId;
  description: string;
  totalCases: number;
  passedCases: number;
  warningCases: number;
  failedCases: number;
  skippedCases: number;
  runState: EvalSuiteRunState;
  caseGranularity?: string;
  avgLatencyMs: number;
  p95LatencyMs: number;
  lastRunLabel: string;
  lastRunAt?: string;
  running?: boolean;
  measurements?: EvalMeasurement[];
  cases: EvalCaseResult[];
}

export interface EvalTrendPoint {
  runLabel: string;
  dateLabel: string;
  passRatePct: number;
  avgLatencyMs: number;
}

export interface ModelEvalScore {
  modelId: string;
  label: string;
  accuracyPct: number;
  avgSpeedSec: number;
  safetyCompliancePct: number;
  isLocal: boolean;
}

export interface EvalTelemetryModel {
  modelId: string;
  turns: number;
  avgTotalMs: number;
  medianFirstStatusMs: number;
  medianTtftMs: number;
  promptTokens: number | null;
  completionTokens: number | null;
  failedTurns: number;
}

export interface EvalTelemetryLiveTurn {
  traceId: string;
  turnId: string;
  sessionId: string;
  phase: string;
  agent: string;
  operation: string;
  promptPreview: string;
  activeTool: string;
  activeSubtask: string;
  activeModel: string;
  elapsedMs: number;
  activeModelElapsedMs: number | null;
  lastEventAgeMs: number;
  modelCallCount: number;
  toolCallCount: number;
}

export interface EvalTelemetryTurn {
  traceId: string;
  turnId: string;
  sessionId: string;
  promptPreview: string;
  status: string;
  route: string;
  modelName: string;
  usageSource: string;
  finishedAt: string;
  totalMs: number;
  queueWaitMs: number;
  planningMs: number | null;
  firstStatusMs: number | null;
  firstVisibleTokenMs: number | null;
  modelCallCount: number;
  toolCallCount: number;
  promptTokens: number | null;
  completionTokens: number | null;
}

export interface EvalRagRetrievalRow {
  timestamp: string;
  queryPreview: string;
  category: string;
  chunksReturned: number;
  candidateCount: number;
  indexSize: number;
  topScore: number;
  embedLatencyMs: number;
  indexLatencyMs: number;
  rankLatencyMs: number;
  totalLatencyMs: number;
  status: string;
  error: string;
}

export interface EvalRagTelemetry {
  enabled: boolean;
  capturedAt: string;
  error: string;
  recentWindow: number;
  retrievals: number;
  zeroResultRetrievals: number;
  failedRetrievals: number;
  zeroResultRatePct: number;
  medianTotalMs: number;
  p95TotalMs: number;
  medianEmbedMs: number;
  p95EmbedMs: number;
  medianIndexMs: number;
  p95IndexMs: number;
  medianRankMs: number;
  p95RankMs: number;
  avgChunksReturned: number;
  avgTopScore: number;
  indexEvents: number;
  failedIndexEvents: number;
  storedFacts: number;
  deletedFacts: number;
  rebuiltIndexes: number;
  recentRetrievals: EvalRagRetrievalRow[];
}

export interface EvalTelemetryBucket {
  label: string;
  start: string;
  end: string;
  turns: number;
  completed: number;
  failed: number;
  cancelled: number;
  avgTotalMs: number;
  p95TotalMs: number;
  avgTtftMs: number;
  avgQueueMs: number;
  promptTokens: number;
  completionTokens: number;
  modelCalls: number;
  toolCalls: number;
  ragRetrievals: number;
  errorRatePct: number;
}

export interface EvalDaemonStatus {
  name: string;
  state: string;
  detail: string;
  active: boolean;
}

export interface EvalSystemMetrics {
  capturedAt: string;
  uptimeSeconds: number;
  goVersion: string;
  numCpu: number;
  goroutines: number;
  heapAllocMb: number;
  heapInuseMb: number;
  heapSysMb: number;
  stackInuseMb: number;
  gcCount: number;
  gcPauseMs: number;
  processRssMb: number;
  activeTurns: number;
  queuePendingInteractive: number;
  queuePendingAutonomous: number;
  queueActive: number;
  queueRejectedTotal: number;
  daemonsActive: number;
  daemonsTotal: number;
  telemetryDir: string;
  daemons: EvalDaemonStatus[];
}

export interface EvalEgressMetrics {
  storageLocation: string;
  recentTurns: number;
  localInferenceTurns: number;
  cloudInferenceTurns: number;
  unknownInferenceTurns: number;
  localStorageCloudInferenceTurns: number;
  cloudPromptTokens: number | null;
  cloudCompletionTokens: number | null;
  localPromptTokens: number | null;
  localCompletionTokens: number | null;
}

export interface EvalTelemetryStorage {
  fileCount: number;
  totalBytes: number;
  activeBytes: number;
  rotations: number;
  droppedLines: number;
  sinkErrors: number;
  maxFileBytes: number;
  maxFiles: number;
}

export interface EvalTelemetry {
  enabled: boolean;
  capturedAt: string;
  error?: string;
  recentTurns: number;
  completedTurns: number;
  failedTurns: number;
  cancelledTurns: number;
  successRatePct: number;
  avgTotalMs: number;
  p99TotalMs: number;
  avgTtftMs: number;
  turnsPerMinute: number;
  errorsPerMinute: number;
  tokensPerMinute: number;
  liveTurnCount: number;
  medianQueueWaitMs: number;
  p95QueueWaitMs: number;
  medianPlanningMs: number;
  p95PlanningMs: number;
  medianFirstStatusMs: number;
  p95FirstStatusMs: number;
  medianTtftMs: number;
  p95TtftMs: number;
  medianTotalMs: number;
  p95TotalMs: number;
  avgModelCalls: number;
  avgToolCalls: number;
  totalPromptTokens: number | null;
  totalCompletionTokens: number | null;
  tokenTurnCount: number;
  providerUsageTurns: number;
  unavailableUsageTurns: number;
  models: EvalTelemetryModel[];
  liveTurns: EvalTelemetryLiveTurn[];
  recent: EvalTelemetryTurn[];
  series: EvalTelemetryBucket[];
  system: EvalSystemMetrics | null;
  rag: EvalRagTelemetry | null;
  egress: EvalEgressMetrics | null;
  storage: EvalTelemetryStorage | null;
  operations: EvalLiveOperations | null;
}

export interface EvalOperationStat {
  name: string;
  operation: string;
  count: number;
  errors: number;
  cancelled: number;
  active: number;
  totalDurationMs: number;
  avgDurationMs: number;
  p95DurationMs: number;
  lastDurationMs: number;
  lastStatus: string;
  lastAt?: string;
  requestsPerMinute: number;
  bytes: number;
}

export interface EvalOperationCategory {
  key: string;
  count: number;
  errors: number;
  cancelled: number;
  active: number;
  totalDurationMs: number;
  avgDurationMs: number;
  p95DurationMs: number;
  lastDurationMs: number;
  lastStatus: string;
  lastAt?: string;
  requestsPerMinute: number;
  bytes: number;
  operations: EvalOperationStat[];
}

export interface EvalPipelineCategory {
  count: number;
  errors: number;
  durationMs: number;
}

export interface EvalPipelineSnapshot {
  traceId: string;
  turnId: string;
  sessionId: string;
  route: string;
  status: string;
  finishedAt: string;
  totalMs: number;
  queueWaitMs: number;
  planningMs: number;
  executionMs: number;
  firstStatusMs: number;
  ttftMs: number;
  categories: Record<string, EvalPipelineCategory>;
}

export interface EvalPipelineSummary {
  count: number;
  completed: number;
  failed: number;
  cancelled: number;
  avgTotalMs: number;
  p95TotalMs: number;
  avgCategoryCounts: Record<string, number>;
  avgCategoryMs: Record<string, number>;
  recent: EvalPipelineSnapshot[];
}

export interface EvalLiveOperations {
  scope: string;
  capturedAt: string;
  categories: Record<string, EvalOperationCategory>;
  pipelines: EvalPipelineSummary;
}
