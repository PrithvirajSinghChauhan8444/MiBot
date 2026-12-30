import React from 'react';
import { Activity } from 'lucide-react';
import type { EvalTelemetryTurn } from '../../types/evals';
import {
  formatTelemetryCompact,
  formatTelemetryMs,
  formatTelemetryTime,
  telemetryOutcome,
} from './telemetryMetrics';

interface TelemetryRecentTurnsProps {
  turns: EvalTelemetryTurn[];
  totalRecent: number;
  completedTurns: number;
  failedTurns: number;
  cancelledTurns: number;
}

function usageLabel(turn: EvalTelemetryTurn): string {
  if (turn.usageSource === 'provider' || turn.usageSource === 'partial') {
    return `${formatTelemetryCompact(turn.promptTokens)} in / ${formatTelemetryCompact(turn.completionTokens)} out`;
  }
  return 'provider unavailable';
}

function outcomeTone(status: string): 'emerald' | 'amber' | 'rose' | 'neutral' {
  const outcome = telemetryOutcome(status);
  if (outcome === 'ok') return 'emerald';
  if (outcome === 'cancelled') return 'amber';
  return 'rose';
}

export const TelemetryRecentTurns: React.FC<TelemetryRecentTurnsProps> = ({
  turns,
  totalRecent,
  completedTurns,
  failedTurns,
  cancelledTurns,
}) => {
  const maxTotal = Math.max(1, ...turns.map((turn) => turn.totalMs));

  return (
    <section className="me2-monitor-section">
      <div className="me2-monitor-section__head">
        <div>
          <h3 className="me2-evals-telemetry__section-title">
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            Recent completed turns
          </h3>
          <p className="me2-monitor-section__desc">
            Showing {turns.length} of {totalRecent} persisted turn{turns.length === 1 ? '' : 's'} ·{' '}
            {completedTurns} ok · {failedTurns} failed · {cancelledTurns} cancelled
          </p>
        </div>
      </div>

      {turns.length === 0 ? (
        <div className="me2-evals-chart__empty me2-monitor-inline-empty">
          <p className="me2-evals-chart__empty-desc">
            No completed turns match the current time window and status filter.
          </p>
        </div>
      ) : (
        <div className="me2-monitor-recent">
          <div className="me2-monitor-recent__head">
            <span>Prompt</span>
            <span>Status</span>
            <span>Model</span>
            <span>Total latency</span>
            <span>First feedback</span>
            <span>TTFT</span>
            <span>Calls</span>
            <span>Tokens</span>
            <span>Finished</span>
          </div>
          {turns.map((turn) => {
            const tone = outcomeTone(turn.status);
            const widthPct = Math.max(3, (turn.totalMs / maxTotal) * 100);
            return (
              <article
                key={turn.traceId || `${turn.sessionId}-${turn.turnId}`}
                className="me2-monitor-recent__row"
              >
                <span className="me2-monitor-recent__prompt" title={turn.promptPreview}>
                  {turn.promptPreview || turn.turnId || 'Untitled turn'}
                </span>
                <span className={`me2-evals-telemetry__status-text is-${tone}`}>
                  <span className="me2-evals-status-dot" aria-hidden="true" />
                  {turn.status || 'unknown'}
                </span>
                <span className="me2-monitor-recent__model" title={turn.modelName}>
                  {turn.modelName || 'unavailable'}
                </span>
                <span className="me2-monitor-recent__latency">
                  <strong>{formatTelemetryMs(turn.totalMs)}</strong>
                  <span className="me2-monitor-recent__bar" aria-hidden="true">
                    <span
                      className="me2-monitor-recent__bar-fill"
                      style={{ width: `${widthPct}%` }}
                    />
                  </span>
                </span>
                <span className="me2-monitor-recent__metric">
                  {formatTelemetryMs(turn.firstStatusMs)}
                </span>
                <span className="me2-monitor-recent__metric">
                  {formatTelemetryMs(turn.firstVisibleTokenMs)}
                </span>
                <span className="me2-monitor-recent__metric">
                  {turn.modelCallCount}m / {turn.toolCallCount}t
                </span>
                <span
                  className="me2-evals-telemetry__tokens"
                  data-usage={turn.usageSource}
                >
                  {usageLabel(turn)}
                </span>
                <span className="me2-monitor-recent__metric">
                  {formatTelemetryTime(turn.finishedAt, true) || '—'}
                </span>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
