import { ApiError, apiRequest } from './client';
import type { McpPlugin } from '../types/memory';

export interface BackendMcpServer {
  id: string;
  name: string;
  command: string;
  enabled: boolean;
  env_keys?: string[];
  restart_required?: boolean;
}

export async function listMcpServers(): Promise<McpPlugin[]> {
  const res = await apiRequest<{ servers: BackendMcpServer[] }>(
    '/api/integrations/mcp'
  );
  return (res.servers ?? []).map((srv) => {
    if (srv.id === 'telegram') {
      return {
        id: srv.id,
        name: 'Telegram Personal Account',
        description:
          'Lets Chatty access your personal Telegram account via telegram-mcp (separate from the Telegram bot gateway).',
        category: 'Media & Web' as const,
        enabled: srv.enabled,
        runtimeLabel: 'uv · telegram-mcp',
        samplePrompt:
          'Summarize my unread Telegram chats and draft replies for the important ones.',
      };
    }
    return {
      id: srv.id,
      name: formatServerName(srv.name || srv.id),
      description: srv.restart_required
        ? `Command: ${srv.command} (restart backend to apply)`
        : `Command: ${srv.command || 'configured'}`,
      category: inferMcpCategory(srv.id),
      enabled: srv.enabled,
      runtimeLabel: srv.restart_required ? 'Restart required' : srv.command || 'MCP',
      samplePrompt: `Use ${srv.id} integration`,
    };
  });
}

