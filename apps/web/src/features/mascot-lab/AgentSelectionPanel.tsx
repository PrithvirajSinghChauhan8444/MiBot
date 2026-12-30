import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, RotateCcw, Search } from 'lucide-react';
import { MascotCharacter } from '../../components/mascot/MascotCharacter';
import { springOrInstant, SPRING_SMOOTH } from '../../lib/motion';
import {
  MASCOT_EYE_OPTIONS,
  MASCOT_SHAPE_OPTIONS,
  resolveAgentMascotDesign,
} from '../../components/mascot/mascotPresets';
import type { MascotDesign } from '../../types/agent';
import { AgentNameHeading } from './AgentNameHeading';

export interface BackendAgentRow {
  identifier: string;
  displayName: string;
  handle: string;
  enabled: boolean;
}

interface AgentSelectionPanelProps {
  agents: BackendAgentRow[];
  selectedAgentId: string;
  customDesigns: MascotDesign[];
  assignments: Record<string, string>;
  isLoadingAgents: boolean;
  isSaving: boolean;
  onSelectAgent: (agentId: string) => void;
  onCustomizeAgent: (agentId: string) => void;
  onResetAgent: (agentId: string) => void;
  onRenameAgent: (agentId: string, name: string) => Promise<boolean>;
  onNextStep: () => void;
}

