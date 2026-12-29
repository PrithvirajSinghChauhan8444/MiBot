import React from 'react';
import { Menu } from 'lucide-react';
import { Me2Emblem } from '../ui/Me2Emblem';
import { useWorkspace } from '../../state/WorkspaceContext';
import { AskAgentTrigger } from './AskAgentTrigger';
import { UserPill } from './UserPill';

export const MobileHeader: React.FC = () => {
  const { setMobileNavOpen, pendingApprovalCount } = useWorkspace();

  return (
    <header className="me2-mobile-header flex items-center justify-between border-b border-line px-4 py-2.5  lg:hidden">
      <div className="flex flex-1 items-center justify-start">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          aria-label="Open navigation menu"
          className="me2-pressable relative inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--route-accent-border)] bg-surface-elevated text-ink hover:border-[var(--route-accent-border-strong)] hover:bg-surface cursor-pointer"
        >
          <Menu className="h-4 w-4" />
 {pendingApprovalCount > 0 && (
            <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--route-accent)] px-1 text-[13px] font-semibold text-white shadow-sm">
 {pendingApprovalCount}
            </span>
          )}
        </button>
      </div>

      <div className="flex items-center gap-2">
        <Me2Emblem variant="mark" className="h-6 w-6" />
        <span className="text-base font-bold tracking-tight text-ink">
          Me2
        </span>
      </div>

      <div className="flex flex-1 items-center justify-end gap-2">
        <AskAgentTrigger variant="mobile" />
        <UserPill compact />
      </div>
    </header>
  );
};
