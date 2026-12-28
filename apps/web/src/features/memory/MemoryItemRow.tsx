import React from 'react';
import { Trash2 } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import type { MemoryEntry, MemoryTier } from '../../types/memory';

interface MemoryItemRowProps {
  entry: MemoryEntry;
  onDelete: (id: string) => void;
}

const TIER_META: Record<MemoryTier, { label: string; tone: 'iris' | 'emerald' | 'neutral' }> = {
  preference: { label: 'Preference', tone: 'iris' },
  account: { label: 'Account & Path', tone: 'emerald' },
  fact: { label: 'Saved Fact', tone: 'neutral' },
};

export const MemoryItemRow: React.FC<MemoryItemRowProps> = ({ entry, onDelete }) => {
  const tier = TIER_META[entry.tier];

  return (
    <Card padding="sm" className="flex items-start justify-between gap-3 bg-surface">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-ink">{entry.title}</h3>
          <Badge tone={tier.tone}>{tier.label}</Badge>
        </div>
        <p className="mt-1 text-[16px] leading-relaxed text-ink-secondary">
 {entry.detail}
        </p>
        <div className="mt-2 flex items-center gap-2 text-[14px] text-ink-muted">
          <span>{entry.source}</span>
          <span>·</span>
          <span>{entry.updatedAt}</span>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onDelete(entry.id)}
        aria-label={`Remove memory: ${entry.title}`}
        title="Forget this memory"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-rose-soft hover:text-rose-ink cursor-pointer"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </Card>
  );
};
