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
        <div className="mt-2.5 flex items-center justify-between rounded-xl border border-[#333333] bg-[#161616] px-2.5 py-1.5 text-xs">
          <span className="font-medium tabular-nums text-[#F5F5F5]">
 {checkedCount} selected
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onArchiveChecked}
              title="Archive selected"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[14px] font-medium text-[#C4C4C4] hover:bg-[#181818] hover:text-[#F5F5F5] cursor-pointer"
            >
              <Archive className="h-3 w-3" aria-hidden="true" />
              Archive
            </button>
            <button
              type="button"
              onClick={onDeleteChecked}
              title="Delete selected"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[14px] font-medium text-[#FF9B93] hover:bg-[#2A1416] cursor-pointer"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              Delete
            </button>
            <button
              type="button"
              onClick={onClearChecked}
              className="rounded-lg px-1.5 py-1 text-[14px] text-[#A2A2A2] hover:text-[#F5F5F5] cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
