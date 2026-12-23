import type { ModelProviderOption } from '../../types/config';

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
  if (availableModels.length === 0) return fallbackChoices;
  return availableModels.map((id) => {
    const isLocal = id.toLowerCase().startsWith('ollama:');
    return {
      id,
      label: formatModelDisplayLabel(id),
      provider: formatProviderLabel(id),
      isLocal,
      speedNote: isLocal ? 'Local Ollama model' : 'Configured cloud model',
    };
  });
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

function formatProviderLabel(id: string): ModelProviderOption['provider'] {
  const prefix = id.split(':')[0]?.toLowerCase() ?? '';
  if (prefix === 'ollama') return 'Local (Ollama)';
  if (prefix === 'anthropic') return 'Anthropic';
  if (prefix === 'openai') return 'OpenAI';
  return 'Google';
}

function formatModelDisplayLabel(id: string): string {
  const rawName = stripProviderPrefix(id);
  return rawName || id;
}
