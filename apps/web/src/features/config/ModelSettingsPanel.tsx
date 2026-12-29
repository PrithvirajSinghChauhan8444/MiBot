import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Cpu, Lock, Sparkles } from 'lucide-react';
import { springOrInstant, SPRING_LAYOUT } from '../../lib/motion';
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
  const prefersReducedMotion = useReducedMotion();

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
      <Card className="bg-surface">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)]">
              <Lock className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-ink">
                  Private Local Mode (Ollama)
                </h3>
                <Badge tone={config.useLocalOllama ? 'emerald' : 'neutral'}>
                  {config.useLocalOllama ? 'Offline Active' : 'Cloud + Local'}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-ink-secondary">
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

      <Card className="bg-surface">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-ink">
            Default Everyday Model
          </h3>
        </div>
        <p className="mt-1 text-xs text-ink-secondary">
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
                className={`me2-pressable-soft rounded-xl border p-3 text-left cursor-pointer ${
                  selected
                    ? 'border-[var(--route-accent)] bg-surface-card'
                    : 'border-line bg-surface hover:border-line-strong'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-ink">
                    {opt.label}
                  </span>
                  <Badge tone={opt.isLocal ? 'emerald' : 'neutral'}>
                    {opt.provider}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-ink-muted">{opt.speedNote}</p>
              </button>
            );
          })}
        </div>
      </Card>

      <Card className="bg-surface">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-ink">
                Reasoning / Thinking Budget
              </h3>
            </div>
            <p className="mt-1 text-xs text-ink-secondary">
              Token budget allocated for internal planning before replying.
            </p>
          </div>
          <span className="rounded-lg border border-line bg-surface-card px-2.5 py-1 font-mono text-xs tabular-nums text-ink">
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
                className={`me2-pressable-soft relative isolate rounded-lg border px-3 py-1.5 text-xs font-medium tabular-nums cursor-pointer ${
                  active
                    ? 'border-transparent text-white'
                    : 'border-line bg-surface-card text-ink-secondary hover:border-line-strong hover:text-ink'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="me2-budget-preset-pill"
                    aria-hidden="true"
                    className="absolute inset-0 -z-10 rounded-lg bg-[var(--route-accent)]"
                    transition={springOrInstant(prefersReducedMotion, SPRING_LAYOUT)}
                  />
                )}
                <span className="relative z-10">{preset.label}</span>
              </button>
            );
          })}
        </div>

        {config.fallbackModels.length > 0 && (
          <div className="mt-4 border-t border-line-subtle pt-3">
            <div className="text-xs font-medium text-ink-secondary">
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

      <Card className="bg-surface">
        <h3 className="text-sm font-semibold text-ink">
          Per-Helper Model Overrides
        </h3>
        <p className="mt-1 text-xs text-ink-secondary">
          Optionally assign faster or heavier models to specific helpers.
        </p>

        <div className="mt-4 divide-y divide-line-subtle">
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
                    <div className="text-xs font-semibold text-ink">
                      {helper.name}
                    </div>
                    <div className="text-xs text-ink-muted">{helper.tagline}</div>
                  </div>
                </div>

                <select
                  aria-label={`Model for ${helper.name}`}
                  value={resolvedHelperModel}
                  onChange={(e) => setHelperModel(helper.id, e.target.value)}
                  className="h-8 rounded-xl border border-line bg-surface-card px-2.5 font-mono text-xs text-ink focus:border-line-focus focus:outline-none"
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
