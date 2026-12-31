import type { HelperId } from '../types/agent';
import type { ChatMessage, ChatSession, TurnStatus } from '../types/chat';

export function isPendingTurnMessage(message: ChatMessage): boolean {
  return (
    message.role === 'assistant' &&
    (message.turnStatus === 'queued' || message.turnStatus === 'running')
  );
}

export function hasPendingTurnMessages(messages: ChatMessage[]): boolean {
  return messages.some(isPendingTurnMessage);
}

export function findTurnMessageIndex(
  messages: ChatMessage[],
  traceId: string
): number {
  return messages.findIndex(
    (message) => message.role === 'assistant' && message.turnTraceId === traceId
  );
}

function findOldestPendingIndex(messages: ChatMessage[]): number {
  return messages.findIndex(isPendingTurnMessage);
}

function findUnconfirmedPendingIndex(messages: ChatMessage[]): number {
  return messages.findIndex(
    (message) => isPendingTurnMessage(message) && message.turnTraceConfirmed !== true
  );
}

export function createAssistantPlaceholder(
  traceId: string | undefined,
  helper: HelperId | undefined,
  status: TurnStatus
): ChatMessage {
  return {
    id: traceId ? `stream-${traceId}` : `stream-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    role: 'assistant',
    content: '',
    timestamp: 'Just now',
    helper: helper ?? 'auto',
    turnTraceId: traceId,
    turnTraceConfirmed: Boolean(traceId),
    turnStatus: status,
  };
}

export interface TurnMessageUpdateOptions {
  createOnMissing?: boolean;
  initialStatus?: TurnStatus;
  initialHelper?: HelperId;
}

export function withTurnAssistantMessage(
  session: ChatSession,
  traceId: string | undefined,
  updater: (message: ChatMessage) => ChatMessage,
  options: TurnMessageUpdateOptions = {}
): ChatSession {
  const messages = [...session.messages];
  let index = traceId ? findTurnMessageIndex(messages, traceId) : -1;

  if (index < 0 && traceId) {
    index = findUnconfirmedPendingIndex(messages);
  }
  if (index < 0 && !traceId) {
    index = findOldestPendingIndex(messages);
  }

  if (index < 0) {
    if (options.createOnMissing === false) return session;
    const placeholder = createAssistantPlaceholder(
      traceId,
      options.initialHelper,
      options.initialStatus ?? 'running'
    );
    messages.push(updater(placeholder));
    return { ...session, messages };
  }

  const base = traceId
    ? { ...messages[index], turnTraceId: traceId, turnTraceConfirmed: true }
    : messages[index];
  messages[index] = updater(base);
  return { ...session, messages };
}

export interface ResolvedTurnMessage {
  session: ChatSession;
  index: number;
  traceId?: string;
}

export function updateResolvedTurnMessage(
  session: ChatSession,
  traceId: string | undefined,
  updater: (message: ChatMessage) => ChatMessage
): ResolvedTurnMessage | null {
  const messages = [...session.messages];
  let index = traceId ? findTurnMessageIndex(messages, traceId) : -1;

  if (index < 0 && traceId) {
    index = findUnconfirmedPendingIndex(messages);
  }
  if (index < 0 && !traceId) {
    index = findOldestPendingIndex(messages);
  }
  if (index < 0) return null;

  const base = traceId
    ? { ...messages[index], turnTraceId: traceId, turnTraceConfirmed: true }
    : messages[index];
  messages[index] = updater(base);
  return {
    session: { ...session, messages },
    index,
    traceId: traceId ?? messages[index].turnTraceId,
  };
}

export function markTurnRunning(
  session: ChatSession,
  traceId: string | undefined
): ChatSession {
  const messages = [...session.messages];
  let index = traceId ? findTurnMessageIndex(messages, traceId) : -1;
  if (index < 0) index = findOldestPendingIndex(messages);
  if (index < 0) return session;

  const message = messages[index];
  if (message.turnStatus !== 'queued') return session;
  if (messages.slice(0, index).some(isPendingTurnMessage)) return session;

  messages[index] = { ...message, turnStatus: 'running', statusNote: undefined };
  return { ...session, messages };
}

export function promoteNextQueuedTurn(session: ChatSession): ChatSession {
  const messages = [...session.messages];
  const index = messages.findIndex(
    (message) => message.role === 'assistant' && message.turnStatus === 'queued'
  );
  if (index < 0) return session;

  messages[index] = {
    ...messages[index],
    turnStatus: 'running',
    statusNote: undefined,
  };
  return { ...session, messages };
}
