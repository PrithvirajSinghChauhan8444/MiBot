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
    'bg-[#14171F] text-white hover:bg-[#222736] active:bg-[#0D1017] shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_2px_10px_rgba(20,23,31,0.16)] hover:-translate-y-[0.5px]',
  secondary:
    'border border-[#E6E6F0] bg-white text-[#14171F] hover:border-[#D2D1E4] hover:bg-[#F7F7FB] shadow-[0_1px_3px_rgba(20,23,31,0.04)]',
  subtle:
    'bg-[#EEECFC] text-[#4B3BC8] hover:bg-[#E2DFFA] active:bg-[#D7D2F7]',
  ghost:
    'bg-transparent text-[#4E5466] hover:bg-[#EEECFC]/70 hover:text-[#14171F]',
  danger:
    'bg-[#FDECEB] text-[#A62626] hover:bg-[#F9DADA]',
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
      className={`inline-flex items-center justify-center font-medium transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100 cursor-pointer ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};
