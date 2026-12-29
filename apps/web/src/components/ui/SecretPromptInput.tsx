import React from 'react';
import { Lock } from 'lucide-react';

interface SecretPromptInputProps {
  id: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

export const SecretPromptInput: React.FC<SecretPromptInputProps> = ({
  id,
  label,
  value,
  onChange,
  className = '',
}) => {
  return (
    <div
      className={`mt-3 rounded-xl border border-amber-border bg-surface px-3 py-2.5 ${className}`}
    >
      <label
        htmlFor={id}
        className="flex items-center gap-1.5 text-[15px] font-medium text-amber-ink"
      >
        <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label || 'Enter sudo password (masked, never stored)'}</span>
      </label>
      <input
        id={id}
        type="password"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Password required to approve"
        autoComplete="off"
        className="mt-1.5 h-8 w-full rounded-lg border border-line bg-surface-card px-2.5 text-xs text-ink focus:border-line-focus focus:bg-surface focus:outline-none"
      />
    </div>
  );
};
