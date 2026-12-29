import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import type { GlobalVaultSearchHit } from './vaultCategorizer';

interface VaultGlobalSearchResultsProps {
  hits: GlobalVaultSearchHit[];
  onOpenDoc: (docId: string) => void;
}

export const VaultGlobalSearchResults: React.FC<VaultGlobalSearchResultsProps> = ({
  hits,
  onOpenDoc,
}) => {
  if (hits.length === 0) {
    return (
      <p className="py-3 text-xs text-ink-muted">
        No matching rules or preferences found across your Memory files.
      </p>
    );
  }

  return (
    <div className="divide-y divide-line-subtle rounded-xl border border-line-subtle bg-surface-card px-3">
      {hits.map(({ entry, item }) => (
        <div
          key={`${entry.doc.id}:${item.id}`}
          className="flex items-start justify-between gap-3 py-2.5"
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="neutral">{entry.categoryLabel}</Badge>
              <span className="font-mono text-[11px] text-ink-muted">
                {entry.fileLabel} › {item.section}
              </span>
            </div>
            <div className="mt-1 text-xs leading-relaxed text-ink">
              {item.key && (
                <span className="mr-1.5 font-semibold text-ink">
                  {item.key}:
                </span>
              )}
              <span className="text-ink-secondary">{item.value}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenDoc(entry.doc.id)}
            className="me2-pressable inline-flex shrink-0 items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-[11px] font-medium text-ink-secondary hover:border-line-strong hover:text-ink cursor-pointer"
          >
            Open
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
};
