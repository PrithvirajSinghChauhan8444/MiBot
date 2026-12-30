import type { HelperId } from './agent';

export type EvalCategory =
  | 'all'
  | 'planner'
  | 'workers'
  | 'safety'
  | 'memory'
  | 'tools'
  | 'observability'
  | 'simulation';

export type EvalCaseStatus = 'passed' | 'warning' | 'failed';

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
  avgLatencyMs: number;
  p95LatencyMs: number;
  lastRunLabel: string;
  running?: boolean;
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

export interface EvalTelemetry {
  enabled: boolean;
  capturedAt: string;
  error?: string;
  recentTurns: number;
  completedTurns: number;
  failedTurns: number;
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
  rag: EvalRagTelemetry | null;
}
