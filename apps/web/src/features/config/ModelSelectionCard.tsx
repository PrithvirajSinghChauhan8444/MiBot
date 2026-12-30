import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Check, Cpu } from 'lucide-react';
import { springOrInstant, SPRING_LAYOUT } from '../../lib/motion';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { HelperId } from '../../types/agent';
import type { ModelProviderId, ModelProviderOption } from '../../types/config';
import {
  formatProviderLabel,
  getProviderIdFromModelId,
  groupModelChoicesByProvider,
  normalizeModelId,
  resolveSelectedModelId,
  stripProviderPrefix,
} from './modelSelection';

const MAX_VISIBLE_MODELS = 8;

type ModelTarget = 'all' | HelperId;

interface ModelSelectionCardProps {
  modelChoices: ModelProviderOption[];
  selectedDefaultId: string;
}

export const ModelSelectionCard: React.FC<ModelSelectionCardProps> = ({
  modelChoices,
  selectedDefaultId,
}) => {
  const { config, helpers, updateConfig, setHelperModel } = useWorkspace();
  const prefersReducedMotion = useReducedMotion();
  const [selectedOption, setSelectedOption] = useState<ModelTarget>('all');
  const [showAllModels, setShowAllModels] = useState(false);

  const currentModelRaw =
    selectedOption === 'all'
      ? config.defaultModel
      : config.helperModels[selectedOption] ?? config.defaultModel;
  const currentModelId =
    resolveSelectedModelId(normalizeModelId(currentModelRaw), modelChoices) ||
    selectedDefaultId;

  const [selectedProviderId, setSelectedProviderId] = useState<ModelProviderId>(
    () => getProviderIdFromModelId(currentModelId)
  );

  useEffect(() => {
    setSelectedProviderId(getProviderIdFromModelId(currentModelId));
  }, [selectedOption, currentModelId]);

  const choicesWithCurrent = useMemo(() => {
    if (
      !currentModelId ||
      modelChoices.some((choice) => choice.id === currentModelId)
    ) {
      return modelChoices;
    }
    return [
      ...modelChoices,
      {
        id: currentModelId,
        label: stripProviderPrefix(currentModelId),
        provider: formatProviderLabel(currentModelId),
        speedNote: 'Current selection',
        isLocal: getProviderIdFromModelId(currentModelId) === 'ollama',
      },
    ];
  }, [currentModelId, modelChoices]);

  const providerGroups = useMemo(
    () => groupModelChoicesByProvider(choicesWithCurrent),
    [choicesWithCurrent]
  );

  const activeGroup =
    providerGroups.find((group) => group.id === selectedProviderId) ??
    providerGroups[0];

  useEffect(() => {
    setShowAllModels(false);
  }, [activeGroup?.id]);

  const selectedHelper =
    selectedOption === 'all'
      ? null
      : helpers.find((helper) => helper.id === selectedOption) ?? null;

  const allChoices = activeGroup?.choices ?? [];
  const visibleChoices = showAllModels
    ? allChoices
    : (() => {
        const initial = allChoices.slice(0, MAX_VISIBLE_MODELS);
        const current = allChoices.find(
          (choice) => choice.id === currentModelId
        );
        if (current && !initial.some((choice) => choice.id === current.id)) {
          return [...initial, current];
        }
        return initial;
      })();

  const overrideCount = helpers.filter((helper) => {
    const model = resolveSelectedModelId(
      normalizeModelId(config.helperModels[helper.id] ?? config.defaultModel),
      modelChoices
    );
    return model !== selectedDefaultId;
  }).length;

  const applyModel = (modelId: string) => {
    if (selectedOption === 'all') {
      updateConfig({
        defaultModel: modelId,
        useLocalOllama: getProviderIdFromModelId(modelId) === 'ollama',
      });
      return;
    }
    setHelperModel(selectedOption, modelId);
  };

  return (
    <section className="me2-tools-panel me2-config-modelsel">
      <div className="me2-config-panel-head">
        <div>
          <div className="me2-config-title-row">
            <Cpu className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
            <h2 className="me2-config-panel-title">Model selection</h2>
          </div>
          <p className="me2-config-panel-desc">
            Pick one model for all agents, or override a single helper.
          </p>
        </div>
        <span
          className={`me2-tools-tag ${
            overrideCount === 0
              ? 'me2-tools-tag--emerald'
              : 'me2-tools-tag--amber'
          }`}
        >
          {overrideCount === 0
            ? 'All agents share default'
            : `${overrideCount} custom override${overrideCount === 1 ? '' : 's'}`}
        </span>
      </div>

      <div className="me2-config-modelsel__layout">
        <div className="me2-config-modelsel__targets">
          <div className="me2-config-subhead">Target</div>
          <div className="me2-config-target-list me2-scroll">
            <button
              type="button"
              aria-pressed={selectedOption === 'all'}
              data-active={selectedOption === 'all'}
              onClick={() => setSelectedOption('all')}
              className="me2-config-target"
            >
              <span className="me2-config-target__icon" aria-hidden="true">
                <Cpu className="h-3.5 w-3.5" />
              </span>
              <span className="me2-config-target__copy">
                <span className="me2-config-target__name">All agents</span>
                <span className="me2-config-target__model me2-mono">
                  {selectedDefaultId}
                </span>
              </span>
              <span className="me2-config-target__flag">
                {overrideCount === 0 ? 'Shared' : 'Default'}
              </span>
            </button>

            {helpers.map((helper) => {
              const active = selectedOption === helper.id;
              const helperModel = resolveSelectedModelId(
                normalizeModelId(
                  config.helperModels[helper.id] ?? config.defaultModel
                ),
                modelChoices
              );
              const isOverridden = helperModel !== selectedDefaultId;
              return (
                <button
                  key={helper.id}
                  type="button"
                  aria-pressed={active}
                  data-active={active}
                  onClick={() => setSelectedOption(helper.id)}
                  className="me2-config-target"
                >
                  <HelperAvatar helperId={helper.id} size="sm" />
                  <span className="me2-config-target__copy">
                    <span className="me2-config-target__name">
                      {helper.name}
                    </span>
                    <span className="me2-config-target__model me2-mono">
                      {helperModel}
                    </span>
                  </span>
                  <span
                    className={`me2-config-target__flag ${
                      isOverridden ? 'is-custom' : ''
                    }`}
                  >
                    {isOverridden ? 'Custom' : 'Default'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="me2-config-modelsel__picker">
          <div className="me2-config-modelsel__current">
            <span className="me2-config-subhead">
              {selectedOption === 'all'
                ? 'All agents'
                : selectedHelper?.name ?? selectedOption}
            </span>
            <span className="me2-config-modelsel__current-id me2-mono">
              {currentModelId}
            </span>
          </div>

          <div>
            <div className="me2-config-subhead">Provider</div>
            <div className="me2-config-provider-list">
              {providerGroups.map((group) => {
                const active = activeGroup?.id === group.id;
                return (
                  <button
                    key={group.id}
                    type="button"
                    aria-pressed={active}
                    data-active={active}
                    onClick={() => setSelectedProviderId(group.id)}
                    className="me2-config-pill"
                  >
                    {active && (
                      <motion.span
                        layoutId="me2-model-provider-pill"
                        aria-hidden="true"
                        className="me2-config-pill__fill"
                        transition={springOrInstant(
                          prefersReducedMotion,
                          SPRING_LAYOUT
                        )}
                      />
                    )}
                    <span className="me2-config-pill__label">
                      {group.label}
                      <span className="me2-config-pill__count">
                        {group.choices.length}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="me2-config-subhead">
              Models · {activeGroup?.label ?? 'Selected provider'}
            </div>
            <div className="me2-config-model-grid">
              {visibleChoices.map((opt) => {
                const selected = currentModelId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    data-selected={selected}
                    onClick={() => applyModel(opt.id)}
                    className="me2-config-model"
                  >
                    <span className="me2-config-model__top">
                      <span
                        className="me2-config-model__radio"
                        aria-hidden="true"
                      >
                        {selected && (
                          <Check
                            className="h-3 w-3 me2-check-pop"
                            aria-hidden="true"
                          />
                        )}
                      </span>
                      <span className="me2-config-model__label">
                        {opt.label}
                      </span>
                      <span
                        className={`me2-tools-tag ${
                          opt.isLocal
                            ? 'me2-tools-tag--emerald'
                            : 'me2-tools-tag--neutral'
                        }`}
                      >
                        {opt.provider}
                      </span>
                    </span>
                    <span className="me2-config-model__id me2-mono">
                      {opt.id}
                    </span>
                    <span className="me2-config-model__note">
                      {opt.speedNote}
                    </span>
                  </button>
                );
              })}
            </div>
            {allChoices.length > MAX_VISIBLE_MODELS && (
              <div className="me2-config-models-more">
                <button
                  type="button"
                  className="me2-tools-btn me2-tools-btn--secondary me2-tools-btn--sm"
                  onClick={() => setShowAllModels((prev) => !prev)}
                >
                  {showAllModels
                    ? 'Show fewer models'
                    : `Show all ${allChoices.length} models`}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
