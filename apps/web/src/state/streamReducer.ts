import {
  mapAuthInfoToRequirement,
  mapFailedCalls,
  mapHelperId,
  mapHITLPromptToApproval,
  mapPlanToPlanSteps,
  mapPlanStepStatus,
  mapSpecificHelperId,
} from '../api/mappers';
import type { OutboundEventDto, TurnSnapshotDto } from '../api/stream';
import { userMessageForCode } from '../api/errors';
import { formatAuthAccountLabel, isAutoGoogleAccount } from '../lib/auth';
import {
  getMessageApprovals,
  hasPendingApproval,
  type ApprovalRequest,
  type AuthRequirement,
  type ChatMessage,
  type ChatSession,
  type PlanStepStatus,
} from '../types/chat';
import {
  findTurnMessageIndex,
  hasPendingTurnMessages,
  isPendingTurnMessage,
  markTurnRunning,
  promoteNextQueuedTurn,
  updateResolvedTurnMessage,
  withTurnAssistantMessage,
} from './turnMessages';

export function applyStreamEventToSessions(
  sessions: ChatSession[],
  eventName: string,
  payload: unknown
): ChatSession[] {
  if (!payload || typeof payload !== 'object') return sessions;

  if (eventName === 'snapshot') {
    return applySnapshot(sessions, payload as TurnSnapshotDto);
  }

  const ev = payload as OutboundEventDto;
  if (!ev.session_id) return sessions;

  return sessions.map((session) => {
    if (session.id !== ev.session_id) return session;
    return applyOutboundEventToSession(session, eventName, ev);
  });
}

function applySnapshot(
  sessions: ChatSession[],
  snap: TurnSnapshotDto
): ChatSession[] {
  if (!snap.session_id) return sessions;

  return sessions.map((session) => {
    if (session.id !== snap.session_id) return session;
    const isInFlight =
      snap.phase === 'PLANNING' ||
      snap.phase === 'EXECUTING' ||
      snap.phase === 'WAITING_APPROVAL';
    const failedCalls = mapFailedCalls(snap.failed_calls);
    const retryable = Boolean(snap.retryable) || Boolean(failedCalls?.length);
    let updated = session;

    if (isInFlight || snap.pending_hitl || snap.pending_auth) {
      updated = withTurnAssistantMessage(
        session,
        snap.trace_id,
        (msg) => {
          const specificHelper = mapSpecificHelperId(snap.active_agent);
          const next: ChatMessage = {
            ...msg,
            helper:
              msg.helper && msg.helper !== 'auto'
                ? msg.helper
                : specificHelper ?? msg.helper ?? mapHelperId(snap.active_agent),
          };
          if (snap.thoughts_buffer && !next.thoughts) {
            next.thoughts = snap.thoughts_buffer;
          }
          if (snap.answer_buffer && !next.content) {
            next.content = snap.answer_buffer;
          }
          if (snap.plan && (!next.planSteps || next.planSteps.length === 0)) {
            next.planSteps = mapPlanToPlanSteps(snap.plan);
          }
          let updatedMessage = next;
          if (snap.pending_hitl && getMessageApprovals(updatedMessage).length === 0) {
            const approval = mapHITLPromptToApproval(
              snap.pending_hitl,
              snap.session_id,
              snap.active_agent
            );
            updatedMessage = appendUniqueApproval(updatedMessage, approval);
          }
          if (snap.pending_auth) {
            const pendingAuth = {
              ...mapAuthInfoToRequirement(snap.pending_auth, snap.session_id),
              status: 'pending' as const,
            };
            if (
              !updatedMessage.auth ||
              updatedMessage.auth.id !== pendingAuth.id ||
              updatedMessage.auth.status !== 'pending'
            ) {
              updatedMessage = { ...updatedMessage, auth: pendingAuth };
            }
          }
          return updatedMessage;
        },
        { initialStatus: 'running' }
      );
    }

    const pending = hasPendingTurnMessages(updated.messages);
    const nextInFlight = isInFlight || pending;
    return {
      ...updated,
      status: snap.pending_hitl
        ? 'needs_approval'
        : nextInFlight
          ? 'active'
          : updated.status,
      inFlight: nextInFlight,
      inFlightSince: nextInFlight
        ? session.inFlight && session.inFlightSince
          ? session.inFlightSince
          : Date.now()
        : undefined,
      retryable: nextInFlight ? false : retryable,
      failedCalls: nextInFlight
        ? undefined
        : retryable
          ? failedCalls ?? updated.failedCalls
          : undefined,
    };
  });
}

