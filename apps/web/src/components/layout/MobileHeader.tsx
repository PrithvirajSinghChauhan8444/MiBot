import React from 'react';
import { Menu } from 'lucide-react';
import { Me2Emblem } from '../ui/Me2Emblem';
import { useWorkspace } from '../../state/WorkspaceContext';
import { UserPill } from './UserPill';

export const MobileHeader: React.FC = () => {
  const { setMobileNavOpen, pendingApprovalCount } = useWorkspace();

  return (
    <header className="me2-mobile-header flex items-center justify-between border-b border-[#383838] px-4 py-2.5  lg:hidden">
      <button
        type="button"
        onClick={() => setMobileNavOpen(true)}
        aria-label="Open navigation menu"
        className="relative inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--route-accent-border)] bg-[#1D1D1D] text-[#F5F5F5] transition-colors hover:border-[var(--route-accent-border-strong)] hover:bg-[#181818] active:scale-95 cursor-pointer"
      >
        <Menu className="h-4 w-4" />
 {pendingApprovalCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--route-accent)] px-1 text-[13px] font-semibold text-white shadow-sm">
 {pendingApprovalCount}
          </span>
        )}
      </button>

      <div className="flex items-center gap-2">
        <Me2Emblem variant="mark" className="h-6 w-6" />
        <span className="text-base font-bold tracking-tight text-[#F5F5F5]">
          Me2
        </span>
      </div>

      <UserPill compact />
    </header>
  );
};
