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
      className={`rounded-[22px] border border-[#E8E8F2] bg-white ${
        interactive
          ? 'me2-card-lift shadow-[0_2px_12px_rgba(20,23,31,0.025)]'
          : 'shadow-[0_2px_14px_rgba(20,23,31,0.025),0_1px_2px_rgba(20,23,31,0.015)]'
      } ${PADDING_MAP[padding]} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};
