import React from 'react';
import { ChevronRight, ShieldCheck } from 'lucide-react';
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
      className="me2-daemon-row"
    >
      <span className="me2-daemon-row__icon" aria-hidden="true">
        <Icon className="h-[18px] w-[18px]" />
      </span>

      <span className="me2-daemon-row__body">
        <span className="me2-daemon-row__title-line">
          <span className="me2-daemon-row__name">{displayName}</span>
          <span
            className={`me2-tools-tag me2-tools-tag--${daemonBadgeTone(daemon)}`}
          >
            <span className="me2-daemons-state-dot" aria-hidden="true" />
            {stateLabel}
          </span>
          {!daemon.controllable && (
            <span className="me2-daemon-row__core">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              core
            </span>
          )}
        </span>
        <span className="me2-daemon-row__detail">{detail}</span>
        <span className="me2-daemon-row__id">{daemon.name}</span>
      </span>

      <span className="me2-daemon-row__chevron" aria-hidden="true">
        <ChevronRight className="h-4 w-4" />
      </span>
    </button>
  );
};
