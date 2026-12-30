import { apiRequest } from './client';
import type { HelperId } from '../types/agent';
import type { RiskLevel } from '../types/chat';
import type {
  ConnectedAccount,
  SafetyMode,
  SafetyPolicyRule,
} from '../types/config';

export interface BackendSystemConfig {
  user_name: string;
  user_handle: string;
  provider: string;
  default_model: string;
  active_model: string;
  fallback_models?: string[];
  thinking_budget?: number;
  timezone?: string;
  persona?: string;
  safety_mode: string;
  enable_mail_watcher: boolean;
  enable_scheduler?: boolean;
  use_local_ollama: boolean;
  helper_models?: Record<string, string>;
  available_models?: string[];
}

export interface BackendSafetyRule {
  tool_name: string;
  risk: string;
  require_approval: boolean;
  required_capability?: string;
}

export interface BackendSafetyConfig {
  safety_mode: string;
  rules: BackendSafetyRule[];
}

export interface BackendRedactedAccount {
  id: string;
  provider: string;
  label: string;
  identifier: string;
  status: string;
  configured: boolean;
  detail: string;
}

export async function getSystemConfig(): Promise<BackendSystemConfig> {
  return apiRequest<BackendSystemConfig>('/api/config');
}

export async function patchSystemConfig(
  patch: Partial<{
    user_name: string;
    user_handle: string;
    timezone: string;
    provider: string;
    default_model: string;
    active_model: string;
    thinking_budget: number;
    safety_mode: SafetyMode;
    enable_mail_watcher: boolean;
    use_local_ollama: boolean;
    helper_models: Record<string, string>;
  }>
): Promise<BackendSystemConfig> {
  return apiRequest<BackendSystemConfig>('/api/config', {
    method: 'PATCH',
    body: patch,
  });
}

export async function getSafetyConfig(): Promise<BackendSafetyConfig> {
  return apiRequest<BackendSafetyConfig>('/api/config/safety');
}

export async function patchSafetyConfig(patch: {
  safety_mode?: SafetyMode;
  tool_name?: string;
  require_approval?: boolean;
}): Promise<BackendSafetyConfig> {
  return apiRequest<BackendSafetyConfig>('/api/config/safety', {
    method: 'PATCH',
    body: patch,
  });
}

export async function getRedactedAccounts(): Promise<ConnectedAccount[]> {
  const res = await apiRequest<{ accounts: BackendRedactedAccount[] }>(
    '/api/config/accounts'
  );
  return (res.accounts ?? []).map((acct) => ({
    id: acct.id,
    provider: normalizeAccountProvider(acct.provider),
    label: acct.label,
    identifier: acct.identifier,
    status: normalizeAccountStatus(acct.status),
    lastSync: acct.detail || (acct.configured ? 'Configured' : 'Setup needed'),
  }));
}

const RISK_SORT_ORDER: Record<RiskLevel, number> = {
  HIGH: 0,
  MEDIUM: 1,
  LOW: 2,
};

export function mapBackendSafetyRules(
  rules: BackendSafetyRule[]
): SafetyPolicyRule[] {
  return rules
    .map((rule) => ({
      id: rule.tool_name,
      actionLabel: formatToolLabel(rule.tool_name),
      toolKey: rule.tool_name,
      category: inferCategory(rule.tool_name, rule.required_capability),
      risk: normalizeRisk(rule.risk),
      requireApproval: rule.require_approval,
      description: rule.required_capability
        ? `Capability scope: ${rule.required_capability}`
        : 'Tool safety gatekeeper policy',
    }))
    .sort((a, b) => {
      const rankDiff = RISK_SORT_ORDER[a.risk] - RISK_SORT_ORDER[b.risk];
      return rankDiff !== 0 ? rankDiff : a.toolKey.localeCompare(b.toolKey);
    });
}

export function mapHelperModelsFromBackend(
  raw?: Record<string, string>
): Partial<Record<HelperId, string>> {
  if (!raw) return {};
  const out: Partial<Record<HelperId, string>> = {};
  for (const [k, v] of Object.entries(raw)) {
    const key = (k === 'manager' ? 'auto' : k) as HelperId;
    out[key] = v;
  }
  return out;
}

export function normalizeSafetyMode(raw?: string): SafetyMode {
  if (raw === 'read_only' || raw === 'trusted') return raw;
  return 'supervised';
}

function normalizeRisk(raw?: string): RiskLevel {
  const upper = (raw ?? '').toUpperCase();
  if (upper === 'HIGH' || upper === 'MEDIUM') return upper;
  return 'LOW';
}

function inferCategory(
  toolName: string,
  cap?: string
): SafetyPolicyRule['category'] {
  const key = `${toolName} ${cap ?? ''}`.toLowerCase();
  if (key.includes('gmail') || key.includes('calendar') || key.includes('email')) {
    return 'Email & Calendar';
  }
  if (key.includes('fs_') || key.includes('drive') || key.includes('git')) {
    return 'Files & Folders';
  }
  if (key.includes('browser') || key.includes('net_') || key.includes('web')) {
    return 'Browser & Web';
  }
  return 'System & Apps';
}

function formatToolLabel(toolName: string): string {
  return toolName
    .split('_')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join(' ');
}

function normalizeAccountProvider(
  raw: string
): ConnectedAccount['provider'] {
  switch (raw) {
    case 'Gmail':
    case 'Google Calendar':
    case 'Google Classroom':
    case 'Telegram':
    case 'Local Workspace':
      return raw;
    default:
      return 'Local Workspace';
  }
}

function normalizeAccountStatus(raw: string): ConnectedAccount['status'] {
  if (raw === 'connected' || raw === 'paused') return raw;
  return 'setup_needed';
}
