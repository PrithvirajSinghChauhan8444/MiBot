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
      className="group block h-full w-full text-left cursor-pointer"
    >
      <div
        className="flex h-full flex-row items-start gap-3 rounded-2xl border border-[#303030] bg-[#161616] p-3.5 transition-colors duration-150 group-hover:border-[#464646] group-hover:bg-[#1C1C1C] sm:flex-col sm:gap-0 sm:p-4"
      >
        <div
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#3A3A3A] bg-[#1F1F1F] sm:mb-3.5 sm:h-11 sm:w-11"
        >
          <Icon className="h-5 w-5 text-[var(--route-accent)]" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h3 className="text-[17px] font-semibold leading-snug text-[#F5F5F5]">
 {item.title}
          </h3>
          <p className="mt-0.5 text-[16px] leading-relaxed text-[#C4C4C4] sm:mt-1">
 {item.description}
          </p>
        </div>
      </div>
    </button>
  );
};
