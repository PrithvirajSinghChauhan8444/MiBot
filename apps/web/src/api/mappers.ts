import type { HelperId, SpecialistHelper } from '../types/agent';
import type {
  ApprovalRequest,
  AuthRequirement,
  ChatMessage,
  ChatSession,
  FailedCallSummary,
  MessageAttachment,
  PlanStep,
  PlanStepStatus,
} from '../types/chat';
import type {
  BackendAuthInfo,
  BackendFailedCallInfo,
  BackendHITLPrompt,
  BackendPlanInfo,
  BackendSubtaskInfo,
  TurnSnapshotDto,
} from './stream';
import { userMessageForCode } from './errors.ts';

export interface BackendSessionInfo {
  session_id: string;
  user_id?: string;
  channel?: string;
  title: string;
  status: string;
  active_agent: string;
  summary?: string;
  last_turn_id?: string;
  message_count?: number;
  has_in_flight_turn?: boolean;
  pending_approvals?: number;
  pinned?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface BackendSessionMessage {
  id?: number;
  session_id: string;
  turn_id: string;
  role: string;
  agent_name: string;
  content: string;
  tool_calls_json?: string;
  attachments_json?: string;
  created_at?: string;
}

export interface BackendPendingCheckpoint {
  request_id: string;
  session_id: string;
  target_agent: string;
  pending_tool_name: string;
  pending_tool_args: string;
  is_live_in_memory: boolean;
  created_at: string;
}

export interface BackendSessionDetail {
  session: BackendSessionInfo;
  history: BackendSessionMessage[];
  working_state?: {
    active_goal?: string;
    metadata?: Record<string, string>;
  };
  pending_checkpoints?: BackendPendingCheckpoint[];
  snapshot?: TurnSnapshotDto;
}

export interface BackendAgentStatusInfo {
  identifier: string;
  display_name: string;
  enabled: boolean;
  is_core: boolean;
  assigned_model: string;
  model_override?: string;
  capabilities?: string[];
  declared_tools?: string[];
}

const KNOWN_HELPERS: HelperId[] = [
  'auto',
  'productivity',
  'research',
  'browser',
  'system',
  'memory',
  'curiosity',
  'github',
  'computer_use',
  'telegram_personal',
  'config',
  'summarizer',
];

export function mapSpecificHelperId(raw?: string): HelperId | undefined {
  const lower = (raw ?? '').trim().toLowerCase().replace(/agent$/i, '');
  if (lower === 'manager' || lower === 'orchestrator' || lower === '' || lower === 'auto') {
    return undefined;
  }
  return KNOWN_HELPERS.find((id) => id === lower);
}

export function mapHelperId(raw?: string): HelperId {
  return mapSpecificHelperId(raw) ?? 'auto';
}

export function formatRelativeTimeLabel(iso?: string): string {
  if (!iso) return 'Just now';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Just now';

  const diffMs = Date.now() - date.getTime();
  if (diffMs < 60_000) return 'Just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function mapPlanStepStatus(raw?: string): PlanStepStatus {
  switch ((raw ?? '').toUpperCase()) {
    case 'COMPLETED':
    case 'DONE':
      return 'done';
    case 'IN_PROGRESS':
    case 'RUNNING':
      return 'running';
    case 'WAITING_APPROVAL':
      return 'waiting_approval';
    case 'FAILED':
    case 'DECLINED':
      return 'declined';
    default:
      return 'pending';
  }
}

export function mapSubtaskToPlanStep(subtask: BackendSubtaskInfo): PlanStep {
  const detail = subtask.error_code
    ? userMessageForCode(subtask.error_code)
    : subtask.error || undefined;
  return {
    id: subtask.id,
    label: subtask.description,
    helper: mapHelperId(subtask.assigned_worker),
    status: mapPlanStepStatus(subtask.status),
    detail,
  };
}

export function mapPlanToPlanSteps(plan?: BackendPlanInfo): PlanStep[] {
  if (!plan?.subtasks) return [];
  return plan.subtasks.map(mapSubtaskToPlanStep);
}

export function mapFailedCalls(
  calls?: BackendFailedCallInfo[]
): FailedCallSummary[] | undefined {
  if (!calls || calls.length === 0) return undefined;
  return calls.map((call, idx) => ({
    id: call.call_id || call.subtask_id || `${call.kind || 'call'}-${idx}`,
    kind: call.kind || 'call',
    name: call.name || call.tool_name || 'Failed step',
    error: call.error_code ? userMessageForCode(call.error_code) : call.error,
  }));
}

export function mapHITLPromptToApproval(
  hitl: BackendHITLPrompt,
  sessionId: string,
  agentName?: string
): ApprovalRequest {
  const details: { label: string; value: string }[] = [
    { label: 'Tool', value: hitl.tool_name },
  ];
  if (hitl.arguments_json) {
    details.push({ label: 'Arguments', value: hitl.arguments_json });
  }
  return {
    id: hitl.request_id,
    sessionId,
    actionTitle: `Approve ${hitl.tool_name}`,
    toolName: hitl.tool_name,
    helper: mapHelperId(agentName),
    risk: 'HIGH',
    summary: hitl.reason || `Execution of ${hitl.tool_name} requires confirmation.`,
    details,
    status: 'pending',
    createdAt: 'Just now',
    requiresSecret: Boolean(hitl.requires_secret),
    secretPrompt: hitl.secret_prompt,
  };
}

export function mapAuthInfoToRequirement(
  info: BackendAuthInfo,
  sessionId: string
): AuthRequirement {
  const status =
    info.status === 'success' ? 'success' : info.status === 'failed' ? 'failed' : 'pending';
  return {
    id: `auth-${info.provider}-${info.resolved_email || info.account || 'auto'}`,
    sessionId,
    provider: info.provider || 'google',
    account: info.account || '',
    resolvedEmail: info.resolved_email,
    authUrl: info.auth_url,
    port: info.port,
    status,
    message: info.message,
  };
}

export function mapCheckpointToApproval(
  cp: BackendPendingCheckpoint
): ApprovalRequest {
  return {
    id: cp.request_id,
    sessionId: cp.session_id,
    actionTitle: `Approve ${cp.pending_tool_name}`,
    toolName: cp.pending_tool_name,
    helper: mapHelperId(cp.target_agent),
    risk: 'HIGH',
    summary: `Pending approval for ${cp.pending_tool_name}`,
    details: cp.pending_tool_args
      ? [{ label: 'Arguments', value: cp.pending_tool_args }]
      : [],
    status: 'pending',
    createdAt: formatRelativeTimeLabel(cp.created_at),
  };
}

function parseMessageAttachments(
  rawJson?: string,
  msgKey?: string
): MessageAttachment[] | undefined {
  if (!rawJson || !rawJson.trim()) return undefined;
  try {
    const parsed = JSON.parse(rawJson) as Array<{
      filename?: string;
      path?: string;
      mime_type?: string;
      url?: string;
    }>;
    if (!Array.isArray(parsed) || parsed.length === 0) return undefined;
    const mapped: MessageAttachment[] = [];
    parsed.forEach((item, idx) => {
      const pathTail = item.path ? item.path.split(/[\\/]/).pop() : '';
      const name = (item.filename || pathTail || item.url || '').trim();
      if (!name) return;
      const mime = (item.mime_type || '').trim();
      mapped.push({
        id: `${msgKey || 'att'}-${idx}`,
        name,
        kind: item.url ? 'web_snapshot' : 'document',
        meta: mime || 'Attached file',
      });
    });
    return mapped.length > 0 ? mapped : undefined;
  } catch {
    return undefined;
  }
}

export function mapSessionMessages(
  messages: BackendSessionMessage[],
  pendingCheckpoints?: BackendPendingCheckpoint[]
): ChatMessage[] {
  const mapped: ChatMessage[] = messages.map((msg, idx) => {
    const id = msg.id ? `msg-${msg.id}` : `msg-${msg.turn_id}-${idx}`;
    return {
      id,
      role: msg.role === 'user' ? 'user' : 'assistant',
      content: msg.content,
      timestamp: formatRelativeTimeLabel(msg.created_at),
      helper: msg.role === 'user' ? undefined : mapHelperId(msg.agent_name),
      attachments: parseMessageAttachments(msg.attachments_json, id),
    };
  });

  if (pendingCheckpoints && pendingCheckpoints.length > 0) {
    for (const cp of pendingCheckpoints) {
      mapped.push({
        id: `hitl-${cp.request_id}`,
        role: 'assistant',
        content: `Waiting for your confirmation to run ${cp.pending_tool_name}.`,
        timestamp: formatRelativeTimeLabel(cp.created_at),
        helper: mapHelperId(cp.target_agent),
        approval: mapCheckpointToApproval(cp),
      });
    }
  }

  return mapped;
}

export function mapSessionInfoToChatSession(
  info: BackendSessionInfo,
  detail?: BackendSessionDetail
): ChatSession {
  const pendingCount =
    detail?.pending_checkpoints?.length ?? info.pending_approvals ?? 0;
  const hasCompletedActivity = Boolean(
    info.last_turn_id ||
      (info.message_count ?? 0) > 0 ||
      (detail?.history?.length ?? 0) > 0
  );
  const status = resolveSessionStatus(
    info.status,
    pendingCount,
    info.has_in_flight_turn,
    hasCompletedActivity
  );
  const messages = detail
    ? mapSessionMessages(detail.history, detail.pending_checkpoints)
    : [];
  const lastAssistant = [...messages]
    .reverse()
    .find((m) => m.role === 'assistant' && m.content.trim());
  const pinned =
    detail?.working_state?.metadata?.pinned === 'true' || Boolean(info.pinned);

  const helperSet = new Set<HelperId>([mapHelperId(info.active_agent)]);
  for (const m of messages) {
    if (m.helper) helperSet.add(m.helper);
  }

  return {
    id: info.session_id,
    title: info.title || 'New conversation',
    preview: info.summary || lastAssistant?.content || 'Conversation ready',
    updatedAtLabel: formatRelativeTimeLabel(info.updated_at || info.created_at),
    updatedAtIso: info.updated_at || info.created_at || new Date().toISOString(),
    pendingApprovals: pendingCount,
    messageCount: detail ? detail.history.length : (info.message_count ?? 0),
    status,
    pinned,
    inFlight: Boolean(info.has_in_flight_turn),
    helpers: Array.from(helperSet),
    messages,
  };
}

function resolveSessionStatus(
  rawStatus: string,
  pendingApprovals: number,
  inFlight?: boolean,
  hasCompletedActivity?: boolean
): ChatSession['status'] {
  if (rawStatus === 'archived') return 'archived';
  if (pendingApprovals > 0) return 'needs_approval';
  if (inFlight) return 'active';
  if (hasCompletedActivity) return 'completed';
  return 'active';
}

export function mergeCatalogWithFallbackHelpers(
  agents: BackendAgentStatusInfo[],
  defaults: SpecialistHelper[]
): SpecialistHelper[] {
  const byId = new Map<string, BackendAgentStatusInfo>();
  for (const ag of agents) {
    byId.set(ag.identifier.toLowerCase(), ag);
  }

  return defaults.map((helper) => {
    const key = helper.id === 'auto' ? 'manager' : helper.id;
    const live = byId.get(key);
    if (!live) return helper;
    const liveName = live.display_name?.trim();
    return {
      ...helper,
      ...(liveName ? { name: liveName, shortLabel: liveName } : {}),
      enabled: live.enabled,
      model: live.model_override || live.assigned_model || helper.model,
    };
  });
}
