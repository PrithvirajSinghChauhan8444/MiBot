import {
  mapHelperId,
  mapHITLPromptToApproval,
  mapPlanToPlanSteps,
  mapPlanStepStatus,
} from '../api/mappers';
import type { OutboundEventDto, TurnSnapshotDto } from '../api/stream';
import type { ChatMessage, ChatSession, PlanStepStatus } from '../types/chat';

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
    if (!isInFlight && !snap.pending_hitl) {
      return session;
    }

    const updated = withStreamingAssistantMessage(session, (msg) => {
      const next: ChatMessage = {
        ...msg,
        helper: mapHelperId(snap.active_agent),
      };
      if (snap.answer_buffer && !next.content) {
        next.content = snap.answer_buffer;
      }
      if (snap.plan && (!next.planSteps || next.planSteps.length === 0)) {
        next.planSteps = mapPlanToPlanSteps(snap.plan);
      }
      if (snap.pending_hitl && !next.approval) {
        next.approval = mapHITLPromptToApproval(
          snap.pending_hitl,
          snap.session_id,
          snap.active_agent
        );
      }
      return next;
    });

    return {
      ...updated,
      status: snap.pending_hitl ? 'needs_approval' : 'active',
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
      return withStreamingAssistantMessage(session, (msg) => ({
        ...msg,
        helper: msg.helper ?? mapHelperId(ev.agent_name),
        planSteps: steps,
      }));
    }

    case 'SUBTASK_START':
    case 'SUBTASK_PROGRESS':
    case 'SUBTASK_COMPLETE':
    case 'SUBTASK_FAILED': {
      if (!ev.subtask) return session;
      const targetId = ev.subtask.subtask_id;
      const nextStatus: PlanStepStatus =
        eventName === 'SUBTASK_COMPLETE'
          ? 'done'
          : eventName === 'SUBTASK_FAILED'
          ? 'declined'
          : mapPlanStepStatus(ev.subtask.status || 'RUNNING');
      return withStreamingAssistantMessage(session, (msg) => ({
        ...msg,
        planSteps: msg.planSteps?.map((step) =>
          step.id === targetId
            ? {
                ...step,
                status: nextStatus,
                detail: ev.subtask?.error || step.detail,
              }
            : step
        ),
      }));
    }

    case 'TOOL_CALL': {
      const toolName = ev.tool_call?.tool_name;
      if (!toolName) return session;
      return withStreamingAssistantMessage(session, (msg) => ({
        ...msg,
        planSteps: msg.planSteps?.map((step) =>
          step.status === 'running'
            ? { ...step, detail: `Running ${toolName}…` }
            : step
        ),
      }));
    }

    case 'TOOL_RESULT': {
      const toolName = ev.tool_result?.tool_name;
      if (!toolName) return session;
      return withStreamingAssistantMessage(session, (msg) => ({
        ...msg,
        planSteps: msg.planSteps?.map((step) =>
          step.status === 'running'
            ? {
                ...step,
                detail: ev.tool_result?.is_error
                  ? `${toolName} failed`
                  : `${toolName} finished`,
              }
            : step
        ),
      }));
    }

    case 'TOKEN_CHUNK': {
      const delta = ev.text_delta ?? '';
      if (!delta) return session;
      const next = withStreamingAssistantMessage(session, (msg) => ({
        ...msg,
        helper: mapHelperId(ev.agent_name) || msg.helper,
        content: msg.content + delta,
      }));
      const last = next.messages[next.messages.length - 1];
      return {
        ...next,
        preview: last?.content || next.preview,
        updatedAtLabel: 'Just now',
        updatedAtIso: ev.timestamp || new Date().toISOString(),
      };
    }

    case 'HITL_REQUEST': {
      if (!ev.hitl) return session;
      const approval = mapHITLPromptToApproval(
        ev.hitl,
        ev.session_id,
        ev.agent_name
      );
      const next = withStreamingAssistantMessage(session, (msg) => ({
        ...msg,
        approval,
        planSteps: msg.planSteps?.map((step) =>
          step.status === 'running' ? { ...step, status: 'waiting_approval' } : step
        ),
      }));
      return {
        ...next,
        status: 'needs_approval',
        updatedAtLabel: 'Just now',
      };
    }

    case 'TURN_COMPLETE': {
      const next = withStreamingAssistantMessage(session, (msg) => ({
        ...msg,
        content: msg.content.trim() ? msg.content : ev.text_delta ?? msg.content,
        planSteps: msg.planSteps?.map((step) =>
          step.status === 'running' ? { ...step, status: 'done' } : step
        ),
      }));
      const last = next.messages[next.messages.length - 1];
      return {
        ...next,
        status: next.messages.some((m) => m.approval?.status === 'pending')
          ? 'needs_approval'
          : 'completed',
        preview: last?.content || next.preview,
        updatedAtLabel: 'Just now',
        updatedAtIso: ev.timestamp || new Date().toISOString(),
      };
    }

    case 'TURN_ERROR': {
      const errMsg = ev.error || 'The turn encountered an unexpected error.';
      const next = withStreamingAssistantMessage(session, (msg) => ({
        ...msg,
        content: msg.content.trim()
          ? `${msg.content}\n\nError: ${errMsg}`
          : `Error: ${errMsg}`,
        planSteps: msg.planSteps?.map((step) =>
          step.status === 'running' ? { ...step, status: 'declined' } : step
        ),
      }));
      return {
        ...next,
        status: 'active',
        updatedAtLabel: 'Just now',
      };
    }

    default:
      return session;
  }
}

function withStreamingAssistantMessage(
  session: ChatSession,
  updater: (msg: ChatMessage) => ChatMessage
): ChatSession {
  const messages = [...session.messages];
  const lastIdx = messages.length - 1;
  if (lastIdx >= 0 && messages[lastIdx].role === 'assistant') {
    messages[lastIdx] = updater(messages[lastIdx]);
  } else {
    const placeholder: ChatMessage = {
      id: `stream-${Date.now()}`,
      role: 'assistant',
      content: '',
      timestamp: 'Just now',
      helper: 'auto',
    };
    messages.push(updater(placeholder));
  }
  return {
    ...session,
    messages,
  };
}
