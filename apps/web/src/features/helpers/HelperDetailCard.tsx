import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { SpecialistHelper } from '../../types/agent';

interface HelperDetailCardProps {
  helper: SpecialistHelper;
  configuredModel: string;
  onTryPrompt: (prompt: string) => void;
}

export const HelperDetailCard: React.FC<HelperDetailCardProps> = ({
  helper,
  configuredModel,
  onTryPrompt,
}) => {
  const { config } = useWorkspace();
  const [hovered, setHovered] = useState(false);
  const displayName =
    config.agentAppearance.perHelper[helper.id]?.customName?.trim() ||
    helper.name;

  return (
    <Card
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="group flex flex-col justify-between bg-[#181818]"
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <HelperAvatar
              helperId={helper.id}
              size="md"
              motion={hovered ? 'active' : 'static'}
            />
            <div>
              <h3 className="text-[18px] font-semibold text-[#F5F5F5]">
 {displayName}
              </h3>
              <span className="font-mono text-[14px] text-[#A2A2A2]">
 {helper.handle}
              </span>
            </div>
          </div>
          <Badge tone={helper.enabled ? 'emerald' : 'neutral'}>
 {helper.enabled ? 'Active' : 'Paused'}
          </Badge>
        </div>

        <p className="mt-3 text-[16px] leading-relaxed text-[#C4C4C4]">
 {helper.description}
        </p>

        <div className="mt-3.5 space-y-1.5">
          <div className="text-[14px] font-medium text-[#A2A2A2]">
            One-click tasks
          </div>
 {helper.sampleTasks.map((task) => (
            <button
              key={task}
              type="button"
              onClick={() => onTryPrompt(task)}
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#333333] bg-[#161616] px-3 py-2 text-left text-xs text-[#F5F5F5] transition-colors hover:border-[#4A4A4A] hover:bg-[#181818] cursor-pointer"
            >
              <span className="line-clamp-1">{task}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#A2A2A2]" />
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-[#222222] pt-2.5 text-[14px] text-[#A2A2A2]">
        <span>Model</span>
        <span className="font-mono text-[#C4C4C4]">{configuredModel}</span>
      </div>
    </Card>
  );
};
