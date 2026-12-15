import { apiRequest } from './client';

export interface HitlSubmitInput {
  requestId: string;
  sessionId: string;
  approved: boolean;
  userFeedback?: string;
  secret?: string;
}

export async function submitHitlDecision(input: HitlSubmitInput): Promise<void> {
  await apiRequest('/api/hitl', {
    method: 'POST',
    body: {
      request_id: input.requestId,
      session_id: input.sessionId,
      approved: input.approved,
      user_feedback: input.userFeedback,
      ...(input.secret ? { secret: input.secret } : {}),
    },
  });
}
