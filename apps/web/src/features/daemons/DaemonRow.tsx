import React from 'react';
import { ChevronRight, ShieldCheck } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import type { DaemonInfo } from '../../types/daemons';
import {
  daemonBadgeTone,
  formatDaemonName,
  formatDaemonState,
  getDaemonIcon,
} from './daemonPresentation';

interface DaemonRowProps {
  daemon: DaemonInfo;
  onOpen: () => void;
}

export const DaemonRow: React.FC<DaemonRowProps> = ({ daemon, onOpen }) => {
  const Icon = getDaemonIcon(daemon.name);
  const displayName = formatDaemonName(daemon.name);
  const stateLabel = formatDaemonState(daemon.state);
  const detail =
    daemon.detail || 'Background service managed by the Me2 runtime.';

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open ${displayName} details`}
      className="group flex w-full items-start gap-3 rounded-2xl border border-line bg-surface-input p-4 text-left transition-colors hover:border-line-strong hover:bg-surface-elevated focus-visible:border-[var(--route-accent-border-strong)] focus-visible:outline-none cursor-pointer"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-elevated text-[var(--route-accent)]">
        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-[17px] font-semibold text-ink">
            {displayName}
          </span>
          <Badge tone={daemonBadgeTone(daemon)}>
            <span
              className="h-1.5 w-1.5 rounded-full bg-current"
              aria-hidden="true"
            />
            {stateLabel}
          </Badge>
          {!daemon.controllable && (
            <span className="inline-flex items-center gap-1 text-[13px] font-medium text-ink-faint">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              core
            </span>
          )}
        </span>
        <span className="mt-1 block break-words text-[15px] leading-relaxed text-ink-muted">
          {detail}
        </span>
        <span className="mt-1 block font-mono text-[13px] text-ink-faint">
          {daemon.name}
        </span>
      </span>

      <ChevronRight
        className="mt-2 h-4 w-4 shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink-muted"
        aria-hidden="true"
      />
    </button>
  );
};
