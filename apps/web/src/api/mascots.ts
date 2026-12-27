import { apiRequest } from './client';
import type { MascotDesign } from '../types/agent';

export interface BackendMascotsState {
  designs: MascotDesign[];
  assignments: Record<string, string>;
}

export async function fetchMascotsConfig(): Promise<BackendMascotsState> {
  const res = await apiRequest<Partial<BackendMascotsState>>('/api/mascots');
  return {
    designs: Array.isArray(res.designs) ? res.designs : [],
    assignments: res.assignments && typeof res.assignments === 'object' ? res.assignments : {},
  };
}

export async function saveMascotsConfig(
  payload: BackendMascotsState
): Promise<BackendMascotsState> {
  const res = await apiRequest<Partial<BackendMascotsState>>('/api/mascots', {
    method: 'PUT',
    body: {
      designs: payload.designs.map((d) => ({
        id: d.id,
        name: d.name,
        descriptor: d.descriptor ?? '',
        shape: d.shape,
        color: d.color,
        eyes: d.eyes,
      })),
      assignments: payload.assignments,
    },
  });
  return {
    designs: Array.isArray(res.designs) ? res.designs : [],
    assignments: res.assignments && typeof res.assignments === 'object' ? res.assignments : {},
  };
}
