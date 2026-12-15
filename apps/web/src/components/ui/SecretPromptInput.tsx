import React from 'react';
import { Lock } from 'lucide-react';

interface SecretPromptInputProps {
  id: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
}

export const SecretPromptInput: React.FC<SecretPromptInputProps> = ({
  id,
  label,
  value,
  onChange,
}) => {
  return (
    <div className="mt-3 rounded-xl border border-[#F0CE89] bg-white px-3 py-2.5">
      <label
        htmlFor={id}
        className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#7A5208]"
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
        className="mt-1.5 h-8 w-full rounded-lg border border-[#E5E8EE] bg-[#F8F9FB] px-2.5 text-xs text-[#12151C] focus:border-[#B9C1D0] focus:bg-white focus:outline-none"
      />
    </div>
  );
};
