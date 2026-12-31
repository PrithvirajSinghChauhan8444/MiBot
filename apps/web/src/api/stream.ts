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
  error_code?: string;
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
  error_code?: string;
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

export interface BackendAuthInfo {
  provider: string;
  account: string;
  resolved_email?: string;
  auth_url?: string;
  port?: number;
  status: string;
  message?: string;
}

export interface BackendFailedCallInfo {
  call_id?: string;
  kind: string;
  name: string;
  tool_name?: string;
  subtask_id?: string;
  error?: string;
  error_code?: string;
  timestamp?: string;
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
  auth?: BackendAuthInfo;
  error?: string;
  error_code?: string;
  retryable?: boolean;
  failed_calls?: BackendFailedCallInfo[];
  tool_call?: BackendToolCallInfo;
  tool_result?: BackendToolResultInfo;
  plan?: BackendPlanInfo;
  subtask?: BackendSubtaskEventInfo;
}

export interface TurnSnapshotDto {
  session_id: string;
  turn_id: string;
  trace_id?: string;
  phase: string;
  active_agent: string;
  plan?: BackendPlanInfo;
  subtasks?: BackendSubtaskInfo[];
  pending_hitl?: BackendHITLPrompt;
  pending_auth?: BackendAuthInfo;
  failed_calls?: BackendFailedCallInfo[];
  retryable?: boolean;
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
  'AUTH_REQUIRED',
  'AUTH_SUCCESS',
  'AUTH_FAILED',
  'STATUS_UPDATE',
  'SYSTEM_LOG',
  'CONFIG_CHANGED',
  'AGENT_STATUS_CHANGED',
  'TURN_COMPLETE',
  'TURN_ERROR',
  'TURN_CANCELLED',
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
  let controller: AbortController | undefined;

  const connect = async () => {
    if (closed) return;
    options.onStatusChange?.(retryDelayMs > 1000 ? 'reconnecting' : 'connecting');
    const params = new URLSearchParams();
    if (options.sessionId) {
      params.set('session_id', options.sessionId);
    }
    const query = params.toString();
    const url = buildApiUrl(query ? `/api/stream?${query}` : '/api/stream');
    controller = new AbortController();
    try {
      const headers = new Headers();
      const token = options.token ?? getAuthToken();
      if (token) headers.set('Authorization', `Bearer ${token}`);
      const response = await fetch(url, {
        headers,
        credentials: 'include',
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        throw new Error(`Stream request failed: HTTP ${response.status}`);
      }
      retryDelayMs = 1000;
      options.onStatusChange?.('connected');
      await consumeEventStream(response.body, controller.signal, options);
    } catch {
      if (closed || controller.signal.aborted) return;
      options.onStatusChange?.('reconnecting');
      const delay = retryDelayMs;
      retryDelayMs = Math.min(retryDelayMs * 2, 15000);
      retryTimer = window.setTimeout(connect, delay);
    }
  };

  connect();

  return () => {
    closed = true;
    if (retryTimer !== undefined) {
      window.clearTimeout(retryTimer);
    }
    controller?.abort();
    options.onStatusChange?.('offline');
  };
}

async function consumeEventStream(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  options: SessionStreamOptions
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (!signal.aborted) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() ?? '';
    for (const frame of frames) dispatchEventFrame(frame, options);
  }
}

function dispatchEventFrame(frame: string, options: SessionStreamOptions): void {
  let eventName = 'message';
  const data: string[] = [];
  for (const line of frame.split(/\r?\n/)) {
    if (line.startsWith('event:')) eventName = line.slice(6).trim();
    if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
  }
  if (!STREAM_EVENT_NAMES.includes(eventName as (typeof STREAM_EVENT_NAMES)[number])) {
    return;
  }
  try {
    options.onEvent(eventName, JSON.parse(data.join('\n')) as unknown);
  } catch {
    // Ignore malformed SSE payload frames without breaking the stream.
  }
}
