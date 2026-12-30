import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, RotateCcw, Shuffle } from 'lucide-react';
import { springOrInstant, SPRING_SMOOTH } from '../../lib/motion';
import {
  MascotCharacter,
  MascotEyeGlyph,
  MascotShapeGlyph,
} from '../../components/mascot/MascotCharacter';
import {
  MASCOT_COLOR_SWATCHES,
  MASCOT_EYE_OPTIONS,
  MASCOT_SHAPE_OPTIONS,
  STARTER_MASCOT_PRESETS,
} from '../../components/mascot/mascotPresets';
import type {
  MascotBodyShape,
  MascotDesign,
  MascotEyeStyle,
} from '../../types/agent';
import type { BackendAgentRow } from './AgentSelectionPanel';
import { AgentNameHeading } from './AgentNameHeading';

interface MascotDesignerPanelProps {
  agent: BackendAgentRow;
  draftShape: MascotBodyShape;
  draftColor: string;
  draftEyes: MascotEyeStyle;
  isDirty: boolean;
  isCustomized: boolean;
  isSaving: boolean;
  randomPulseKey: number;
  onRandomize: () => void;
  onApplyStarterPreset: (preset: MascotDesign) => void;
  onChangeShape: (shape: MascotBodyShape) => void;
  onChangeColor: (color: string) => void;
  onChangeEyes: (eyes: MascotEyeStyle) => void;
  onResetToDefault: () => void;
  onRenameAgent: (agentId: string, name: string) => Promise<boolean>;
  onNextStep: () => void;
}

