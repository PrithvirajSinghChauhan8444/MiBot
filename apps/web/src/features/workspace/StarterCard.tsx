import React from 'react';
import { Compass, FolderOpen, Mail, type LucideIcon } from 'lucide-react';
import type { StarterActionConfig } from '../../data/mockRoutines';

interface StarterCardProps {
  item: StarterActionConfig;
  onSelect: (item: StarterActionConfig) => void;
}

const ICON_MAP: Record<StarterActionConfig['iconName'], LucideIcon> = {
  mail: Mail,
  folder: FolderOpen,
  compass: Compass,
};

export const StarterCard: React.FC<StarterCardProps> = ({ item, onSelect }) => {
  const Icon = ICON_MAP[item.iconName];

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className="group block h-full w-full text-left cursor-pointer active:scale-[0.985] transition-transform duration-150"
    >
      <div className="me2-surface-card me2-card-lift me2-welcome-card relative flex h-full flex-row items-start gap-3 overflow-hidden rounded-2xl border p-3.5 sm:flex-col sm:gap-0 sm:p-4">
        <div className="relative z-10 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-elevated transition-all duration-200 group-hover:scale-105 group-hover:border-[var(--route-accent-border)] sm:mb-3.5 sm:h-11 sm:w-11">
          <Icon className="h-5 w-5 text-[var(--route-accent)]" aria-hidden="true" />
        </div>
        <div className="relative z-10 min-w-0">
          <h3 className="text-[17px] font-semibold leading-snug text-ink">
            {item.title}
          </h3>
          <p className="mt-0.5 text-[15px] leading-relaxed text-ink-secondary sm:mt-1">
            {item.description}
          </p>
        </div>
      </div>
    </button>
  );
};
