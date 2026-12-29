import React from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'subtle' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--route-accent)] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.24)] hover:brightness-110 active:brightness-95',
  secondary:
    'me2-inset-highlight border border-line bg-surface text-ink hover:border-line-strong hover:bg-surface-muted',
  subtle:
    'bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)] hover:bg-[var(--route-accent-soft-strong)] active:bg-[var(--route-accent-soft-strong)]',
  ghost:
    'bg-transparent text-ink-secondary hover:bg-surface-hover hover:text-ink',
  danger:
    'bg-rose-soft text-rose-ink hover:bg-rose-soft-hover',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs rounded-lg gap-1.5',
  md: 'h-9 px-3.5 text-sm rounded-xl gap-2',
  lg: 'h-11 px-5 text-sm rounded-full gap-2',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  fullWidth = false,
  className = '',
  children,
  ...rest
}) => {
  return (
    <button
      type={rest.type ?? 'button'}
      className={`inline-flex items-center justify-center font-medium transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
 {...rest}
    >
 {children}
    </button>
  );
};
