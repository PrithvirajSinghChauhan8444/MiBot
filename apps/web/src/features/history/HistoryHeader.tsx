import React from 'react';
import { Maximize2, Minimize2, PanelRightClose } from 'lucide-react';
import type { HistoryPanelMode } from '../../types/navigation';

interface HistoryHeaderProps {
  mode: HistoryPanelMode;
  totalCount: number;
  onToggleExpand: () => void;
  onCollapse: () => void;
}

export const HistoryHeader: React.FC<HistoryHeaderProps> = ({
  mode,
  totalCount,
  onToggleExpand,
  onCollapse,
}) => {
  const isExpanded = mode === 'expanded';

  return (
    <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-3">
      <div className="flex items-center gap-2">
        <h2 className="text-[19px] font-semibold tracking-tight text-[#F5F5F5]">
          Chat history
        </h2>
        <span className="rounded-full bg-[#222222] px-2 py-0.5 text-[14px] font-medium tabular-nums text-[#C4C4C4]">
 {totalCount}
        </span>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleExpand}
          title={isExpanded ? 'Compact history rail' : 'Expand history view'}
          aria-label={isExpanded ? 'Collapse to compact rail' : 'Expand chat history'}
          className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#333333] bg-[#161616] text-[#C4C4C4] transition-colors hover:border-[#414141] hover:bg-[#181818] hover:text-[#F5F5F5] cursor-pointer"
        >
 {isExpanded ? (
            <Minimize2 className="h-3.5 w-3.5" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" />
          )}
        </button>

 {!isExpanded && (
          <button
            type="button"
            onClick={onCollapse}
            title="Hide history panel"
            aria-label="Hide chat history panel"
            className="hidden xl:inline-flex h-8 w-8 items-center justify-center rounded-xl text-[#A2A2A2] transition-colors hover:bg-[#222222] hover:text-[#F5F5F5] cursor-pointer"
          >
            <PanelRightClose className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
};
