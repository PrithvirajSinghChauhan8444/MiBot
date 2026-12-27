import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { MascotCharacter } from '../../components/mascot/MascotCharacter';
import { resolveAgentMascotDesign } from '../../components/mascot/mascotPresets';
import { Badge } from '../../components/ui/Badge';
import type { MascotDesign } from '../../types/agent';
import type { BackendAgentRow } from './AgentSelectionPanel';

interface MascotReviewPanelProps {
  agents: BackendAgentRow[];
  customDesigns: MascotDesign[];
  assignments: Record<string, string>;
}

export const MascotReviewPanel: React.FC<MascotReviewPanelProps> = ({
  agents,
  customDesigns,
  assignments,
}) => {
  return (
    <div className="flex flex-1 min-h-0 flex-col gap-5">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-soft text-emerald-ink">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-ink">
              Team Lineup Updated
            </h2>
            <p className="text-xs text-ink-muted">
              Your agent mascots are saved and active across the workspace.
            </p>
          </div>
        </div>
        <a
          href="/"
          className="me2-inset-highlight inline-flex h-9 items-center rounded-xl bg-[var(--route-accent)] px-4 text-xs font-semibold text-white transition-all hover:brightness-110"
        >
          Back to Workspace →
        </a>
      </div>

      <div className="me2-scroll grid flex-1 min-h-0 auto-rows-max grid-cols-1 gap-3.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {agents.map((agent) => {
          const resolved = resolveAgentMascotDesign(
            { mascotDesigns: customDesigns, agentAssignments: assignments },
            agent.identifier
          );
          const designLabel = resolved.assignedDesign
            ? resolved.assignedDesign.isPreset
              ? resolved.assignedDesign.name
              : 'Custom'
            : 'Default';

          return (
            <div
              key={agent.identifier}
              className="me2-trait-tile me2-inset-highlight flex items-center gap-3 rounded-xl border border-line-subtle bg-surface-inset p-3.5"
            >
              <div className="me2-stage-grid flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-line-subtle">
                <MascotCharacter
                  variant={resolved.shape}
                  color={resolved.color}
                  eyes={resolved.eyes}
                  motionEnabled={agent.enabled}
                  isActive={agent.enabled}
                  className="h-9 w-9"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-ink">
                  {agent.displayName}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <span className="font-mono text-xs text-ink-muted">
                    {agent.handle}
                  </span>
                  <Badge tone={resolved.assignedDesign ? 'iris' : 'neutral'}>
                    {designLabel}
                  </Badge>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
