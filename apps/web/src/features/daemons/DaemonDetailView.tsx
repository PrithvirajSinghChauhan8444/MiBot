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
    <div className="me2-daemons-detail">
      <header className="me2-daemons-detail-header">
        <button
          type="button"
          onClick={onBack}
          className="me2-daemons-back"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          All daemons
        </button>

        <div className="me2-daemons-detail-top">
          <div className="me2-daemons-detail-identity">
            <span className="me2-daemons-detail-icon" aria-hidden="true">
              <Icon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="me2-daemons-detail-title-row">
                <h1 className="me2-daemons-detail-title">{displayName}</h1>
                <span
                  className={`me2-tools-tag me2-tools-tag--${daemonBadgeTone(
                    daemon
                  )}`}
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
              </div>
              <p className="me2-daemons-detail-detail">{detail}</p>
              <p className="me2-daemons-detail-id">{daemon.name}</p>
            </div>
          </div>

          {daemon.controllable && (
            <div className="me2-daemons-detail-actions">
              {pending && (
                <LoaderCircle
                  className="h-4 w-4 animate-spin text-[var(--tools-ink-muted)]"
                  aria-hidden="true"
                />
              )}
              {canStart && (
                <button
                  type="button"
                  className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
                  disabled={busy}
                  onClick={() => onAction('start')}
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Start
                </button>
              )}
              {canStop && (
                <>
                  <button
                    type="button"
                    className="me2-tools-btn me2-tools-btn--danger me2-tools-btn--sm"
                    disabled={busy}
                    onClick={() => onAction('stop')}
                  >
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    Stop
                  </button>
                  <button
                    type="button"
                    className="me2-tools-btn me2-tools-btn--secondary me2-tools-btn--sm"
                    disabled={busy}
                    onClick={() => onAction('restart')}
                  >
                    <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Restart
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {error && (
          <div role="alert" className="me2-daemons-alert">
            <span className="me2-daemons-alert__body">
              <TriangleAlert
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              {error}
            </span>
            <button
              type="button"
              onClick={onRetry}
              className="me2-daemons-alert__retry"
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
        <div className="me2-daemons-detail-body me2-scroll">
          <section className="me2-tools-panel me2-daemons-runtime">
            <h2 className="me2-tools-panel__title">Runtime details</h2>
            <p className="me2-tools-panel__desc">
              This service runs quietly in the background. Its status is
              refreshed with the rest of the runtime, and dedicated interaction
              panels will appear here as this daemon gains them.
            </p>
            <dl className="me2-daemons-meta-grid">
              <div className="me2-daemons-meta-tile">
                <dt className="me2-daemons-meta-tile__label">State</dt>
                <dd className="me2-daemons-meta-tile__value">{stateLabel}</dd>
              </div>
              <div className="me2-daemons-meta-tile">
                <dt className="me2-daemons-meta-tile__label">Active</dt>
                <dd className="me2-daemons-meta-tile__value">
                  {daemon.active ? 'Yes' : 'No'}
                </dd>
              </div>
              <div className="me2-daemons-meta-tile">
                <dt className="me2-daemons-meta-tile__label">Service ID</dt>
                <dd className="me2-daemons-meta-tile__value me2-daemons-meta-tile__value--mono">
                  {daemon.name}
                </dd>
              </div>
              <div className="me2-daemons-meta-tile">
                <dt className="me2-daemons-meta-tile__label">Lifecycle</dt>
                <dd className="me2-daemons-meta-tile__value">
                  {daemon.controllable
                    ? 'Controllable'
                    : 'Managed by core runtime'}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      )}
    </div>
  );
};
