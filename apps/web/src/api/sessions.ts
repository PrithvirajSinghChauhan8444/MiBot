import { apiRequest } from './client';
import type { BackendSessionDetail, BackendSessionInfo } from './mappers';
import type { SessionFilterTab } from '../types/chat';

export interface ListSessionsResponse {
  sessions: BackendSessionInfo[];
}

export interface TurnAcceptedResponse {
  status: string;
  session_id: string;
  trace_id: string;
}

export async function listSessions(params?: {
  tab?: SessionFilterTab;
  q?: string;
}): Promise<BackendSessionInfo[]> {
  const search = new URLSearchParams();
  if (params?.tab) search.set('tab', params.tab);
  if (params?.q?.trim()) search.set('q', params.q.trim());
  const qs = search.toString();
  const res = await apiRequest<ListSessionsResponse>(
    qs ? `/api/sessions?${qs}` : '/api/sessions'
  );
  return res.sessions ?? [];
}

export async function createSession(input?: {
  title?: string;
  activeAgent?: string;
}): Promise<BackendSessionInfo> {
  return apiRequest<BackendSessionInfo>('/api/sessions', {
    method: 'POST',
    body: {
      title: input?.title,
      active_agent: input?.activeAgent,
    },
  });
}

export async function getSession(sessionId: string): Promise<BackendSessionDetail> {
  return apiRequest<BackendSessionDetail>(
    `/api/sessions/${encodeURIComponent(sessionId)}`
  );
}

export async function patchSession(
  sessionId: string,
  patch: {
    title?: string;
    status?: string;
    active_agent?: string;
    pinned?: boolean;
  }
): Promise<BackendSessionInfo> {
  return apiRequest<BackendSessionInfo>(
    `/api/sessions/${encodeURIComponent(sessionId)}`,
    {
      method: 'PATCH',
      body: patch,
    }
  );
}

export async function deleteSession(sessionId: string): Promise<void> {
  await apiRequest(`/api/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
}

export async function submitTurn(input: {
  sessionId?: string;
  prompt: string;
  targetAgent?: string;
  attachments?: Array<{ filename?: string; path?: string; mime_type?: string }>;
}): Promise<TurnAcceptedResponse> {
  return apiRequest<TurnAcceptedResponse>('/api/turn', {
    method: 'POST',
    body: {
      session_id: input.sessionId,
      prompt: input.prompt,
      target_agent: input.targetAgent,
      attachments: input.attachments,
    },
  });
}
