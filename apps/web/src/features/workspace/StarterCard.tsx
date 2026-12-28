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

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--card-x', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--card-y', `${e.clientY - rect.top}px`);
  };

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className="group block h-full w-full text-left cursor-pointer active:scale-[0.985] transition-transform duration-150 focus:outline-none"
    >
      <div
        onMouseMove={handleMouseMove}
        className="me2-welcome-card relative flex h-full flex-row items-start gap-3 overflow-hidden rounded-2xl border p-3.5 sm:flex-col sm:gap-0 sm:p-4"
      >
        <div className="me2-welcome-card__icon-wrap relative z-10 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-all duration-200 group-hover:scale-105 sm:mb-3.5 sm:h-11 sm:w-11">
          <Icon
            className="me2-welcome-card__icon h-5 w-5 transition-colors duration-200"
            aria-hidden="true"
          />
        </div>
        <div className="relative z-10 min-w-0">
          <h3 className="font-display text-[18px] font-semibold leading-[1.25] tracking-[-0.022em] text-ink">
            {item.title}
          </h3>
          <p className="mt-1 max-w-[32ch] text-[14.5px] font-normal leading-[1.55] tracking-[-0.005em] text-ink-secondary">
            {item.description}
          </p>
        </div>
      </div>
    </button>
  );
};
