import React from 'react';

type BadgeTone = 'neutral' | 'obsidian' | 'emerald' | 'amber' | 'rose' | 'iris';

interface BadgeProps {
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-[#222222] text-[#C4C4C4] border-[#333333]',
  obsidian: 'bg-[var(--route-accent)] text-white border-[var(--route-accent)]',
  emerald: 'bg-[#10231C] text-[#5FD3A4] border-[#24503C]',
  amber: 'bg-[#2A2011] text-[#F0B860] border-[#5C4C2C]',
  rose: 'bg-[#2A1416] text-[#FF9B93] border-[#5A2E2B]',
  iris: 'bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)] border-[var(--route-accent-border)]',
};

export const Badge: React.FC<BadgeProps> = ({
  children,
  tone = 'neutral',
  className = '',
}) => {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums ${TONE_CLASSES[tone]} ${className}`}
    >
 {children}
    </span>
  );
};
