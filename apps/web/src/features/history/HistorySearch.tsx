import React from 'react';
import { Archive, Trash2 } from 'lucide-react';
import { SearchInput } from '../../components/ui/SearchInput';

interface HistorySearchProps {
  query: string;
  onQueryChange: (q: string) => void;
  checkedCount: number;
  onArchiveChecked: () => void;
  onDeleteChecked: () => void;
  onClearChecked: () => void;
}

export const HistorySearch: React.FC<HistorySearchProps> = ({
  query,
  onQueryChange,
  checkedCount,
  onArchiveChecked,
  onDeleteChecked,
  onClearChecked,
}) => {
  return (
    <div className="px-4 pb-3">
      <SearchInput
        value={query}
        onChange={onQueryChange}
        placeholder="Search..."
        ariaLabel="Search chat history"
      />

 {checkedCount > 0 && (
        <div className="mt-2.5 flex items-center justify-between rounded-xl border border-line bg-surface-card px-2.5 py-1.5 text-xs">
          <span className="font-medium tabular-nums text-ink">
 {checkedCount} selected
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onArchiveChecked}
              title="Archive selected"
              className="me2-pressable inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[14px] font-medium text-ink-secondary hover:bg-surface hover:text-ink cursor-pointer"
            >
              <Archive className="h-3 w-3" aria-hidden="true" />
              Archive
            </button>
            <button
              type="button"
              onClick={onDeleteChecked}
              title="Delete selected"
              className="me2-pressable inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[14px] font-medium text-rose-ink hover:bg-rose-soft cursor-pointer"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              Delete
            </button>
            <button
              type="button"
              onClick={onClearChecked}
              className="me2-pressable rounded-lg px-1.5 py-1 text-[14px] text-ink-muted hover:text-ink cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
