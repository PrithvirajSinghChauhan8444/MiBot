import { buildApiUrl, getAuthToken } from './client';

export type StreamConnectionStatus =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'offline';

export interface BackendSubtaskInfo {
  id: string;
  description: string;
  assigned_worker: string;
  depends_on?: string[];
  status: string;
  output?: string;
  error?: string;
}

export interface BackendPlanInfo {
  plan_id?: string;
  primary_goal: string;
  subtasks: BackendSubtaskInfo[];
}

export interface BackendSubtaskEventInfo {
  subtask_id: string;
  worker: string;
  description: string;
  status: string;
  output?: string;
  error?: string;
}

export interface BackendHITLPrompt {
  request_id: string;
  tool_name: string;
  reason: string;
  arguments_json: string;
  available_choices?: string[];
  requires_secret?: boolean;
  secret_prompt?: string;
}

export interface BackendToolCallInfo {
  call_id: string;
  tool_name: string;
  arguments?: Record<string, unknown>;
}

export interface BackendToolResultInfo {
  call_id: string;
  tool_name?: string;
  output?: string;
  is_error: boolean;
}

export interface OutboundEventDto {
  session_id: string;
  turn_id?: string;
  trace_id: string;
  type: string;
  phase?: string;
  timestamp: string;
  agent_name: string;
  text_delta?: string;
  status_msg?: string;
  hitl?: BackendHITLPrompt;
  error?: string;
  tool_call?: BackendToolCallInfo;
  tool_result?: BackendToolResultInfo;
  plan?: BackendPlanInfo;
  subtask?: BackendSubtaskEventInfo;
}

export interface TurnSnapshotDto {
  session_id: string;
  turn_id: string;
  phase: string;
  active_agent: string;
  plan?: BackendPlanInfo;
  subtasks?: BackendSubtaskInfo[];
  pending_hitl?: BackendHITLPrompt;
  thoughts_buffer?: string;
  answer_buffer?: string;
}

const STREAM_EVENT_NAMES = [
  'snapshot',
  'PHASE_CHANGE',
  'PLAN_CREATED',
  'PLAN_DIAGNOSTIC',
  'SUBTASK_START',
  'SUBTASK_PROGRESS',
  'SUBTASK_COMPLETE',
  'SUBTASK_FAILED',
  'TOOL_CALL',
  'TOOL_RESULT',
  'THOUGHT_CHUNK',
  'THOUGHT_COMPLETE',
  'TOKEN_CHUNK',
  'HITL_REQUEST',
  'STATUS_UPDATE',
  'SYSTEM_LOG',
  'AGENT_STATUS_CHANGED',
  'TURN_COMPLETE',
  'TURN_ERROR',
] as const;

export interface SessionStreamOptions {
  sessionId?: string;
  token?: string;
  onEvent: (eventName: string, payload: unknown) => void;
  onStatusChange?: (status: StreamConnectionStatus) => void;
}

export function createSessionStream(options: SessionStreamOptions): () => void {
  let closed = false;
  let retryDelayMs = 1000;
  let retryTimer: number | undefined;
  let source: EventSource | null = null;

  const connect = () => {
    if (closed) return;
    options.onStatusChange?.(retryDelayMs > 1000 ? 'reconnecting' : 'connecting');

    const params = new URLSearchParams();
    if (options.sessionId) {
      params.set('session_id', options.sessionId);
    }
    const authToken = options.token ?? getAuthToken();
    if (authToken) {
      params.set('token', authToken);
    }
    const query = params.toString();
    const url = buildApiUrl(query ? `/api/stream?${query}` : '/api/stream');

    const es = new EventSource(url, { withCredentials: true });
    source = es;

    es.onopen = () => {
      retryDelayMs = 1000;
      options.onStatusChange?.('connected');
    };

    for (const eventName of STREAM_EVENT_NAMES) {
      es.addEventListener(eventName, (evt: MessageEvent) => {
        try {
          const parsed: unknown = JSON.parse(evt.data);
          options.onEvent(eventName, parsed);
        } catch {
          // Ignore malformed SSE payload frames without breaking stream
        }
      });
    }

    es.onerror = () => {
      es.close();
      if (closed) return;
      options.onStatusChange?.('reconnecting');
      const delay = retryDelayMs;
      retryDelayMs = Math.min(retryDelayMs * 2, 15000);
      retryTimer = window.setTimeout(connect, delay);
    };
  };

  connect();

  return () => {
    closed = true;
    if (retryTimer !== undefined) {
      window.clearTimeout(retryTimer);
    }
    source?.close();
    options.onStatusChange?.('offline');
  };
}
