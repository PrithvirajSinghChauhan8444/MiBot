import { apiRequest } from './client';

export async function forwardGoogleAuthCallback(input: {
  sessionId: string;
  input: string;
}): Promise<void> {
  await apiRequest('/api/workspace/auth/callback', {
    method: 'POST',
    body: {
      session_id: input.sessionId,
      input: input.input,
    },
  });
}
