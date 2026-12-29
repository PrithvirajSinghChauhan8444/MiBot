import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Trash2 } from 'lucide-react';
import { springOrInstant, SPRING_SNAPPY } from '../../lib/motion';

interface ConfirmIconButtonProps {
  /** Human name of the thing being removed, used in the accessible label. */
  label: string;
  onConfirm: () => void;
  className?: string;
  /** Hide the control on small screens until the row is hovered/focused. */
  revealOnHover?: boolean;
}

/**
 * Two-step destructive icon button: the first click arms it, the second
 * confirms. Avoids both accidental deletion and a browser confirm dialog.
 */
export const ConfirmIconButton: React.FC<ConfirmIconButtonProps> = ({
  label,
  onConfirm,
  className = '',
  revealOnHover = false,
}) => {
  const [armed, setArmed] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(timer);
  }, [armed]);

  return (
    <button
      type="button"
      onClick={() => {
        if (armed) {
          onConfirm();
          setArmed(false);
          return;
        }
        setArmed(true);
      }}
      onBlur={() => setArmed(false)}
      aria-label={armed ? `Confirm removing ${label}` : `Remove ${label}`}
      title={armed ? 'Click again to confirm' : `Remove ${label}`}
      className={`me2-pressable inline-flex h-7 shrink-0 items-center justify-center rounded-lg px-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${
        armed
          ? 'bg-rose-soft text-rose-ink'
          : 'text-ink-muted hover:bg-rose-soft hover:text-rose-ink'
      } ${
        revealOnHover
          ? 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 sm:focus-visible:opacity-100'
          : ''
      } ${className}`}
    >
      <AnimatePresence mode="wait" initial={false}>
        {armed ? (
          <motion.span
            key="armed"
            initial={{ opacity: 0, scale: 0.7, y: 3 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: -2 }}
            transition={springOrInstant(prefersReducedMotion, SPRING_SNAPPY)}
            className="text-[13px] font-semibold"
          >
            Delete?
          </motion.span>
        ) : (
          <motion.span
            key="idle"
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={springOrInstant(prefersReducedMotion, SPRING_SNAPPY)}
            className="inline-flex"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
};
