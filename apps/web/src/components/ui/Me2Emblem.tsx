import React from 'react';
import { MascotCharacter } from '../mascot/MascotCharacter';

interface Me2EmblemProps {
  variant?: 'mark' | 'hero';
  className?: string;
}

export const Me2Emblem: React.FC<Me2EmblemProps> = ({
  variant = 'mark',
  className = '',
}) => {
  if (variant === 'mark') {
    return (
      <img
        src="/icons/me2-logo-mark.png"
        alt=""
        aria-hidden="true"
        className={`object-contain ${className || 'h-7 w-7'}`}
      />
    );
  }

  return <MascotCharacter className={className || 'h-20 w-20'} />;
};