export const MascotDesignerPanel: React.FC<MascotDesignerPanelProps> = ({
  agent,
  draftShape,
  draftColor,
  draftEyes,
  isDirty,
  isCustomized,
  isSaving,
  randomPulseKey,
  onRandomize,
  onApplyStarterPreset,
  onChangeShape,
  onChangeColor,
  onChangeEyes,
  onResetToDefault,
  onRenameAgent,
  onNextStep,
}) => {
  const activeShape = MASCOT_SHAPE_OPTIONS.find((option) => option.id === draftShape);
  const activeEyes = MASCOT_EYE_OPTIONS.find((option) => option.id === draftEyes);
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(320px,2fr)]">
      <motion.section
        layoutId="mascot-step-preview"
        layout
        transition={springOrInstant(prefersReducedMotion, SPRING_SMOOTH)}
        className="me2-lab-panel me2-lab-preview flex min-h-0 flex-col overflow-hidden"
      >
        <div className="me2-lab-stage me2-lab-preview__stage flex min-h-0 flex-1 flex-col">
          <button
            type="button"
            className="me2-lab-next-btn me2-lab-preview-next"
            disabled={isSaving}
            onClick={onNextStep}
            aria-label="Move to Lineup step"
            title={isDirty ? 'Save & review lineup' : 'Next: Lineup'}
          >
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>

          <div className="me2-lab-preview__overlay flex flex-wrap items-start justify-between gap-3">
            <AgentNameHeading
              name={agent.displayName}
              handle={agent.handle}
              leading={
                <span
                  className="me2-lab-swatch-dot h-2.5 w-2.5"
                  style={{ backgroundColor: draftColor }}
                  aria-hidden="true"
                />
              }
              trailing={
                isDirty ? (
                  <span className="me2-lab-badge" data-tone="amber">
                    Unsaved
                  </span>
                ) : undefined
              }
              isBusy={isSaving}
              onRename={(name) => onRenameAgent(agent.identifier, name)}
              className="min-w-0 flex-1"
            />

            <div className="flex items-center gap-1.5">
              {(isCustomized || isDirty) && (
                <button
                  type="button"
                  className="me2-lab-btn me2-lab-btn--ghost me2-lab-btn--sm"
                  disabled={isSaving}
                  onClick={onResetToDefault}
                  title="Reset to default look"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset
                </button>
              )}
              <button
                type="button"
                className="me2-lab-btn me2-lab-btn--secondary me2-lab-btn--sm"
                onClick={onRandomize}
              >
                <Shuffle
                  key={randomPulseKey}
                  className={`h-3.5 w-3.5 ${randomPulseKey > 0 ? 'me2-spell-dice' : ''}`}
                  aria-hidden="true"
                />
                Random
              </button>
            </div>
          </div>

          <div
            key={randomPulseKey}
            className="relative flex min-h-[200px] flex-1 items-center justify-center px-4 pb-5 pt-2"
          >
            <span
              className="me2-lab-stage__glow"
              style={{ backgroundColor: draftColor }}
              aria-hidden="true"
            />
            <div
              className={`relative z-10 flex items-center justify-center ${
                randomPulseKey > 0 ? 'me2-spell-pop' : ''
              }`}
            >
              <MascotCharacter
                variant={draftShape}
                color={draftColor}
                eyes={draftEyes}
                motionEnabled
                isActive
                followCursor
                alt={`${agent.displayName} mascot preview`}
                className="h-48 w-48 sm:h-64 sm:w-64 2xl:h-72 2xl:w-72"
              />
            </div>
          </div>
        </div>

        <div className="me2-lab-presets">
          <span className="me2-lab-kicker">Starter looks</span>
          <div
            className="mt-2.5 flex flex-wrap gap-1.5"
            role="group"
            aria-label="Starter looks"
          >
            {STARTER_MASCOT_PRESETS.map((preset) => {
              const isMatching =
                draftShape === preset.shape &&
                draftColor.toUpperCase() === preset.color.toUpperCase() &&
                draftEyes === preset.eyes;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isMatching}
                  onClick={() => onApplyStarterPreset(preset)}
                  className="me2-lab-preset"
                  data-active={isMatching ? 'true' : 'false'}
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: preset.color }}
                  />
                  {preset.name}
                </button>
              );
            })}
          </div>
        </div>
      </motion.section>

      <section className="me2-lab-controls me2-scroll flex min-h-0 flex-col gap-3 overflow-y-auto">
        <div className="me2-lab-panel me2-lab-control">
          <div className="me2-lab-control__head">
            <div>
              <h3 className="me2-lab-control__title">Shape</h3>
              <p className="me2-lab-control__desc">
                {activeShape?.descriptor ?? 'Pick a silhouette'}
              </p>
            </div>
            <span className="me2-lab-control__value">{activeShape?.label}</span>
          </div>
          <div className="me2-lab-options me2-lab-options--shapes">
            {MASCOT_SHAPE_OPTIONS.map((option) => {
              const active = draftShape === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  title={option.descriptor}
                  onClick={() => onChangeShape(option.id)}
                  className="me2-lab-option"
                  data-active={active ? 'true' : 'false'}
                >
                  <span
                    className="me2-lab-option__glyph"
                    style={{ color: active ? draftColor : undefined }}
                  >
                    <MascotShapeGlyph variant={option.id} className="h-7 w-7" />
                  </span>
                  <span className="me2-lab-option__label">{option.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="me2-lab-panel me2-lab-control">
          <div className="me2-lab-control__head">
            <div>
              <h3 className="me2-lab-control__title">Color</h3>
              <p className="me2-lab-control__desc">Body fill for the mascot</p>
            </div>
            <span className="me2-lab-control__value font-mono">{draftColor}</span>
          </div>
          <div className="me2-lab-swatches" role="group" aria-label="Mascot color">
            {MASCOT_COLOR_SWATCHES.map((swatch) => {
              const active = draftColor.toUpperCase() === swatch.toUpperCase();
              return (
                <button
                  key={swatch}
                  type="button"
                  aria-label={`Color ${swatch}`}
                  aria-pressed={active}
                  onClick={() => onChangeColor(swatch)}
                  style={{ backgroundColor: swatch }}
                  className="me2-lab-color-swatch"
                  data-active={active ? 'true' : 'false'}
                >
                  {active && (
                    <Check
                      className="h-4 w-4"
                      style={{ color: '#fff', filter: 'drop-shadow(0 1px 1px rgba(0,0,0,0.45))' }}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="me2-lab-panel me2-lab-control">
          <div className="me2-lab-control__head">
            <div>
              <h3 className="me2-lab-control__title">Eyes</h3>
              <p className="me2-lab-control__desc">
                {activeEyes?.descriptor ?? 'Pick an expression'}
              </p>
            </div>
            <span className="me2-lab-control__value">{activeEyes?.label}</span>
          </div>
          <div className="me2-lab-options me2-lab-options--eyes">
            {MASCOT_EYE_OPTIONS.map((option) => {
              const active = draftEyes === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  title={option.descriptor}
                  onClick={() => onChangeEyes(option.id)}
                  className="me2-lab-option"
                  data-active={active ? 'true' : 'false'}
                >
                  <MascotEyeGlyph eyes={option.id} className="h-7 w-10" />
                  <span className="me2-lab-option__label">
                    {option.label.split(' ').slice(-1)[0]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
