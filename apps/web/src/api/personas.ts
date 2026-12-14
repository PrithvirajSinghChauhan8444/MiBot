import { apiRequest } from './client';

export interface PersonaInfoDto {
  id: string;
  name: string;
  description?: string;
  active: boolean;
}

export interface PersonasListResponse {
  active_persona: string;
  personas: PersonaInfoDto[];
}

export async function listPersonas(): Promise<PersonasListResponse> {
  return apiRequest<PersonasListResponse>('/api/personas');
}

export async function setActivePersona(
  persona: string
): Promise<{ active_persona: string; persona: PersonaInfoDto }> {
  return apiRequest('/api/persona', {
    method: 'POST',
    body: { persona },
  });
}
