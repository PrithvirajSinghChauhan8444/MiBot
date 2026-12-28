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
        <h2 className="text-[19px] font-semibold tracking-tight text-ink">
          Chat history
        </h2>
        <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[14px] font-medium tabular-nums text-ink-secondary">
 {totalCount}
        </span>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleExpand}
          title={isExpanded ? 'Compact history rail' : 'Expand history view'}
          aria-label={isExpanded ? 'Collapse to compact rail' : 'Expand chat history'}
          className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-line bg-surface-card text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface hover:text-ink cursor-pointer"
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
            className="hidden xl:inline-flex h-8 w-8 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink cursor-pointer"
          >
            <PanelRightClose className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
};
