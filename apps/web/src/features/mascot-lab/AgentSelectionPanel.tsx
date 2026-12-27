import React from 'react';
import { ArrowRight, Check, RotateCcw } from 'lucide-react';
import { MascotCharacter } from '../../components/mascot/MascotCharacter';
import { resolveAgentMascotDesign } from '../../components/mascot/mascotPresets';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import type { MascotDesign } from '../../types/agent';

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
}) => {
  return (
    <div className="flex flex-1 min-h-0 flex-col gap-4">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-3.5">
        <div>
          <h2 className="text-base font-semibold text-ink">
            Choose an Agent to Update
          </h2>
          <p className="text-xs text-ink-muted">
            Pick any configured agent below to customize its mascot look.
          </p>
        </div>
      </div>

      {isLoadingAgents ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-line-subtle bg-surface-inset text-sm text-ink-muted">
          Loading agents…
        </div>
      ) : agents.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-line-subtle bg-surface-inset text-sm text-ink-muted">
          No agents available right now.
        </div>
      ) : (
        <div className="me2-scroll grid flex-1 min-h-0 auto-rows-max grid-cols-1 gap-3.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {agents.map((agent) => {
            const isSelected = agent.identifier === selectedAgentId;
            const assignedId = assignments[agent.identifier];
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
              <div
                key={agent.identifier}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                onClick={() => onSelectAgent(agent.identifier)}
                onDoubleClick={() => onCustomizeAgent(agent.identifier)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectAgent(agent.identifier);
                  }
                }}
                className={`me2-trait-tile me2-inset-highlight flex flex-col justify-between gap-3 rounded-xl border p-3.5 text-left cursor-pointer ${
                  isSelected
                    ? 'border-[var(--route-accent)] bg-[var(--route-accent-soft)]'
                    : 'border-line-subtle bg-surface-inset hover:border-line-strong'
                } ${agent.enabled ? '' : 'opacity-80'}`}
              >
                <div className="flex items-center gap-3">
                  <div className="me2-stage-grid flex h-13 w-13 shrink-0 items-center justify-center rounded-xl border border-line-subtle">
                    <MascotCharacter
                      variant={resolved.shape}
                      color={resolved.color}
                      eyes={resolved.eyes}
                      motionEnabled={agent.enabled}
                      isActive={isSelected}
                      className="h-10 w-10"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="truncate text-sm font-semibold text-ink">
                        {agent.displayName}
                      </h3>
                      <Badge tone={agent.enabled ? 'emerald' : 'neutral'}>
                        {agent.enabled ? 'Active' : 'Paused'}
                      </Badge>
                    </div>
                    <div className="mt-0.5 flex items-center gap-2">
                      <span className="font-mono text-xs text-ink-muted">
                        {agent.handle}
                      </span>
                      <Badge tone={assignedId ? 'iris' : 'neutral'}>
                        {statusLabel}
                      </Badge>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-line-subtle pt-2.5">
                  <Button
                    variant={isSelected ? 'primary' : 'secondary'}
                    size="sm"
                    className="flex-1"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCustomizeAgent(agent.identifier);
                    }}
                  >
                    {isSelected ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Customize
                      </>
                    ) : (
                      <>
                        Customize
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </>
                    )}
                  </Button>

                  {assignedId && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={isSaving}
                      onClick={(e) => {
                        e.stopPropagation();
                        onResetAgent(agent.identifier);
                      }}
                      title="Reset to default look"
                      aria-label={`Reset ${agent.displayName} to default`}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