export async function toggleMcpServer(
  id: string,
  enabled: boolean
): Promise<BackendMcpServer> {
  return apiRequest<BackendMcpServer>(
    `/api/integrations/mcp/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: { enabled },
    }
  );
}

export interface TelegramSetupStatus {
  repo_url: string;
  repo_path: string;
  installed: boolean;
  synced: boolean;
  credentials_configured: boolean;
  session_configured: boolean;
  mcp_configured: boolean;
  mcp_enabled: boolean;
  mcp_tools_registered: boolean;
  git_available: boolean;
  uv_available: boolean;
  can_send: boolean;
  can_mark_read: boolean;
  ready: boolean;
}

export interface TelegramLoginStartResponse {
  login_id: string;
  hint: string;
}

export interface TelegramLoginVerifyResponse {
  needs_password?: boolean;
  login_id?: string;
  status?: TelegramSetupStatus;
  message?: string;
}

export interface TelegramInstallJob {
  id: string;
  running: boolean;
  phase: string;
  progress: number;
  message: string;
  logs: string[];
  error?: string;
  started_at?: string;
  finished_at?: string;
}

function normalizeTelegramSetupStatus(raw: TelegramSetupStatus): TelegramSetupStatus {
  // Older backends may not return the newer diagnostic booleans; assume ready
  // instead of blocking setup on missing fields.
  return {
    ...raw,
    git_available: raw.git_available !== false,
    uv_available: raw.uv_available !== false,
    mcp_tools_registered: raw.mcp_tools_registered !== false,
    can_send: raw.can_send === true,
    can_mark_read: raw.can_mark_read === true,
  };
}

export async function getTelegramSetupStatus(): Promise<TelegramSetupStatus> {
  const raw = await apiRequest<TelegramSetupStatus>('/api/integrations/telegram/setup');
  return normalizeTelegramSetupStatus(raw);
}

export async function installTelegramMCPServer(): Promise<TelegramSetupStatus> {
  const raw = await apiRequest<TelegramSetupStatus>('/api/integrations/telegram/setup/install', {
    method: 'POST',
  });
  return normalizeTelegramSetupStatus(raw);
}

export async function startTelegramInstall(): Promise<TelegramInstallJob> {
  try {
    return await apiRequest<TelegramInstallJob>(
      '/api/integrations/telegram/setup/install/start',
      {
        method: 'POST',
      }
    );
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      await installTelegramMCPServer();
      return {
        id: 'legacy-sync',
        running: false,
        phase: 'done',
        progress: 100,
        message: 'Server installed and synced',
        logs: ['Installation complete'],
      };
    }
    throw err;
  }
}

export async function getTelegramInstallJob(): Promise<TelegramInstallJob> {
  return apiRequest<TelegramInstallJob>('/api/integrations/telegram/setup/install/status');
}

export async function startTelegramCredentialAutomation(): Promise<TelegramInstallJob> {
  return apiRequest<TelegramInstallJob>(
    '/api/integrations/telegram/setup/credentials/playwright/start',
    {
      method: 'POST',
    }
  );
}

export async function getTelegramCredentialAutomation(): Promise<TelegramInstallJob> {
  return apiRequest<TelegramInstallJob>(
    '/api/integrations/telegram/setup/credentials/playwright/status'
  );
}

export async function cancelTelegramCredentialAutomation(): Promise<TelegramInstallJob> {
  return apiRequest<TelegramInstallJob>(
    '/api/integrations/telegram/setup/credentials/playwright/cancel',
    {
      method: 'POST',
    }
  );
}

export async function cancelTelegramInstall(): Promise<TelegramInstallJob> {
  try {
    return await apiRequest<TelegramInstallJob>(
      '/api/integrations/telegram/setup/install/cancel',
      {
        method: 'POST',
      }
    );
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return {
        id: 'legacy-cancel',
        running: false,
        phase: 'cancelled',
        progress: 0,
        message: 'Installation cancelled',
        logs: [],
      };
    }
    throw err;
  }
}

export async function updateTelegramPermissions(
  allowSend: boolean,
  allowMarkRead: boolean
): Promise<TelegramSetupStatus> {
  const raw = await apiRequest<TelegramSetupStatus>('/api/integrations/telegram/permissions', {
    method: 'PATCH',
    body: { allow_send: allowSend, allow_mark_read: allowMarkRead },
  });
  return normalizeTelegramSetupStatus(raw);
}

export async function saveTelegramCredentials(
  apiId: string,
  apiHash: string
): Promise<TelegramSetupStatus> {
  const raw = await apiRequest<TelegramSetupStatus>(
    '/api/integrations/telegram/setup/credentials',
    {
      method: 'POST',
      body: { api_id: apiId, api_hash: apiHash },
    }
  );
  return normalizeTelegramSetupStatus(raw);
}

export async function saveTelegramSessionString(
  sessionString: string
): Promise<TelegramSetupStatus> {
  const raw = await apiRequest<TelegramSetupStatus>('/api/integrations/telegram/setup/session', {
    method: 'POST',
    body: { session_string: sessionString },
  });
  return normalizeTelegramSetupStatus(raw);
}

export async function startTelegramLogin(
  phone: string
): Promise<TelegramLoginStartResponse> {
  return apiRequest<TelegramLoginStartResponse>(
    '/api/integrations/telegram/setup/login/start',
    {
      method: 'POST',
      body: { phone },
    }
  );
}

export async function verifyTelegramLogin(
  loginId: string,
  code: string,
  password: string
): Promise<TelegramLoginVerifyResponse> {
  const res = await apiRequest<TelegramLoginVerifyResponse>(
    '/api/integrations/telegram/setup/login/verify',
    {
      method: 'POST',
      body: { login_id: loginId, code, password },
    }
  );
  if (res.status) {
    res.status = normalizeTelegramSetupStatus(res.status);
  }
  return res;
}

function formatServerName(id: string): string {
  return id.charAt(0).toUpperCase() + id.slice(1);
}

function inferMcpCategory(id: string): McpPlugin['category'] {
  const lower = id.toLowerCase();
  if (lower.includes('youtube') || lower.includes('playwright') || lower.includes('fetch')) {
    return 'Media & Web';
  }
  if (lower.includes('excalidraw') || lower.includes('docs')) {
    return 'Visual & Docs';
  }
  return 'Developer & OS';
}
