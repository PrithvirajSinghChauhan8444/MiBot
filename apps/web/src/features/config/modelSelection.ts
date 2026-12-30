import type {
  ModelProviderGroup,
  ModelProviderId,
  ModelProviderOption,
} from '../../types/config';

const PROVIDER_LABELS: Record<ModelProviderId, ModelProviderOption['provider']> = {
  google: 'Google',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  opencode: 'OpenCode Go',
  ollama: 'Local (Ollama)',
};

const PROVIDER_ORDER: ModelProviderId[] = ['google', 'openai', 'anthropic', 'opencode', 'ollama'];

export function resolveSelectedModelId(
  currentModel: string,
  choices: Pick<ModelProviderOption, 'id'>[]
): string {
  const clean = currentModel.trim();
  if (!clean) return '';

  const exact = choices.find((c) => c.id === clean);
  if (exact) return exact.id;

  const normalized = stripProviderPrefix(clean).toLowerCase();
  const suffixMatch = choices.find(
    (c) => stripProviderPrefix(c.id).toLowerCase() === normalized
  );
  return suffixMatch ? suffixMatch.id : clean;
}

export function buildModelChoices(
  availableModels: string[],
  fallbackChoices: ModelProviderOption[]
): ModelProviderOption[] {
  const seen = new Map<string, ModelProviderOption>();

  for (const rawId of availableModels) {
    const id = normalizeModelId(rawId);
    if (!id || seen.has(id)) continue;
    seen.set(id, createModelOption(id));
  }

  for (const fallback of fallbackChoices) {
    const id = normalizeModelId(fallback.id);
    if (!id || seen.has(id)) continue;
    seen.set(id, {
      ...fallback,
      id,
      provider: formatProviderLabel(id),
      isLocal: getProviderIdFromModelId(id) === 'ollama',
    });
  }

  return Array.from(seen.values());
}

export function groupModelChoicesByProvider(
  choices: ModelProviderOption[]
): ModelProviderGroup[] {
  const buckets = new Map<ModelProviderId, ModelProviderOption[]>();
  for (const choice of choices) {
    const providerId = getProviderIdFromModelId(choice.id);
    const existing = buckets.get(providerId);
    if (existing) {
      existing.push(choice);
    } else {
      buckets.set(providerId, [choice]);
    }
  }

  const orderedIds = [
    ...PROVIDER_ORDER.filter((id) => buckets.has(id)),
    ...Array.from(buckets.keys()).filter((id) => !PROVIDER_ORDER.includes(id)),
  ];

  return orderedIds.map((id) => ({
    id,
    label: PROVIDER_LABELS[id] ?? 'Other',
    choices: buckets.get(id) ?? [],
  }));
}

export function getProviderIdFromModelId(modelId: string): ModelProviderId {
  const prefix = modelId.split(':')[0]?.trim().toLowerCase() ?? '';
  if (prefix === 'openai' || prefix === 'gpt') return 'openai';
  if (prefix === 'anthropic' || prefix === 'claude') return 'anthropic';
  if (prefix === 'opencode' || prefix === 'opencode-go' || prefix === 'opencode_go') return 'opencode';
  if (prefix === 'ollama') return 'ollama';
  return 'google';
}

export function formatProviderLabel(id: string): ModelProviderOption['provider'] {
  return PROVIDER_LABELS[getProviderIdFromModelId(id)];
}

export function normalizeModelId(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  if (clean.includes(':')) return clean;
  return `google:${clean}`;
}

export function pickPreferredLocalModel(
  choices: Pick<ModelProviderOption, 'id' | 'isLocal'>[],
  fallbackOllamaModel: string
): string | null {
  const firstLocal = choices.find((c) => c.isLocal);
  if (firstLocal) return firstLocal.id;
  return fallbackOllamaModel.trim().toLowerCase().startsWith('ollama:')
    ? fallbackOllamaModel.trim()
    : null;
}

export function stripProviderPrefix(modelId: string): string {
  const idx = modelId.indexOf(':');
  return idx === -1 ? modelId : modelId.slice(idx + 1);
}

function createModelOption(id: string): ModelProviderOption {
  const providerId = getProviderIdFromModelId(id);
  const isLocal = providerId === 'ollama';
  return {
    id,
    label: formatModelDisplayLabel(id),
    provider: formatProviderLabel(id),
    isLocal,
    speedNote: '',
  };
}

function formatModelDisplayLabel(id: string): string {
  const rawName = stripProviderPrefix(id);
  return rawName || id;
}
