import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';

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
      className={`inline-flex h-7 shrink-0 items-center justify-center rounded-lg px-1.5 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)] ${
        armed
          ? 'bg-[#2A1416] text-[#FF9B93]'
          : 'text-[#A2A2A2] hover:bg-[#2A1416] hover:text-[#FF9B93]'
      } ${
        revealOnHover
          ? 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 sm:focus-visible:opacity-100'
          : ''
      } ${className}`}
    >
 {armed ? (
        <span className="text-[13px] font-semibold">Delete?</span>
      ) : (
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
      )}
    </button>
  );
};
