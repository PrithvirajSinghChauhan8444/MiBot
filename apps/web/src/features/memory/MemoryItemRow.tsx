import React from 'react';
import { Bookmark, KeyRound, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { MemoryEntry, MemoryTier } from '../../types/memory';

interface MemoryItemRowProps {
  entry: MemoryEntry;
  onDelete: (id: string) => void;
}

const TIER_META: Record<
  MemoryTier,
  {
    label: string;
    tone: 'iris' | 'neutral';
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  preference: {
    label: 'Preference',
    tone: 'iris',
    Icon: SlidersHorizontal,
  },
  account: {
    label: 'Account & Path',
    tone: 'neutral',
    Icon: KeyRound,
  },
  fact: {
    label: 'Saved Fact',
    tone: 'neutral',
    Icon: Bookmark,
  },
};

export const MemoryItemRow: React.FC<MemoryItemRowProps> = ({
  entry,
  onDelete,
}) => {
  const tier = TIER_META[entry.tier];
  const TierIcon = tier.Icon;

  return (
    <article className="me2-memory-row">
      <span
        className={`me2-memory-row__icon me2-memory-row__icon--${entry.tier}`}
        aria-hidden="true"
      >
        <TierIcon className="h-4 w-4" />
      </span>
      <div className="me2-memory-row__body">
        <div className="me2-memory-row__head">
          <h3 className="me2-memory-row__title">{entry.title}</h3>
          <span className={`me2-tools-tag me2-tools-tag--${tier.tone}`}>
            {tier.label}
          </span>
        </div>
        <p className="me2-memory-row__detail">{entry.detail}</p>
        <div className="me2-memory-row__meta">
          <span>{entry.source}</span>
          <span aria-hidden="true">·</span>
          <span>{entry.updatedAt}</span>
        </div>
      </div>
      <button
        type="button"
        onClick={() => onDelete(entry.id)}
        aria-label={`Remove memory: ${entry.title}`}
        title="Forget this memory"
        className="me2-memory-row__delete"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </article>
  );
};
