import type { AgentAppearanceSettings } from '../../types/agent';

const APPEARANCE_STORAGE_KEY = 'me2_agent_appearance';

export function loadStoredAgentAppearance(
  fallback: AgentAppearanceSettings
): AgentAppearanceSettings {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AgentAppearanceSettings>;
    return {
      ...fallback,
      ...parsed,
      perHelper: {
        ...fallback.perHelper,
        ...(parsed.perHelper ?? {}),
      },
      mascotDesigns: Array.isArray(parsed.mascotDesigns)
        ? parsed.mascotDesigns
        : fallback.mascotDesigns,
      agentAssignments:
        parsed.agentAssignments && typeof parsed.agentAssignments === 'object'
          ? parsed.agentAssignments
          : fallback.agentAssignments,
    };
  } catch {
    return fallback;
  }
}

export function saveStoredAgentAppearance(next: AgentAppearanceSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredAgentAppearance(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(APPEARANCE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
