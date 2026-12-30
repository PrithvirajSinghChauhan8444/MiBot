import { apiRequest } from './client';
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
        name: 'Telegram MCP',
        description:
          'Let Chatty read your personal Telegram chats and save reply drafts for manual review.',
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

export async function getTelegramSetupStatus(): Promise<TelegramSetupStatus> {
  return apiRequest<TelegramSetupStatus>('/api/integrations/telegram/setup');
}

export async function installTelegramMCPServer(): Promise<TelegramSetupStatus> {
  return apiRequest<TelegramSetupStatus>('/api/integrations/telegram/setup/install', {
    method: 'POST',
  });
}

export async function saveTelegramCredentials(
  apiId: string,
  apiHash: string
): Promise<TelegramSetupStatus> {
  return apiRequest<TelegramSetupStatus>('/api/integrations/telegram/setup/credentials', {
    method: 'POST',
    body: { api_id: apiId, api_hash: apiHash },
  });
}

export async function saveTelegramSessionString(
  sessionString: string
): Promise<TelegramSetupStatus> {
  return apiRequest<TelegramSetupStatus>('/api/integrations/telegram/setup/session', {
    method: 'POST',
    body: { session_string: sessionString },
  });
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
  return apiRequest<TelegramLoginVerifyResponse>(
    '/api/integrations/telegram/setup/login/verify',
    {
      method: 'POST',
      body: { login_id: loginId, code, password },
    }
  );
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
