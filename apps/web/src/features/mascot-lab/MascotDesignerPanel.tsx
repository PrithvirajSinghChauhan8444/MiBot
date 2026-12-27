import React from 'react';
import { RotateCcw, Shuffle } from 'lucide-react';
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
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import type {
  MascotBodyShape,
  MascotDesign,
  MascotEyeStyle,
} from '../../types/agent';
import type { BackendAgentRow } from './AgentSelectionPanel';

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
}) => {
  return (
    <div className="grid flex-1 min-h-0 grid-cols-1 gap-6 lg:grid-cols-[44%_minmax(0,1fr)]">
      {/* Left: Full-Height Preview Stage for the Selected Agent */}
      <div className="me2-stage-grid me2-inset-highlight flex h-full min-h-[340px] flex-col justify-between rounded-xl border border-line-subtle p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: draftColor }}
            />
            <span className="truncate text-sm font-semibold text-ink">
              {agent.displayName}
            </span>
            <span className="font-mono text-xs text-ink-muted">
              {agent.handle}
            </span>
            {isDirty && <Badge tone="amber">Unsaved</Badge>}
          </div>

          <div className="flex items-center gap-2">
            {(isCustomized || isDirty) && (
              <Button
                variant="ghost"
                size="sm"
                disabled={isSaving}
                onClick={onResetToDefault}
                title="Reset to default look"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={onRandomize}
              className="me2-inset-highlight"
            >
              <Shuffle
                key={randomPulseKey}
                className={`h-3.5 w-3.5 ${randomPulseKey > 0 ? 'me2-spell-dice' : ''}`}
                aria-hidden="true"
              />
              Random
            </Button>
          </div>
        </div>

        <div
          key={randomPulseKey}
          className={`my-auto flex items-center justify-center py-4 ${
            randomPulseKey > 0 ? 'me2-spell-pop' : ''
          }`}
        >
          <MascotCharacter
            variant={draftShape}
            color={draftColor}
            eyes={draftEyes}
            motionEnabled
            isActive
            alt={`${agent.displayName} mascot preview`}
            className="h-56 w-56 sm:h-72 sm:w-72 xl:h-80 xl:w-80"
          />
        </div>

        {/* Starter Look Quick-Pick Pills */}
        <div
          className="flex flex-wrap items-center gap-1.5 border-t border-line-subtle pt-3"
          role="group"
          aria-label="Starter looks"
        >
          <span className="mr-1 font-mono text-[10px] tracking-wider text-ink-muted uppercase">
            Presets
          </span>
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
                className={`me2-trait-tile inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  isMatching
                    ? 'border-[var(--route-accent)] bg-[var(--route-accent-soft)] text-ink'
                    : 'border-line-subtle bg-surface-input text-ink-muted hover:border-line-strong hover:text-ink'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: preset.color }}
                />
                <span>{preset.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Full-Height Balanced Trait Controls */}
      <div className="flex h-full flex-col justify-evenly gap-5 py-2">
        {/* Shape (silhouette-only glyphs) */}
        <div>
          <span className="block font-mono text-[11px] tracking-wider text-ink-muted uppercase">
            Shape
          </span>
          <div className="mt-2.5 grid grid-cols-4 gap-2.5 sm:grid-cols-6">
            {MASCOT_SHAPE_OPTIONS.map((option) => {
              const active = draftShape === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeShape(option.id)}
                  className={`me2-trait-tile flex flex-col items-center gap-2 rounded-xl border py-4 px-2 text-xs font-medium cursor-pointer ${
                    active
                      ? 'me2-inset-highlight border-[var(--route-accent)] bg-[var(--route-accent-soft)] text-ink'
                      : 'border-line-subtle bg-surface-inset text-ink-muted hover:border-line-strong hover:text-ink'
                  }`}
                >
                  <span style={{ color: active ? draftColor : 'var(--me2-ink-muted)' }}>
                    <MascotShapeGlyph variant={option.id} className="h-8 w-8" />
                  </span>
                  <span className="max-w-full truncate text-[11px]">
                    {option.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Color (clean circular swatches) */}
        <div>
          <span className="block font-mono text-[11px] tracking-wider text-ink-muted uppercase">
            Color
          </span>
          <div className="mt-3 flex flex-wrap items-center gap-3.5">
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
                  className={`me2-trait-tile h-10 w-10 rounded-full transition-all cursor-pointer ${
                    active
                      ? 'scale-110 ring-2 ring-[var(--route-accent)] ring-offset-2 ring-offset-surface-card'
                      : 'opacity-85 hover:opacity-100'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Eyes (eyes-only glyphs) */}
        <div>
          <span className="block font-mono text-[11px] tracking-wider text-ink-muted uppercase">
            Eyes
          </span>
          <div className="mt-2.5 grid grid-cols-4 gap-2.5 sm:grid-cols-7">
            {MASCOT_EYE_OPTIONS.map((option) => {
              const active = draftEyes === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeEyes(option.id)}
                  className={`me2-trait-tile flex flex-col items-center gap-2 rounded-xl border py-4 px-2 text-xs font-medium cursor-pointer ${
                    active
                      ? 'me2-inset-highlight border-[var(--route-accent)] bg-[var(--route-accent-soft)] text-ink'
                      : 'border-line-subtle bg-surface-inset text-ink-muted hover:border-line-strong hover:text-ink'
                  }`}
                >
                  <MascotEyeGlyph eyes={option.id} className="h-7 w-10" />
                  <span className="max-w-full truncate text-[11px]">
                    {option.label.split(' ').slice(-1)[0]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
