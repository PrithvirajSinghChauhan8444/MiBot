import React from 'react';
import { ArrowUpRight, Compass, FolderOpen, Mail, type LucideIcon } from 'lucide-react';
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

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--card-x', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--card-y', `${e.clientY - rect.top}px`);
  };

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className="me2-pressable group block h-full w-full rounded-2xl text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--me2-canvas)]"
    >
      <div
        data-tone={item.iconName}
        onMouseMove={handleMouseMove}
        className="me2-welcome-card relative flex h-full flex-row items-start gap-3 overflow-hidden rounded-[22px] border p-4 sm:flex-col sm:gap-0 sm:p-5"
      >
        <div className="me2-welcome-card__icon-wrap relative z-10 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition-all duration-200 group-hover:scale-105 sm:mb-5 sm:h-12 sm:w-12">
          <Icon
            className="me2-welcome-card__icon h-5 w-5 transition-colors duration-200"
            aria-hidden="true"
          />
        </div>
        <div className="relative z-10 min-w-0">
          <h3 className="font-display pr-8 text-[19px] font-semibold leading-[1.22] tracking-[-0.028em] text-ink">
            {item.title}
          </h3>
          <p className="mt-2 max-w-[32ch] text-[14.5px] font-normal leading-[1.58] tracking-[-0.005em] text-ink-secondary">
            {item.description}
          </p>
        </div>
        <span className="me2-welcome-card__arrow absolute top-4 right-4 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full border transition-all duration-200 sm:top-5 sm:right-5">
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
    </button>
  );
};
