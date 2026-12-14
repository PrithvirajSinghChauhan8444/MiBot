import { apiRequest } from './client';
import type { BackendAgentStatusInfo } from './mappers';

export interface SkillMetadataDto {
  name: string;
  description: string;
  source: string;
}

export interface HelpersCatalogResponse {
  total_agents: number;
  active_agents: number;
  disabled_agents: number;
  helpers: BackendAgentStatusInfo[];
  agents: Record<string, BackendAgentStatusInfo>;
  skills: SkillMetadataDto[];
}

export async function fetchHelpersCatalog(): Promise<HelpersCatalogResponse> {
  return apiRequest<HelpersCatalogResponse>('/api/helpers');
}
