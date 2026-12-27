import React from 'react';

type BadgeTone = 'neutral' | 'obsidian' | 'emerald' | 'amber' | 'rose' | 'iris';

interface BadgeProps {
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-surface-muted text-ink-secondary border-line',
  obsidian: 'bg-[var(--route-accent)] text-white border-[var(--route-accent)]',
  emerald: 'bg-emerald-soft text-emerald-ink border-emerald-border',
  amber: 'bg-amber-soft text-amber-ink border-amber-border',
  rose: 'bg-rose-soft text-rose-ink border-rose-border',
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
