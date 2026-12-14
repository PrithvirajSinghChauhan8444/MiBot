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
  return (res.servers ?? []).map((srv) => ({
    id: srv.id,
    name: formatServerName(srv.name || srv.id),
    description: srv.restart_required
      ? `Command: ${srv.command} (restart backend to apply)`
      : `Command: ${srv.command || 'configured'}`,
    category: inferMcpCategory(srv.id),
    enabled: srv.enabled,
    runtimeLabel: srv.restart_required ? 'Restart required' : srv.command || 'MCP',
    samplePrompt: `Use ${srv.id} integration`,
  }));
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