export const AgentSelectionPanel: React.FC<AgentSelectionPanelProps> = ({
  agents,
  selectedAgentId,
  customDesigns,
  assignments,
  isLoadingAgents,
  isSaving,
  onSelectAgent,
  onCustomizeAgent,
  onResetAgent,
  onRenameAgent,
  onNextStep,
}) => {
  const [query, setQuery] = useState('');
  const prefersReducedMotion = useReducedMotion();

  const filteredAgents = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return agents;
    return agents.filter(
      (agent) =>
        agent.displayName.toLowerCase().includes(needle) ||
        agent.handle.toLowerCase().includes(needle) ||
        agent.identifier.toLowerCase().includes(needle)
    );
  }, [agents, query]);

  const selectedAgent =
    agents.find((agent) => agent.identifier === selectedAgentId) ?? agents[0] ?? null;

  const selectedResolved = useMemo(() => {
    if (!selectedAgent) return null;
    return resolveAgentMascotDesign(
      { mascotDesigns: customDesigns, agentAssignments: assignments },
      selectedAgent.identifier
    );
  }, [assignments, customDesigns, selectedAgent]);

  const selectedAssignmentId = selectedAgent
    ? assignments[selectedAgent.identifier]
    : undefined;

  const selectedDesignLabel = selectedResolved?.assignedDesign
    ? selectedResolved.assignedDesign.isPreset
      ? selectedResolved.assignedDesign.name
      : 'Custom'
    : 'Default';

  const shapeLabel = selectedResolved
    ? MASCOT_SHAPE_OPTIONS.find((option) => option.id === selectedResolved.shape)?.label ??
      selectedResolved.shape
    : '';
  const eyeLabel = selectedResolved
    ? MASCOT_EYE_OPTIONS.find((option) => option.id === selectedResolved.eyes)?.label ??
      selectedResolved.eyes
    : '';

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)]">
      <aside className="me2-lab-panel me2-lab-roster flex min-h-0 flex-col overflow-hidden">
        <div className="me2-lab-panel__head flex items-start justify-between gap-3">
          <div>
            <h2 className="me2-lab-panel__title">Agents</h2>
            <p className="me2-lab-panel__desc">
              Pick a helper to shape its mascot.
            </p>
          </div>
          <span className="me2-lab-count">{agents.length}</span>
        </div>

        <div className="me2-lab-search">
          <Search className="me2-lab-search__icon h-3.5 w-3.5" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search agents"
            aria-label="Search agents"
          />
        </div>

        <div className="me2-scroll me2-lab-roster__list min-h-0 flex-1 overflow-y-auto">
          {isLoadingAgents ? (
            <div className="me2-lab-empty">
              <span className="me2-lab-empty__title">Loading agents…</span>
              <span className="me2-lab-empty__desc">
                Fetching configured helpers
              </span>
            </div>
          ) : filteredAgents.length === 0 ? (
            <div className="me2-lab-empty">
              <span className="me2-lab-empty__title">No agents found</span>
              <span className="me2-lab-empty__desc">
                Try a different name or handle.
              </span>
            </div>
          ) : (
            <div className="space-y-1">
              {filteredAgents.map((agent) => {
                const isSelected = agent.identifier === selectedAgentId;
                const resolved = resolveAgentMascotDesign(
                  { mascotDesigns: customDesigns, agentAssignments: assignments },
                  agent.identifier
                );
                const statusLabel = resolved.assignedDesign
                  ? resolved.assignedDesign.isPreset
                    ? resolved.assignedDesign.name
                    : 'Custom'
                  : 'Default';

                return (
                  <button
                    key={agent.identifier}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onSelectAgent(agent.identifier)}
                    onDoubleClick={() => onCustomizeAgent(agent.identifier)}
                    className="me2-lab-agent-row"
                    data-active={isSelected ? 'true' : 'false'}
                  >
                    <span className="me2-lab-agent-row__avatar">
                      <MascotCharacter
                        variant={resolved.shape}
                        color={resolved.color}
                        eyes={resolved.eyes}
                        motionEnabled={agent.enabled}
                        isActive={isSelected}
                        className="h-8 w-8"
                      />
                    </span>
                    <span className="min-w-0 flex-1 text-left">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-[13px] font-semibold leading-tight">
                          {agent.displayName}
                        </span>
                        <span
                          className="me2-lab-status-dot"
                          data-enabled={agent.enabled ? 'true' : 'false'}
                          aria-hidden="true"
                        />
                        {!agent.enabled && (
                          <span className="me2-lab-agent-row__meta">Paused</span>
                        )}
                      </span>
                      <span className="me2-lab-agent-row__meta mt-0.5 block truncate">
                        {agent.handle} · {statusLabel}
                      </span>
                    </span>
                    {isSelected && (
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      <motion.section
        layoutId="mascot-step-preview"
        layout
        transition={springOrInstant(prefersReducedMotion, SPRING_SMOOTH)}
        className="me2-lab-panel me2-lab-selection flex min-h-0 flex-col overflow-hidden"
      >
        {isLoadingAgents || !selectedAgent || !selectedResolved ? (
          <div className="me2-lab-empty flex-1">
            <span className="me2-lab-empty__title">
              {isLoadingAgents ? 'Preparing the studio…' : 'Select an agent'}
            </span>
            <span className="me2-lab-empty__desc">
              Choose an agent on the left to preview its look.
            </span>
          </div>
        ) : (
          <>
            <div className="me2-lab-stage me2-lab-selection__stage flex min-h-[320px] flex-1 flex-col">
              <button
                type="button"
                className="me2-lab-next-btn me2-lab-preview-next"
                disabled={isSaving}
                onClick={onNextStep}
                aria-label="Move to Customize step"
                title="Next: Customize"
              >
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="me2-lab-selection__overlay flex flex-wrap items-start justify-between gap-3">
                <AgentNameHeading
                  name={selectedAgent.displayName}
                  handle={selectedAgent.handle}
                  leading={
                    <span
                      className="me2-lab-swatch-dot h-2.5 w-2.5"
                      style={{ backgroundColor: selectedResolved.color }}
                      aria-hidden="true"
                    />
                  }
                  trailing={
                    <>
                      <span
                        className="me2-lab-badge"
                        data-tone={selectedAgent.enabled ? 'emerald' : 'neutral'}
                      >
                        {selectedAgent.enabled ? 'Active' : 'Paused'}
                      </span>
                      <span className="me2-lab-badge" data-tone="neutral">
                        {selectedDesignLabel}
                      </span>
                    </>
                  }
                  isBusy={isSaving}
                  onRename={(name) => onRenameAgent(selectedAgent.identifier, name)}
                  className="min-w-0 flex-1"
                />

                <div className="flex shrink-0 items-center gap-2">
                  {selectedAssignmentId && (
                    <button
                      type="button"
                      className="me2-lab-btn me2-lab-btn--ghost me2-lab-btn--sm"
                      disabled={isSaving}
                      onClick={() => onResetAgent(selectedAgent.identifier)}
                      title="Reset to default look"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Reset
                    </button>
                  )}
                  <button
                    type="button"
                    className="me2-lab-btn me2-lab-btn--primary"
                    onClick={() => onCustomizeAgent(selectedAgent.identifier)}
                  >
                    Customize look
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-6 pt-2">
                <span
                  className="me2-lab-stage__glow"
                  style={{ backgroundColor: selectedResolved.color }}
                  aria-hidden="true"
                />
                <MascotCharacter
                  variant={selectedResolved.shape}
                  color={selectedResolved.color}
                  eyes={selectedResolved.eyes}
                  motionEnabled={selectedAgent.enabled}
                  isActive
                  followCursor
                  alt={`${selectedAgent.displayName} mascot preview`}
                  className="me2-lab-selection__mascot relative z-10 h-44 w-44 sm:h-56 sm:w-56 xl:h-64 xl:w-64"
                />
              </div>
            </div>

            <div className="me2-lab-selection__info">
              <div className="me2-lab-trait-summary">
                <div className="me2-lab-trait-summary__item">
                  <span className="me2-lab-kicker">Shape</span>
                  <span className="me2-lab-trait-summary__value">{shapeLabel}</span>
                </div>
                <div className="me2-lab-trait-summary__item">
                  <span className="me2-lab-kicker">Color</span>
                  <span className="me2-lab-trait-summary__value">
                    <span
                      className="me2-lab-swatch-dot"
                      style={{ backgroundColor: selectedResolved.color }}
                      aria-hidden="true"
                    />
                    <span className="font-mono text-[11px]">{selectedResolved.color}</span>
                  </span>
                </div>
                <div className="me2-lab-trait-summary__item">
                  <span className="me2-lab-kicker">Eyes</span>
                  <span className="me2-lab-trait-summary__value">{eyeLabel}</span>
                </div>
                <div className="me2-lab-trait-summary__item">
                  <span className="me2-lab-kicker">Look</span>
                  <span className="me2-lab-trait-summary__value">
                    {selectedAssignmentId ? (
                      <span className="inline-flex items-center gap-1">
                        <Check className="h-3 w-3 text-[var(--lab-emerald)]" aria-hidden="true" />
                        {selectedDesignLabel}
                      </span>
                    ) : (
                      'Workspace default'
                    )}
                  </span>
                </div>
              </div>
            </div>
          </>
        )}
      </motion.section>
    </div>
  );
};
