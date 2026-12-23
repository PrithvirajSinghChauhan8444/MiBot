import React from 'react';
import {
  ArrowLeft,
  LoaderCircle,
  Play,
  RotateCw,
  ShieldCheck,
  Square,
  TriangleAlert,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import type { DaemonAction, DaemonInfo } from '../../types/daemons';
import {
  daemonBadgeTone,
  formatDaemonName,
  formatDaemonState,
  getDaemonIcon,
} from './daemonPresentation';
import { GmailWatcherPanel } from './GmailWatcherPanel';
import { SchedulerDaemonPanel } from './SchedulerDaemonPanel';

interface DaemonDetailViewProps {
  daemon: DaemonInfo;
  pending: boolean;
  disabled: boolean;
  error: string | null;
  onAction: (action: DaemonAction) => void;
  onBack: () => void;
  onRetry: () => void;
}

export const DaemonDetailView: React.FC<DaemonDetailViewProps> = ({
  daemon,
  pending,
  disabled,
  error,
  onAction,
  onBack,
  onRetry,
}) => {
  const Icon = getDaemonIcon(daemon.name);
  const displayName = formatDaemonName(daemon.name);
  const stateLabel = formatDaemonState(daemon.state);
  const busy = pending || disabled;
  const canStart = daemon.controllable && !daemon.active;
  const canStop = daemon.controllable && daemon.active;
  const detail =
    daemon.detail || 'Background service managed by the Me2 runtime.';

  return (
    <>
      <header className="shrink-0 border-b border-[#303030] pb-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-[14px] font-medium text-[#A6A6A6] transition-colors hover:text-[#F5F5F5] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          All daemons
        </button>

        <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#303030] bg-[#1D1D1D] text-[var(--route-accent)]">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[22px] font-semibold tracking-tight text-[#F5F5F5]">
                  {displayName}
                </h1>
                <Badge tone={daemonBadgeTone(daemon)}>
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-current"
                    aria-hidden="true"
                  />
                  {stateLabel}
                </Badge>
                {!daemon.controllable && (
                  <span className="inline-flex items-center gap-1 text-[13px] font-medium text-[#7A7A7A]">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    core
                  </span>
                )}
              </div>
              <p className="mt-0.5 break-words text-[15px] leading-relaxed text-[#A6A6A6]">
                {detail}
              </p>
              <p className="mt-0.5 font-mono text-[13px] text-[#6E6E6E]">
                {daemon.name}
              </p>
            </div>
          </div>

          {daemon.controllable && (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {pending && (
                <LoaderCircle
                  className="h-4 w-4 animate-spin text-[#A6A6A6]"
                  aria-hidden="true"
                />
              )}
              {canStart && (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={busy}
                  onClick={() => onAction('start')}
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Start
                </Button>
              )}
              {canStop && (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => onAction('stop')}
                  >
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    Stop
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => onAction('restart')}
                  >
                    <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Restart
                  </Button>
                </>
              )}
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#4A2320] bg-[#1A0F0E] px-4 py-2.5 text-[14px] text-[#FFB4AC]"
          >
            <span className="flex items-start gap-2">
              <TriangleAlert
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              {error}
            </span>
            <button
              type="button"
              onClick={onRetry}
              className="rounded-lg px-2 py-1 text-[13px] font-medium text-[#FFD0CA] transition-colors hover:bg-[#2A1715] cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}
      </header>

      {daemon.name === 'gmail-watcher' ? (
        <GmailWatcherPanel />
      ) : daemon.name === 'scheduler-daemon' ? (
        <SchedulerDaemonPanel />
      ) : (
        <div className="me2-scroll min-h-0 flex-1 overflow-y-auto pt-3 pr-1">
          <div className="rounded-2xl border border-[#303030] bg-[#141414] p-4">
            <h2 className="text-[17px] font-semibold text-[#F5F5F5]">
              Runtime details
            </h2>
            <p className="mt-1 max-w-2xl text-[14px] leading-relaxed text-[#A6A6A6]">
              This service runs quietly in the background. Its status is
              refreshed with the rest of the runtime, and dedicated interaction
              panels will appear here as this daemon gains them.
            </p>
            <dl className="mt-4 grid grid-cols-1 gap-2 text-[14px] sm:grid-cols-2">
              <div className="rounded-xl border border-[#303030] bg-[#1C1C1C] px-3 py-2.5">
                <dt className="text-[13px] font-medium text-[#8F8F8F]">
                  State
                </dt>
                <dd className="mt-0.5 font-medium text-[#F5F5F5]">
                  {stateLabel}
                </dd>
              </div>
              <div className="rounded-xl border border-[#303030] bg-[#1C1C1C] px-3 py-2.5">
                <dt className="text-[13px] font-medium text-[#8F8F8F]">
                  Active
                </dt>
                <dd className="mt-0.5 font-medium text-[#F5F5F5]">
                  {daemon.active ? 'Yes' : 'No'}
                </dd>
              </div>
              <div className="rounded-xl border border-[#303030] bg-[#1C1C1C] px-3 py-2.5">
                <dt className="text-[13px] font-medium text-[#8F8F8F]">
                  Service ID
                </dt>
                <dd className="mt-0.5 break-all font-mono text-[13px] font-medium text-[#F5F5F5]">
                  {daemon.name}
                </dd>
              </div>
              <div className="rounded-xl border border-[#303030] bg-[#1C1C1C] px-3 py-2.5">
                <dt className="text-[13px] font-medium text-[#8F8F8F]">
                  Lifecycle
                </dt>
                <dd className="mt-0.5 font-medium text-[#F5F5F5]">
                  {daemon.controllable
                    ? 'Controllable'
                    : 'Managed by core runtime'}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </>
  );
};