function applyOutboundEventToSession(
  session: ChatSession,
  eventName: string,
  ev: OutboundEventDto
): ChatSession {
  switch (eventName) {
    case 'PLAN_CREATED': {
      const steps = mapPlanToPlanSteps(ev.plan);
      return withTurnAssistantMessage(session, ev.trace_id, (msg) => ({
        ...msg,
        helper: msg.helper ?? mapHelperId(ev.agent_name),
        planSteps: steps,
      }));
    }

    case 'SUBTASK_START':
    case 'SUBTASK_PROGRESS':
    case 'SUBTASK_COMPLETE':
    case 'SUBTASK_FAILED':
      return applySubtaskEvent(session, eventName, ev);

    case 'TOOL_CALL':
    case 'TOOL_RESULT':
      return applyToolEvent(session, eventName, ev);

    case 'THOUGHT_CHUNK':
    case 'THOUGHT_COMPLETE':
      return applyThoughtEvent(session, eventName, ev);

    case 'STATUS_UPDATE':
    case 'PHASE_CHANGE':
    case 'PLAN_DIAGNOSTIC':
    case 'SYSTEM_LOG':
    case 'AGENT_STATUS_CHANGED':
      return applyStatusEvent(session, eventName, ev);

    case 'TOKEN_CHUNK':
      return applyTokenChunk(session, ev);

    case 'HITL_REQUEST':
      return applyHITLRequest(session, ev);

    case 'AUTH_REQUIRED':
    case 'AUTH_SUCCESS':
    case 'AUTH_FAILED':
      return applyAuthEvent(session, eventName, ev);

    case 'TURN_COMPLETE':
      return applyTurnComplete(session, ev);

    case 'TURN_ERROR':
      return applyTurnError(session, ev);

    case 'TURN_CANCELLED':
      return applyTurnCancelled(session, ev);

    default:
      return session;
  }
}

function applySubtaskEvent(
  session: ChatSession,
  eventName: string,
  ev: OutboundEventDto
): ChatSession {
  if (!ev.subtask) return session;
  const targetId = ev.subtask.subtask_id;
  const nextStatus: PlanStepStatus =
    eventName === 'SUBTASK_COMPLETE'
      ? 'done'
      : eventName === 'SUBTASK_FAILED'
        ? 'declined'
        : mapPlanStepStatus(ev.subtask.status || 'RUNNING');

  const failureDetail = ev.subtask?.error_code
    ? userMessageForCode(ev.subtask.error_code)
    : ev.subtask?.error;
  return withTurnAssistantMessage(session, ev.trace_id, (msg) => ({
    ...msg,
    planSteps: msg.planSteps?.map((step) =>
      step.id === targetId
        ? {
            ...step,
            status: nextStatus,
            detail: failureDetail || step.detail,
          }
        : step
    ),
  }));
}

function applyToolEvent(
  session: ChatSession,
  eventName: string,
  ev: OutboundEventDto
): ChatSession {
  if (eventName === 'TOOL_CALL') {
    const toolName = ev.tool_call?.tool_name;
    if (!toolName) return session;
    const accountArg = ev.tool_call?.arguments?.account;
    const waitingForAccount =
      toolName === 'google_auth_login' &&
      typeof accountArg === 'string' &&
      !isAutoGoogleAccount(accountArg);
    const toolDetail = waitingForAccount
      ? `Waiting for Google verification · ${accountArg.trim()}`
      : `Running ${toolName}…`;
    return withTurnAssistantMessage(session, ev.trace_id, (msg) => ({
      ...msg,
      statusNote: toolDetail,
      planSteps: msg.planSteps?.map((step) =>
        step.status === 'running'
          ? { ...step, detail: toolDetail }
          : step
      ),
    }));
  }

  const toolName = ev.tool_result?.tool_name;
  if (!toolName) return session;
  const toolFailureNote = ev.tool_result?.is_error
    ? `${toolName} failed${ev.error_code ? `: ${userMessageForCode(ev.error_code)}` : ''}`
    : `${toolName} finished`;
  return withTurnAssistantMessage(session, ev.trace_id, (msg) => ({
    ...msg,
    statusNote: toolFailureNote,
    planSteps: msg.planSteps?.map((step) =>
      step.status === 'running'
        ? {
            ...step,
            detail: toolFailureNote,
          }
        : step
    ),
  }));
}

function applyThoughtEvent(
  session: ChatSession,
  eventName: string,
  ev: OutboundEventDto
): ChatSession {
  if (eventName === 'THOUGHT_COMPLETE') {
    return withTurnAssistantMessage(session, ev.trace_id, (msg) => ({
      ...msg,
      thoughts: ev.text_delta && !msg.thoughts ? ev.text_delta : msg.thoughts,
      statusNote: undefined,
    }));
  }
  const delta = ev.text_delta ?? '';
  if (!delta) return session;
  return withTurnAssistantMessage(session, ev.trace_id, (msg) => ({
    ...msg,
    thoughts: (msg.thoughts ?? '') + delta,
    statusNote: 'Thinking…',
  }));
}

