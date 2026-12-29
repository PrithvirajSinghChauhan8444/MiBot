import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check } from 'lucide-react';
import { springOrInstant, SPRING_SMOOTH } from '../../lib/motion';

interface CheckboxProps {
  checked: boolean;
  onChange: () => void;
  label: string;
  disabled?: boolean;
  className?: string;
  checkClassName?: string;
  strokeWidth?: number;
}

/**
 * Custom checkbox with a spring check-mark swap and press feedback.
 * Styling is owned by the caller so each surface keeps its own theme tokens.
 */
export const Checkbox: React.FC<CheckboxProps> = ({
  checked,
  onChange,
  label,
  disabled = false,
  className = '',
  checkClassName = 'h-2.5 w-2.5',
  strokeWidth = 2.75,
}) => {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-disabled={disabled}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      whileTap={disabled || prefersReducedMotion ? undefined : { scale: 0.86 }}
      transition={springOrInstant(prefersReducedMotion, SPRING_SMOOTH)}
      className={`me2-checkbox ${className}`}
    >
      <AnimatePresence initial={false}>
        {checked && (
          <motion.span
            key="check"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.3 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.3 }}
            transition={springOrInstant(prefersReducedMotion, SPRING_SMOOTH)}
            className="inline-flex"
          >
            <Check className={checkClassName} strokeWidth={strokeWidth} aria-hidden="true" />
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
};
