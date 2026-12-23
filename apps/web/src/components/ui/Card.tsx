import React from 'react';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const PADDING_MAP = {
  none: '',
  sm: 'p-3.5',
  md: 'p-5',
  lg: 'p-6',
};

export const Card: React.FC<CardProps> = ({
  interactive = false,
  padding = 'md',
  className = '',
  children,
  ...rest
}) => {
  return (
    <div
      className={`me2-surface-card rounded-[18px] border ${
        interactive ? 'me2-card-lift' : ''
      } ${PADDING_MAP[padding]} ${className}`}
 {...rest}
    >
 {children}
    </div>
  );
};