function applyStatusEvent(
  session: ChatSession,
  eventName: string,
  ev: OutboundEventDto
): ChatSession {
  const note =
    ev.status_msg ||
    (ev.phase ? `Phase: ${ev.phase.toLowerCase().replace(/_/g, ' ')}` : '');

  const marked = markTurnRunning(session, ev.trace_id);
  const updated = note
    ? withTurnAssistantMessage(marked, ev.trace_id, (msg) => ({
        ...msg,
        statusNote: note,
      }))
    : marked;

  if (eventName === 'PHASE_CHANGE') {
    if (ev.phase === 'WAITING_APPROVAL') {
      return {
        ...updated,
        status: 'needs_approval',
        inFlight: true,
        inFlightSince: session.inFlightSince,
        retryable: false,
        updatedAtLabel: 'Just now',
      };
    }
    if (ev.phase === 'EXECUTING' || ev.phase === 'PLANNING') {
      const running = markTurnRunning(updated, ev.trace_id);
      return {
        ...running,
        status: 'active',
        inFlight: true,
        inFlightSince: session.inFlightSince ?? Date.now(),
        retryable: false,
        failedCalls: undefined,
        updatedAtLabel: 'Just now',
      };
    }
    if (ev.phase === 'CANCELLED' || ev.phase === 'FAILED') {
      const pending = hasPendingTurnMessages(updated.messages);
      return {
        ...updated,
        status: 'active',
        inFlight: pending,
        inFlightSince: pending ? session.inFlightSince : undefined,
        retryable: !pending,
        failedCalls: mapFailedCalls(ev.failed_calls) ?? updated.failedCalls,
        updatedAtLabel: 'Just now',
      };
    }
    if (ev.phase === 'COMPLETED') {
      const pending = hasPendingTurnMessages(updated.messages);
      return {
        ...updated,
        inFlight: pending,
        inFlightSince: pending ? session.inFlightSince : undefined,
        updatedAtLabel: 'Just now',
      };
    }
  }
  return updated;
}

function applyTokenChunk(session: ChatSession, ev: OutboundEventDto): ChatSession {
  const delta = ev.text_delta ?? '';
  if (!delta) return session;

  const incomingAgent = (ev.agent_name ?? '').trim().toLowerCase();
  const specificHelper = mapSpecificHelperId(ev.agent_name);

  const next = withTurnAssistantMessage(session, ev.trace_id, (msg) => {
    const isSummarizerTransition =
      incomingAgent === 'summarizer' &&
      Boolean(msg.streamingAgent) &&
      msg.streamingAgent !== 'summarizer';
    const nextContent = isSummarizerTransition ? delta : msg.content + delta;
    const nextHelper =
      msg.helper && msg.helper !== 'auto'
        ? msg.helper
        : specificHelper ?? msg.helper ?? 'auto';

    return {
      ...msg,
      helper: nextHelper,
      streamingAgent: incomingAgent || msg.streamingAgent,
      statusNote: undefined,
      content: nextContent,
    };
  });
  const running = markTurnRunning(next, ev.trace_id);
  const targetIndex = ev.trace_id
    ? findTurnMessageIndex(running.messages, ev.trace_id)
    : -1;
  const target =
    targetIndex >= 0
      ? running.messages[targetIndex]
      : [...running.messages].reverse().find(isPendingTurnMessage);
  return {
    ...running,
    preview: target?.content || running.preview,
    updatedAtLabel: 'Just now',
    updatedAtIso: ev.timestamp || new Date().toISOString(),
  };
}

function applyHITLRequest(
  session: ChatSession,
  ev: OutboundEventDto
): ChatSession {
  if (!ev.hitl) return session;
  const approval = mapHITLPromptToApproval(
    ev.hitl,
    ev.session_id,
    ev.agent_name
  );
  const next = withTurnAssistantMessage(session, ev.trace_id, (msg) => {
    const withApproval = appendUniqueApproval(msg, approval);
    return {
      ...withApproval,
      statusNote: `Waiting for approval: ${ev.hitl!.tool_name}`,
      planSteps: msg.planSteps?.map((step) =>
        step.status === 'running' ? { ...step, status: 'waiting_approval' } : step
      ),
    };
  });
  return {
    ...next,
    status: 'needs_approval',
    inFlight: true,
    inFlightSince: undefined,
    updatedAtLabel: 'Just now',
  };
}

