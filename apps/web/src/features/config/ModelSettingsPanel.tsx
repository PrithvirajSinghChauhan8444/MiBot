import React from 'react';
import { Cpu, Lock, Sparkles } from 'lucide-react';
import { USE_MOCKS } from '../../api/client';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { Switch } from '../../components/ui/Switch';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import { MODEL_OPTIONS } from '../../data/mockConfig';
import { useWorkspace } from '../../state/WorkspaceContext';
import {
  buildModelChoices,
  pickPreferredLocalModel,
  resolveSelectedModelId,
} from './modelSelection';

const THINKING_BUDGET_PRESETS = [
  { value: 512, label: 'Light (512)' },
  { value: 1024, label: 'Balanced (1024)' },
  { value: 2048, label: 'Deep (2048)' },
  { value: 4096, label: 'Max (4096)' },
];

export const ModelSettingsPanel: React.FC = () => {
  const { config, availableModels, helpers, updateConfig, setHelperModel } =
    useWorkspace();

  const modelChoices = USE_MOCKS
    ? MODEL_OPTIONS
    : buildModelChoices(availableModels, MODEL_OPTIONS);

  const selectedDefaultId = resolveSelectedModelId(config.defaultModel, modelChoices);

  const handleToggleOllama = (checked: boolean) => {
    if (!checked) {
      updateConfig({ useLocalOllama: false });
      return;
    }
    const alreadyOllama = selectedDefaultId.toLowerCase().startsWith('ollama:');
    const preferredLocal = alreadyOllama
      ? selectedDefaultId
      : pickPreferredLocalModel(modelChoices, config.ollamaModel);
    updateConfig(
      preferredLocal
        ? { useLocalOllama: true, defaultModel: preferredLocal }
        : { useLocalOllama: true }
    );
  };

  return (
    <div className="space-y-5">
      <Card className="bg-[#181818]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)]">
              <Lock className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-[#F5F5F5]">
                  Private Local Mode (Ollama)
                </h3>
                <Badge tone={config.useLocalOllama ? 'emerald' : 'neutral'}>
                  {config.useLocalOllama ? 'Offline Active' : 'Cloud + Local'}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-[#C4C4C4]">
                Run Me2 locally on your machine with zero external model calls.
              </p>
            </div>
          </div>

          <Switch
            checked={config.useLocalOllama}
            onChange={handleToggleOllama}
            label="Toggle private local Ollama mode"
          />
        </div>
      </Card>

      <Card className="bg-[#181818]">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-[#C4C4C4]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-[#F5F5F5]">
            Default Everyday Model
          </h3>
        </div>
        <p className="mt-1 text-xs text-[#C4C4C4]">
          Used for general chats and planning when a helper does not have a specific override.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {modelChoices.map((opt) => {
            const selected = selectedDefaultId === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  updateConfig({
                    defaultModel: opt.id,
                    useLocalOllama: opt.isLocal,
                  })
                }
                className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                  selected
                    ? 'border-[var(--route-accent)] bg-[#161616]'
                    : 'border-[#333333] bg-[#181818] hover:border-[#4A4A4A]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-[#F5F5F5]">
                    {opt.label}
                  </span>
                  <Badge tone={opt.isLocal ? 'emerald' : 'neutral'}>
                    {opt.provider}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-[#A2A2A2]">{opt.speedNote}</p>
              </button>
            );
          })}
        </div>
      </Card>

      <Card className="bg-[#181818]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#C4C4C4]" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-[#F5F5F5]">
                Reasoning / Thinking Budget
              </h3>
            </div>
            <p className="mt-1 text-xs text-[#C4C4C4]">
              Token budget allocated for internal planning before replying.
            </p>
          </div>
          <span className="rounded-lg border border-[#333333] bg-[#161616] px-2.5 py-1 font-mono text-xs tabular-nums text-[#F5F5F5]">
            {config.thinkingBudget} tokens
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {THINKING_BUDGET_PRESETS.map((preset) => {
            const active = config.thinkingBudget === preset.value;
            return (
              <button
                key={preset.value}
                type="button"
                onClick={() => updateConfig({ thinkingBudget: preset.value })}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--route-accent)] bg-[var(--route-accent)] text-white'
                    : 'border-[#333333] bg-[#161616] text-[#C4C4C4] hover:border-[#4A4A4A] hover:text-[#F5F5F5]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {config.fallbackModels.length > 0 && (
          <div className="mt-4 border-t border-[#222222] pt-3">
            <div className="text-xs font-medium text-[#C4C4C4]">
              Automatic quota fallback order
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {config.fallbackModels.map((modelId) => (
                <Badge key={modelId} tone="neutral">
                  <span className="font-mono">{modelId}</span>
                </Badge>
              ))}
            </div>
          </div>
        )}
      </Card>

      <Card className="bg-[#181818]">
        <h3 className="text-sm font-semibold text-[#F5F5F5]">
          Per-Helper Model Overrides
        </h3>
        <p className="mt-1 text-xs text-[#C4C4C4]">
          Optionally assign faster or heavier models to specific helpers.
        </p>

        <div className="mt-4 divide-y divide-[#222222]">
          {helpers.map((helper) => {
            const rawModel = config.helperModels[helper.id] ?? helper.model;
            const resolvedHelperModel = resolveSelectedModelId(rawModel, modelChoices);
            return (
              <div
                key={helper.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="flex items-center gap-2.5">
                  <HelperAvatar helperId={helper.id} size="sm" />
                  <div>
                    <div className="text-xs font-semibold text-[#F5F5F5]">
                      {helper.name}
                    </div>
                    <div className="text-xs text-[#A2A2A2]">{helper.tagline}</div>
                  </div>
                </div>

                <select
                  aria-label={`Model for ${helper.name}`}
                  value={resolvedHelperModel}
                  onChange={(e) => setHelperModel(helper.id, e.target.value)}
                  className="h-8 rounded-xl border border-[#333333] bg-[#161616] px-2.5 font-mono text-xs text-[#F5F5F5] focus:border-[#555555] focus:outline-none"
                >
                  {!modelChoices.some((opt) => opt.id === resolvedHelperModel) && (
                    <option value={resolvedHelperModel}>{resolvedHelperModel}</option>
                  )}
                  {modelChoices.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.id}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
};
