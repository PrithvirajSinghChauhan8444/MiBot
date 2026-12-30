import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { GlobalVaultSearchHit } from './vaultCategorizer';

interface VaultGlobalSearchResultsProps {
  hits: GlobalVaultSearchHit[];
  onOpenDoc: (docId: string) => void;
}

export const VaultGlobalSearchResults: React.FC<
  VaultGlobalSearchResultsProps
> = ({ hits, onOpenDoc }) => {
  if (hits.length === 0) {
    return (
      <p className="me2-config-empty-text">
        No matching rules or preferences found across your Memory files.
      </p>
    );
  }

  return (
    <div className="me2-config-search-results">
      {hits.map(({ entry, item }) => (
        <div
          key={`${entry.doc.id}:${item.id}`}
          className="me2-config-search-result"
        >
          <div className="me2-config-search-result__body">
            <div className="me2-config-search-result__meta">
              <span className="me2-tools-tag me2-tools-tag--neutral">
                {entry.categoryLabel}
              </span>
              <span className="me2-config-search-result__path me2-mono">
                {entry.fileLabel} › {item.section}
              </span>
            </div>
            <div className="me2-config-search-result__text">
              {item.key && (
                <span className="me2-config-search-result__key">
                  {item.key}:
                </span>
              )}
              {item.value}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenDoc(entry.doc.id)}
            className="me2-tools-btn me2-tools-btn--secondary me2-tools-btn--sm"
          >
            Open
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
};