function applyAuthEvent(
  session: ChatSession,
  eventName: string,
  ev: OutboundEventDto
): ChatSession {
  if (!ev.auth) return session;
  const status: AuthRequirement['status'] =
    eventName === 'AUTH_SUCCESS' ? 'success' : eventName === 'AUTH_FAILED' ? 'failed' : 'pending';
  const auth: AuthRequirement = {
    ...mapAuthInfoToRequirement(ev.auth, ev.session_id),
    status,
  };
  const label = formatAuthAccountLabel(auth);
  const statusNote =
    status === 'pending'
      ? `Waiting for Google verification · ${label}`
      : status === 'success'
        ? `Google verification complete · ${label}`
        : `Google verification failed · ${label}`;

  const next = withTurnAssistantMessage(session, ev.trace_id, (msg) => ({
    ...msg,
    auth,
    statusNote,
  }));
  return {
    ...next,
    updatedAtLabel: 'Just now',
    updatedAtIso: ev.timestamp || new Date().toISOString(),
  };
}

function applyTurnComplete(
  session: ChatSession,
  ev: OutboundEventDto
): ChatSession {
  const resolved = updateResolvedTurnMessage(session, ev.trace_id, (msg) => {
    const hasPending = hasPendingApproval(msg);
    return {
      ...msg,
      turnStatus: 'completed',
      streamingAgent: undefined,
      statusNote: undefined,
      content: msg.content.trim() ? msg.content : ev.text_delta ?? msg.content,
      planSteps: msg.planSteps?.map((step) =>
        step.status === 'running' ||
        (!hasPending && step.status === 'waiting_approval')
          ? { ...step, status: 'done' }
          : step
      ),
    };
  });
  if (!resolved) return session;

  const next = promoteNextQueuedTurn(resolved.session);
  const pending = hasPendingTurnMessages(next.messages);
  const completedMessage = next.messages[resolved.index];
  const failedCalls = mapFailedCalls(ev.failed_calls);
  const retryable = Boolean(ev.retryable) || Boolean(failedCalls?.length);
  return {
    ...next,
    status: next.messages.some(hasPendingApproval)
      ? 'needs_approval'
      : pending
        ? 'active'
        : 'completed',
    inFlight: pending,
    inFlightSince: pending
      ? session.inFlight && session.inFlightSince
        ? session.inFlightSince
        : Date.now()
      : undefined,
    retryable: pending ? false : retryable,
    failedCalls: pending ? undefined : failedCalls,
    preview: completedMessage?.content || next.preview,
    updatedAtLabel: 'Just now',
    updatedAtIso: ev.timestamp || new Date().toISOString(),
  };
}

function applyTurnError(
  session: ChatSession,
  ev: OutboundEventDto
): ChatSession {
  const errMsg = userMessageForCode(ev.error_code);
  const resolved = updateResolvedTurnMessage(session, ev.trace_id, (msg) => ({
    ...msg,
    turnStatus: 'error',
    streamingAgent: undefined,
    statusNote: undefined,
    content: msg.content.trim()
      ? `${msg.content}\n\nError: ${errMsg}`
      : `Error: ${errMsg}`,
    planSteps: msg.planSteps?.map((step) =>
      step.status === 'running' || step.status === 'waiting_approval'
        ? { ...step, status: 'declined' }
        : step
    ),
  }));
  if (!resolved) return session;

  const next = promoteNextQueuedTurn(resolved.session);
  const pending = hasPendingTurnMessages(next.messages);
  return {
    ...next,
    status: 'active',
    inFlight: pending,
    inFlightSince: pending
      ? session.inFlight && session.inFlightSince
        ? session.inFlightSince
        : Date.now()
      : undefined,
    retryable: pending ? false : true,
    failedCalls: pending ? undefined : mapFailedCalls(ev.failed_calls),
    updatedAtLabel: 'Just now',
  };
}

function applyTurnCancelled(
  session: ChatSession,
  ev: OutboundEventDto
): ChatSession {
  const note = ev.status_msg || 'Turn cancelled.';
  const pending = session.messages.filter(isPendingTurnMessage);
  if (pending.length === 0) return session;

  const messages = session.messages.map((msg) =>
    isPendingTurnMessage(msg)
      ? {
          ...msg,
          turnStatus: 'cancelled' as const,
          streamingAgent: undefined,
          statusNote: note,
          planSteps: msg.planSteps?.map((step) =>
            step.status === 'running' || step.status === 'waiting_approval'
              ? { ...step, status: 'pending' as const }
              : step
          ),
        }
      : msg
  );
  return {
    ...session,
    messages,
    status: 'active',
    inFlight: false,
    inFlightSince: undefined,
    retryable: true,
    failedCalls: mapFailedCalls(ev.failed_calls),
    updatedAtLabel: 'Just now',
    updatedAtIso: ev.timestamp || new Date().toISOString(),
  };
}

function appendUniqueApproval(
  msg: ChatMessage,
  approval: ApprovalRequest
): ChatMessage {
  const existing = getMessageApprovals(msg);
  const idx = existing.findIndex((item) => item.id === approval.id);
  const nextApprovals =
    idx >= 0
      ? existing.map((item, i) => (i === idx ? approval : item))
      : [...existing, approval];
  return {
    ...msg,
    approval,
    approvals: nextApprovals,
  };
}
