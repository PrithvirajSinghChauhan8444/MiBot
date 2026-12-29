import React from 'react';

interface TypingDotsProps {
  className?: string;
  label?: string;
}

/** Staggered three-dot typing indicator with a springy bounce. */
export const TypingDots: React.FC<TypingDotsProps> = ({
  className = '',
  label = 'Typing',
}) => (
  <span
    className={`me2-typing-dots ${className}`}
    role="status"
    aria-label={label}
  >
    <span className="me2-typing-dots__dot" aria-hidden="true" />
    <span className="me2-typing-dots__dot" aria-hidden="true" />
    <span className="me2-typing-dots__dot" aria-hidden="true" />
  </span>
);
