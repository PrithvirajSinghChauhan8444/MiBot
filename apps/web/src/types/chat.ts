import type { HelperId } from './agent';

export type PlanStepStatus = 'done' | 'running' | 'waiting_approval' | 'pending' | 'declined';

export interface PlanStep {
  id: string;
  label: string;
  helper: HelperId;
  status: PlanStepStatus;
  detail?: string;
}

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type ApprovalStatus = 'pending' | 'approved' | 'declined';

export interface ApprovalRequest {
  id: string;
  sessionId: string;
  actionTitle: string;
  toolName: string;
  helper: HelperId;
  risk: RiskLevel;
  summary: string;
  details: { label: string; value: string }[];
  status: ApprovalStatus;
  createdAt: string;
  requiresSecret?: boolean;
  secretPrompt?: string;
}

export type AuthStatus = 'pending' | 'success' | 'failed';

export interface AuthRequirement {
  id: string;
  sessionId: string;
  provider: string;
  account: string;
  resolvedEmail?: string;
  authUrl?: string;
  port?: number;
  status: AuthStatus;
  message?: string;
}

export interface MessageAttachment {
  id: string;
  name: string;
  kind: 'email_draft' | 'document' | 'calendar' | 'web_snapshot' | 'folder';
  meta: string;
}

export interface ComposerAttachment {
  id: string;
  filename: string;
  file?: File;
  previewUrl?: string;
  mimeType?: string;
  kind?: 'image' | 'video' | 'audio' | 'file';
}

export type TurnStatus = 'queued' | 'running' | 'completed' | 'error' | 'cancelled';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  helper?: HelperId;
  turnTraceId?: string;
  turnTraceConfirmed?: boolean;
  turnStatus?: TurnStatus;
  streamingAgent?: string;
  thoughts?: string;
  statusNote?: string;
  planSteps?: PlanStep[];
  approval?: ApprovalRequest;
  approvals?: ApprovalRequest[];
  auth?: AuthRequirement;
  attachments?: MessageAttachment[];
  followUpSuggestions?: string[];
}

export function getMessageApprovals(msg: ChatMessage): ApprovalRequest[] {
  if (msg.approvals && msg.approvals.length > 0) {
    return msg.approvals;
  }
  return msg.approval ? [msg.approval] : [];
}

export function hasPendingApproval(msg: ChatMessage): boolean {
  return getMessageApprovals(msg).some((a) => a.status === 'pending');
}

export type SessionFilterTab = 'all' | 'active' | 'needs_approval' | 'archived';

export interface FailedCallSummary {
  id: string;
  kind: string;
  name: string;
  error?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  preview: string;
  updatedAtLabel: string;
  updatedAtIso: string;
  status: 'active' | 'needs_approval' | 'completed' | 'archived';
  pendingApprovals?: number;
  messageCount?: number;
  pinned?: boolean;
  inFlight?: boolean;
  inFlightSince?: number;
  retryable?: boolean;
  failedCalls?: FailedCallSummary[];
  helpers: HelperId[];
  messages: ChatMessage[];
  previewCard?: {
    title: string;
    subtitle: string;
    tag: string;
    tone: 'warm' | 'cool' | 'sage';
  };
}
