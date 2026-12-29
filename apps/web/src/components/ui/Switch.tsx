import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';

interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}

const THUMB_TRAVEL_PX = 20;

export const Switch: React.FC<SwitchProps> = ({
  checked,
  onChange,
  label,
  disabled = false,
}) => {
  const prefersReducedMotion = useReducedMotion();

  const thumbTransition = prefersReducedMotion
    ? { duration: 0.01 }
    : { type: 'spring' as const, stiffness: 560, damping: 30, mass: 0.7 };

  const pressTransition = prefersReducedMotion
    ? { duration: 0.01 }
    : { type: 'spring' as const, stiffness: 480, damping: 32, mass: 0.6 };

  return (
    <motion.button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      whileTap={disabled || prefersReducedMotion ? undefined : { scale: 0.95 }}
      transition={pressTransition}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border p-[3px] transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${
        checked
          ? 'border-[var(--route-accent)] bg-[var(--route-accent)]'
          : 'border-line-strong bg-surface-switch'
      }`}
    >
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={{ x: checked ? THUMB_TRAVEL_PX : 0 }}
        transition={thumbTransition}
        className="block h-4 w-4 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.65)]"
      />
    </motion.button>
  );
};
