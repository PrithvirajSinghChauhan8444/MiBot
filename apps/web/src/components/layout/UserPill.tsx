import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { useWorkspace } from '../../state/WorkspaceContext';

interface UserPillProps {
  compact?: boolean;
}

export const UserPill: React.FC<UserPillProps> = ({ compact = false }) => {
  const { config, setConfigTab, setActiveRoute, historyMode, setHistoryMode } =
    useWorkspace();

  const initials = config.userName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const safetyLabel =
    config.safetyMode === 'supervised'
      ? 'Supervised'
      : config.safetyMode === 'read_only'
      ? 'Read-Only'
      : 'Auto-Safe';

  const handleOpenConfig = () => {
    if (historyMode === 'expanded') {
      setHistoryMode('compact');
    }
    setConfigTab('safety');
    setActiveRoute('config');
  };

  if (compact) {
    return (
      <button
        type="button"
        onClick={handleOpenConfig}
        title={`${config.userName} · ${safetyLabel}`}
        aria-label={`${config.userName} (${safetyLabel})`}
        className="relative inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#181818] text-xs font-semibold text-[#F5F5F5] shadow-[0_2px_8px_rgba(20,23,31,0.06)] transition-shadow shadow-[0_3px_12px_rgba(20,23,31,0.1)] cursor-pointer"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--route-accent-soft)] text-[14px] font-bold text-[var(--route-accent-ink)]">
 {initials || 'ME'}
        </span>
        <span
          className="absolute right-0.5 bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#383838] bg-[#5FD3A4]"
          aria-hidden="true"
        />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleOpenConfig}
      title={`${config.userName} · ${safetyLabel}`}
      className="group inline-flex items-center gap-2.5 rounded-full bg-[#1D1D1D] py-1 pr-3 pl-1  shadow-[0_2px_10px_rgba(20,23,31,0.05)] transition-all hover:bg-[#181818] cursor-pointer"
    >
      <div className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--route-accent-soft)] text-[14px] font-bold text-[var(--route-accent-ink)]">
 {initials || 'ME'}
        <span
          className="absolute right-0 bottom-0 h-2 w-2 rounded-full border-[1.5px] border-[#383838] bg-[#5FD3A4]"
          aria-hidden="true"
        />
      </div>

      <div className="text-left">
        <div className="text-[16px] font-semibold leading-tight text-[#F5F5F5]">
 {config.userName}
        </div>
        <div className="text-[14px] leading-tight text-[#A2A2A2]">
 {config.useLocalOllama ? 'Local Private' : config.userHandle}
        </div>
      </div>

      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--route-accent-soft)] px-2 py-0.5 text-[13px] font-semibold text-[var(--route-accent-ink)] transition-colors group-hover:bg-[var(--route-accent-soft-strong)]">
        <ShieldCheck className="h-3 w-3 text-[var(--route-accent)]" aria-hidden="true" />
 {safetyLabel}
      </span>
    </button>
  );
};
