import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { TelegramInstallJob } from '../../api/integrations';

interface TelegramInstallProgressProps {
  job: TelegramInstallJob | null;
  onCancel?: () => void;
}

export const TelegramInstallProgress: React.FC<TelegramInstallProgressProps> = ({
  job,
  onCancel,
}) => {
  const logsRef = useRef<HTMLPreElement | null>(null);
  const logCount = job?.logs?.length ?? 0;

  useEffect(() => {
    const element = logsRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [logCount]);

  if (!job || job.phase === 'idle' || !job.phase) return null;
  const progress = Math.max(0, Math.min(100, Number.isFinite(job.progress) ? job.progress : 0));
  const state = job.running
    ? 'running'
    : job.phase === 'error'
      ? 'error'
      : job.phase === 'cancelled'
        ? 'cancelled'
        : 'done';
  const cancelling = job.phase === 'cancelling';

  return (
    <div className="me2-telegram-install-progress" data-state={state}>
      <div className="me2-telegram-install-progress__row">
        <span className="me2-telegram-install-progress__label">
          {job.message || 'Installing telegram-mcp…'}
        </span>
        <span className="me2-telegram-install-progress__meta">
          {job.running && onCancel && (
            <button
              type="button"
              className="me2-tools-btn me2-tools-btn--ghost me2-tools-btn--sm me2-telegram-install-cancel"
              onClick={onCancel}
              disabled={cancelling}
            >
              <X className="h-3 w-3" aria-hidden="true" />
              {cancelling ? 'Cancelling…' : 'Cancel'}
            </button>
          )}
          <span className="me2-telegram-install-progress__pct">{progress}%</span>
        </span>
      </div>
      <div
        className="me2-telegram-install-progress__track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
        aria-label="Telegram Personal Account installation progress"
      >
        <span
          className="me2-telegram-install-progress__bar"
          data-state={state}
          style={{ width: `${progress}%` }}
        />
      </div>
      {job.logs && job.logs.length > 0 && (
        <pre ref={logsRef} className="me2-telegram-install-logs">
          {job.logs.join('\n')}
        </pre>
      )}
      {job.error && (
        <p className="me2-telegram-feedback me2-telegram-feedback--error" role="alert">
          {job.error}
        </p>
      )}
    </div>
  );
};
