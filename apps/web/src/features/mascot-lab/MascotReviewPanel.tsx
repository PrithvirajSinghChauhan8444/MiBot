import React from 'react';
import { ArrowUpRight, CheckCircle2 } from 'lucide-react';
import { MascotCharacter } from '../../components/mascot/MascotCharacter';
import { resolveAgentMascotDesign } from '../../components/mascot/mascotPresets';
import type { MascotDesign } from '../../types/agent';
import type { BackendAgentRow } from './AgentSelectionPanel';

interface MascotReviewPanelProps {
  agents: BackendAgentRow[];
  customDesigns: MascotDesign[];
  assignments: Record<string, string>;
  activeCount: number;
  customizedCount: number;
}

export const MascotReviewPanel: React.FC<MascotReviewPanelProps> = ({
  agents,
  customDesigns,
  assignments,
  activeCount,
  customizedCount,
}) => {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="me2-lab-panel me2-lab-summary flex shrink-0 flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="me2-lab-summary__icon" aria-hidden="true">
            <CheckCircle2 className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[18px] font-semibold leading-tight tracking-[-0.02em] text-[var(--lab-ink)]">
              Lineup ready
            </h2>
            <p className="mt-0.5 text-[12.5px] text-[var(--lab-ink-muted)]">
              Every agent below uses its saved or default mascot look.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="me2-lab-stat">
            <span className="me2-lab-stat__value">{agents.length}</span>
            <span className="me2-lab-stat__label">Agents</span>
          </div>
          <div className="me2-lab-stat">
            <span className="me2-lab-stat__value">{activeCount}</span>
            <span className="me2-lab-stat__label">Active</span>
          </div>
          <div className="me2-lab-stat">
            <span className="me2-lab-stat__value">{customizedCount}</span>
            <span className="me2-lab-stat__label">Custom looks</span>
          </div>
          <a href="/" className="me2-lab-btn me2-lab-btn--primary">
            Back to workspace
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>

      <div className="me2-scroll me2-lab-lineup min-h-0 flex-1 overflow-y-auto pr-1">
        <div className="me2-lab-lineup__grid">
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
              <article key={agent.identifier} className="me2-lab-lineup-card">
                <div className="me2-lab-stage me2-lab-lineup-card__stage">
                  <MascotCharacter
                    variant={resolved.shape}
                    color={resolved.color}
                    eyes={resolved.eyes}
                    motionEnabled={agent.enabled}
                    isActive={agent.enabled}
                    className="h-14 w-14"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[13.5px] font-semibold text-[var(--lab-ink)]">
                      {agent.displayName}
                    </span>
                    <span
                      className="me2-lab-status-dot"
                      data-enabled={agent.enabled ? 'true' : 'false'}
                      aria-hidden="true"
                    />
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] text-[var(--lab-ink-muted)]">
                      {agent.handle}
                    </span>
                    <span className="me2-lab-badge" data-tone="neutral">
                      {designLabel}
                    </span>
                    {!agent.enabled && (
                      <span className="me2-lab-badge" data-tone="neutral">
                        Paused
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
};
