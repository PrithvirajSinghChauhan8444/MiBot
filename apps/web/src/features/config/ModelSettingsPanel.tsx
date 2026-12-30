import React, { useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Lock, Sparkles } from 'lucide-react';
import { springOrInstant, SPRING_LAYOUT } from '../../lib/motion';
import { USE_MOCKS } from '../../api/client';
import { Switch } from '../../components/ui/Switch';
import { MODEL_OPTIONS } from '../../data/mockConfig';
import { useWorkspace } from '../../state/WorkspaceContext';
import { ModelSelectionCard } from './ModelSelectionCard';
import {
  buildModelChoices,
  normalizeModelId,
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
  const { config, availableModels, updateConfig } = useWorkspace();
  const prefersReducedMotion = useReducedMotion();

  const modelChoices = useMemo(
    () =>
      USE_MOCKS
        ? MODEL_OPTIONS
        : buildModelChoices(availableModels, MODEL_OPTIONS),
    [availableModels]
  );

  const selectedDefaultId = resolveSelectedModelId(
    normalizeModelId(config.defaultModel),
    modelChoices
  );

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
    <div className="me2-config-stack me2-config-models-stack">
      <div className="me2-config-models-top">
        <section className="me2-tools-panel me2-config-localmode">
          <div className="me2-config-localmode__row">
            <div className="me2-config-row__lead">
              <span
                className="me2-config-icon-tile me2-config-icon-tile--iris"
                aria-hidden="true"
              >
                <Lock className="h-4 w-4" />
              </span>
              <div>
                <div className="me2-config-title-row">
                  <h2 className="me2-config-panel-title">
                    Private local mode (Ollama)
                  </h2>
                  <span
                    className={`me2-tools-tag ${
                      config.useLocalOllama
                        ? 'me2-tools-tag--emerald'
                        : 'me2-tools-tag--neutral'
                    }`}
                  >
                    {config.useLocalOllama ? 'Offline active' : 'Cloud + local'}
                  </span>
                </div>
                <p className="me2-config-row__desc">
                  Runs Me2 locally with no external model calls.
                </p>
              </div>
            </div>

            <Switch
              checked={config.useLocalOllama}
              onChange={handleToggleOllama}
              label="Toggle private local Ollama mode"
            />
          </div>
        </section>

        <section className="me2-tools-panel me2-config-budget">
          <div className="me2-config-panel-head">
            <div>
              <div className="me2-config-title-row">
                <Sparkles
                  className="h-4 w-4 text-ink-secondary"
                  aria-hidden="true"
                />
                <h2 className="me2-config-panel-title">
                  Reasoning / thinking budget
                </h2>
              </div>
              <p className="me2-config-panel-desc">
                Tokens allocated for planning before replying.
              </p>
            </div>
            <span className="me2-config-mono-chip tabular-nums">
              {config.thinkingBudget} tokens
            </span>
          </div>

          <div className="me2-config-budget__presets">
            {THINKING_BUDGET_PRESETS.map((preset) => {
              const active = config.thinkingBudget === preset.value;
              return (
                <button
                  key={preset.value}
                  type="button"
                  aria-pressed={active}
                  data-active={active}
                  onClick={() => updateConfig({ thinkingBudget: preset.value })}
                  className="me2-config-pill"
                >
                  {active && (
                    <motion.span
                      layoutId="me2-budget-preset-pill"
                      aria-hidden="true"
                      className="me2-config-pill__fill"
                      transition={springOrInstant(
                        prefersReducedMotion,
                        SPRING_LAYOUT
                      )}
                    />
                  )}
                  <span className="me2-config-pill__label tabular-nums">
                    {preset.label}
                  </span>
                </button>
              );
            })}
          </div>

          {config.fallbackModels.length > 0 && (
            <div className="me2-config-fallback">
              <span className="me2-config-fallback__label">
                Automatic quota fallback order
              </span>
              <div className="me2-config-fallback__list">
                {config.fallbackModels.map((modelId) => (
                  <span
                    key={modelId}
                    className="me2-tools-tag me2-tools-tag--neutral me2-mono"
                  >
                    {modelId}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      <ModelSelectionCard
        modelChoices={modelChoices}
        selectedDefaultId={selectedDefaultId}
      />
    </div>
  );
};
