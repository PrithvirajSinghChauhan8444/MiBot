import React from 'react';
import { LoaderCircle, Radio, Square } from 'lucide-react';
import type { EvalTelemetryLiveTurn } from '../../types/evals';
import { formatTelemetryMs } from './telemetryMetrics';

interface TelemetryActiveTurnsProps {
  turns: EvalTelemetryLiveTurn[];
  cancellingTrace: string | null;
  onCancel: (turn: EvalTelemetryLiveTurn) => void;
  error: string | null;
}

export const TelemetryActiveTurns: React.FC<TelemetryActiveTurnsProps> = ({
  turns,
  cancellingTrace,
  onCancel,
  error,
}) => {
  if (turns.length === 0) {
    return (
      <section className="me2-monitor-section me2-monitor-section--active">
        <div className="me2-monitor-section__head">
          <div>
            <h3 className="me2-evals-telemetry__section-title">
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              Active turns
            </h3>
            <p className="me2-monitor-section__desc">
              No turn is executing right now. The next chat request will appear here with live phase, model, tool, and elapsed timing.
            </p>
          </div>
          <span className="me2-monitor-live-pill">idle</span>
        </div>
      </section>
    );
  }

  return (
    <section className="me2-monitor-section me2-monitor-section--active">
      <div className="me2-monitor-section__head">
        <div>
          <h3 className="me2-evals-telemetry__section-title">
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            Active turns
          </h3>
          <p className="me2-monitor-section__desc">
            In-flight execution state, current model/tool activity, and live elapsed progress.
          </p>
        </div>
        <span className="me2-monitor-live-pill" data-active="true">
          <span className="me2-evals-status-dot" aria-hidden="true" />
          {turns.length} in flight
        </span>
      </div>

      {error && (
        <p className="me2-evals-telemetry__error" role="alert">
          {error}
        </p>
      )}

      <div className="me2-monitor-active-grid">
        {turns.map((turn) => {
          const key = turn.traceId || `${turn.sessionId}-${turn.turnId}`;
          const cancelling = cancellingTrace === key;
          const elapsedPercent = Math.min(100, Math.max(3, (turn.elapsedMs / 60_000) * 100));
          const modelPercent =
            turn.activeModelElapsedMs !== null
              ? Math.min(100, Math.max(2, (turn.activeModelElapsedMs / 30_000) * 100))
              : 0;
          return (
            <article key={key} className="me2-monitor-active-card">
              <div className="me2-monitor-active-card__top">
                <div className="me2-monitor-active-card__title">
                  <span className="me2-monitor-active-card__pulse" aria-hidden="true" />
                  <span>{turn.promptPreview || turn.turnId || 'Active turn'}</span>
                </div>
                <button
                  type="button"
                  className="me2-monitor-cancel-btn"
                  disabled={cancelling || !turn.sessionId}
                  onClick={() => onCancel(turn)}
                >
                  {cancelling ? (
                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Square className="h-3 w-3" aria-hidden="true" />
                  )}
                  {cancelling ? 'Cancelling…' : 'Cancel'}
                </button>
              </div>

              <div className="me2-monitor-active-card__badges">
                <span className="me2-monitor-chip me2-monitor-chip--phase">
                  {turn.phase || 'ACTIVE'}
                </span>
                {turn.agent && (
                  <span className="me2-monitor-chip">{turn.agent}</span>
                )}
                {turn.activeModel && (
                  <span className="me2-monitor-chip me2-monitor-chip--mono">
                    {turn.activeModel}
                  </span>
                )}
                {turn.operation && (
                  <span className="me2-monitor-chip">{turn.operation}</span>
                )}
              </div>

              <div className="me2-monitor-progress-row">
                <div className="me2-monitor-progress-row__label">
                  <span>Elapsed {formatTelemetryMs(turn.elapsedMs)}</span>
                  <span>last event {formatTelemetryMs(turn.lastEventAgeMs)} ago</span>
                </div>
                <div className="me2-monitor-progress">
                  <div
                    className="me2-monitor-progress__fill"
                    style={{ width: `${elapsedPercent}%` }}
                  />
                </div>
                {turn.activeModelElapsedMs !== null && (
                  <>
                    <div className="me2-monitor-progress-row__label">
                      <span>Model call {formatTelemetryMs(turn.activeModelElapsedMs)}</span>
                      <span>{turn.activeModel || 'provider'}</span>
                    </div>
                    <div className="me2-monitor-progress me2-monitor-progress--model">
                      <div
                        className="me2-monitor-progress__fill"
                        style={{ width: `${modelPercent}%` }}
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="me2-monitor-active-card__stats">
                <div>
                  <span>Model calls</span>
                  <strong>{turn.modelCallCount}</strong>
                </div>
                <div>
                  <span>Tool calls</span>
                  <strong>{turn.toolCallCount}</strong>
                </div>
                <div>
                  <span>Session</span>
                  <strong className="me2-monitor-mono">{turn.sessionId || '—'}</strong>
                </div>
                <div>
                  <span>Turn</span>
                  <strong className="me2-monitor-mono">{turn.turnId || '—'}</strong>
                </div>
              </div>

              {(turn.activeTool || turn.activeSubtask) && (
                <div className="me2-monitor-active-card__activity">
                  {turn.activeTool && (
                    <span>
                      <span className="me2-monitor-activity-label">Tool</span>
                      {turn.activeTool}
                    </span>
                  )}
                  {turn.activeSubtask && (
                    <span>
                      <span className="me2-monitor-activity-label">Subtask</span>
                      {turn.activeSubtask}
                    </span>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
};
