import React from 'react';
import {
  Activity,
  Clock3,
  Cpu,
  Database,
  Radio,
  Timer,
  Zap,
} from 'lucide-react';
import type { EvalTelemetry, EvalTelemetryTurn } from '../../types/evals';

interface TelemetryMonitorPanelProps {
  telemetry: EvalTelemetry | null;
}

function formatMs(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  if (value >= 1000) return `${(value / 1000).toFixed(2)}s`;
  return `${Math.round(value)}ms`;
}

function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined) return 'unavailable';
  return value.toLocaleString('en-US');
}

function formatCompact(value: number | null): string {
  if (value === null) return 'n/a';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return `${value}`;
}

function formatCapturedAt(value: string): string {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function statusTone(status: string): 'emerald' | 'amber' | 'rose' | 'neutral' {
  if (status === 'ok' || status === 'passed') return 'emerald';
  if (status === 'cancelled') return 'amber';
  if (status === 'error' || status === 'failed') return 'rose';
  return 'neutral';
}

function usageLabel(turn: EvalTelemetryTurn): string {
  if (turn.usageSource === 'provider' || turn.usageSource === 'partial') {
    return `${formatNumber(turn.promptTokens)} in / ${formatNumber(turn.completionTokens)} out`;
  }
  return 'provider unavailable';
}

function formatScore(value: number): string {
  return Number.isFinite(value) ? value.toFixed(2) : '—';
}

export const TelemetryMonitorPanel: React.FC<TelemetryMonitorPanelProps> = ({
  telemetry,
}) => {
  const hasRecent = (telemetry?.recentTurns ?? 0) > 0;
  const hasLive = (telemetry?.liveTurnCount ?? 0) > 0;
  const rag = telemetry?.rag ?? null;
  const hasRag =
    rag !== null && rag.enabled && (rag.retrievals > 0 || rag.indexEvents > 0);
  const hasAny = hasRecent || hasLive || hasRag;

  const statCards = telemetry
    ? [
        {
          id: 'latency',
          label: 'Turn latency',
          value: formatMs(telemetry.medianTotalMs),
          detail: `median · p95 ${formatMs(telemetry.p95TotalMs)}`,
          Icon: Timer,
        },
        {
          id: 'planning',
          label: 'Planning',
          value: formatMs(telemetry.medianPlanningMs),
          detail: `median · p95 ${formatMs(telemetry.p95PlanningMs)}`,
          Icon: Activity,
        },
        {
          id: 'first-status',
          label: 'First feedback',
          value: formatMs(telemetry.medianFirstStatusMs),
          detail: `median · p95 ${formatMs(telemetry.p95FirstStatusMs)}`,
          Icon: Zap,
        },
        {
          id: 'ttft',
          label: 'First visible token',
          value: formatMs(telemetry.medianTtftMs),
          detail: `median · p95 ${formatMs(telemetry.p95TtftMs)}`,
          Icon: Timer,
        },
        {
          id: 'queue',
          label: 'Queue wait',
          value: formatMs(telemetry.medianQueueWaitMs),
          detail: `median · p95 ${formatMs(telemetry.p95QueueWaitMs)}`,
          Icon: Clock3,
        },
        {
          id: 'calls',
          label: 'Avg calls / turn',
          value: `${telemetry.avgModelCalls.toFixed(1)} / ${telemetry.avgToolCalls.toFixed(1)}`,
          detail: 'model / tool calls',
          Icon: Cpu,
        },
        {
          id: 'tokens',
          label: 'Provider tokens',
          value:
            telemetry.totalPromptTokens === null &&
            telemetry.totalCompletionTokens === null
              ? 'unavailable'
              : `${formatCompact(telemetry.totalPromptTokens)} / ${formatCompact(telemetry.totalCompletionTokens)}`,
          detail: `${telemetry.tokenTurnCount} turns with usage · ${telemetry.unavailableUsageTurns} unavailable`,
          Icon: Database,
        },
      ]
    : [];

  return (
    <section className="me2-tools-panel me2-evals-telemetry">
      <div className="me2-evals-chart__head">
        <div>
          <h2 className="me2-evals-chart__title">Turn telemetry</h2>
          <p className="me2-evals-chart__desc">
            Phase timings, token usage, and recent turns from persisted JSONL records.
          </p>
        </div>

        <div className="me2-evals-telemetry__status">
          <span className="me2-evals-telemetry__source">
            <span
              className={`me2-evals-status-dot ${
                telemetry?.enabled === false ? 'is-muted' : 'is-live'
              }`}
              aria-hidden="true"
            />
            {telemetry?.enabled === false
              ? 'Telemetry disabled'
              : telemetry?.capturedAt
                ? `JSONL updated ${formatCapturedAt(telemetry.capturedAt)}`
                : 'JSONL telemetry'}
          </span>
          {telemetry && (
            <span className="me2-evals-telemetry__count">
              {telemetry.recentTurns} recent · {telemetry.liveTurnCount} live
            </span>
          )}
        </div>
      </div>

      <div className="me2-evals-chart__body">
        {telemetry?.enabled === false ? (
          <div className="me2-evals-chart__empty">
            <p className="me2-evals-chart__empty-title">
              Telemetry is disabled in configuration
            </p>
            <p className="me2-evals-chart__empty-desc">
              Enable <code>telemetry.enabled</code> in config/system.json to
              capture real turn spans and summaries. No files are written while
              disabled.
            </p>
          </div>
        ) : !hasAny ? (
          <div className="me2-evals-chart__empty">
            <p className="me2-evals-chart__empty-title">
              No real telemetry captured yet
            </p>
            <p className="me2-evals-chart__empty-desc">
              Run a chat turn with telemetry enabled. Per-turn latency, first
              feedback, TTFT, model calls, and token usage will appear here
              automatically.
            </p>
          </div>
        ) : (
          <div className="me2-evals-telemetry__content">
            {hasRecent && (
              <div className="me2-evals-telemetry__stats">
                {statCards.map(({ id, label, value, detail, Icon }) => (
                  <article
                    key={id}
                    className="me2-evals-telemetry__stat"
                  >
                    <span
                      className="me2-evals-telemetry__stat-icon"
                      aria-hidden="true"
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="me2-evals-telemetry__stat-copy">
                      <div className="me2-evals-telemetry__stat-label">
                        {label}
                      </div>
                      <div className="me2-evals-telemetry__stat-value">
                        {value}
                      </div>
                      <div className="me2-evals-telemetry__stat-detail">
                        {detail}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {hasLive && telemetry && (
              <div className="me2-evals-telemetry__section me2-evals-telemetry__section--active">
                <div className="me2-evals-telemetry__section-head">
                  <h3 className="me2-evals-telemetry__section-title">
                    <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                    Active turns
                  </h3>
                  <span className="me2-evals-telemetry__section-note">
                    {telemetry.liveTurnCount} in flight
                  </span>
                </div>
                <div className="me2-evals-telemetry__live-list">
                  {telemetry.liveTurns.map((turn) => (
                    <article
                      key={turn.traceId || `${turn.sessionId}-${turn.turnId}`}
                      className="me2-evals-telemetry__live-turn"
                    >
                      <div className="me2-evals-telemetry__live-main">
                        <span className="me2-evals-telemetry__prompt">
                          {turn.promptPreview || turn.turnId || 'Active turn'}
                        </span>
                        <div className="me2-evals-telemetry__badges">
                          <span className="me2-evals-telemetry__phase">
                            {turn.phase || 'ACTIVE'}
                          </span>
                          {turn.agent && (
                            <span className="me2-evals-telemetry__agent">
                              {turn.agent}
                            </span>
                          )}
                          {turn.activeModel && (
                            <span className="me2-evals-telemetry__model-tag">
                              {turn.activeModel}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="me2-evals-telemetry__live-metrics">
                        <span>
                          elapsed <strong>{formatMs(turn.elapsedMs)}</strong>
                        </span>
                        {turn.activeModelElapsedMs !== null && (
                          <span>
                            model call{' '}
                            <strong>
                              {formatMs(turn.activeModelElapsedMs)}
                            </strong>
                          </span>
                        )}
                        <span>
                          last event <strong>{formatMs(turn.lastEventAgeMs)}</strong>
                        </span>
                        <span>
                          calls{' '}
                          <strong>
                            {turn.modelCallCount}m / {turn.toolCallCount}t
                          </strong>
                        </span>
                      </div>
                      {(turn.activeTool || turn.activeSubtask) && (
                        <div className="me2-evals-telemetry__live-active">
                          {turn.activeTool && (
                            <span>Tool: {turn.activeTool}</span>
                          )}
                          {turn.activeSubtask && (
                            <span>Subtask: {turn.activeSubtask}</span>
                          )}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </div>
            )}

            {hasRag && rag && (
              <div className="me2-evals-telemetry__section me2-evals-telemetry__section--rag">
                <div className="me2-evals-telemetry__section-head">
                  <h3 className="me2-evals-telemetry__section-title">
                    <Database className="h-3.5 w-3.5" aria-hidden="true" />
                    Memory RAG retrieval
                  </h3>
                  <span className="me2-evals-telemetry__section-note">
                    {rag.retrievals} retrieval
                    {rag.retrievals === 1 ? '' : 's'} · {rag.indexEvents}{' '}
                    index ops · {rag.storedFacts} stored · {rag.deletedFacts}{' '}
                    deleted
                  </span>
                </div>

                {rag.retrievals > 0 && (
                  <div className="me2-evals-telemetry__stats me2-evals-telemetry__stats--rag">
                    <article className="me2-evals-telemetry__stat">
                      <div className="me2-evals-telemetry__stat-copy">
                        <div className="me2-evals-telemetry__stat-label">
                          Retrieval latency
                        </div>
                        <div className="me2-evals-telemetry__stat-value">
                          {formatMs(rag.medianTotalMs)}
                        </div>
                        <div className="me2-evals-telemetry__stat-detail">
                          median · p95 {formatMs(rag.p95TotalMs)}
                        </div>
                      </div>
                    </article>
                    <article className="me2-evals-telemetry__stat">
                      <div className="me2-evals-telemetry__stat-copy">
                        <div className="me2-evals-telemetry__stat-label">
                          Embed / index
                        </div>
                        <div className="me2-evals-telemetry__stat-value">
                          {formatMs(rag.medianEmbedMs)} /{' '}
                          {formatMs(rag.medianIndexMs)}
                        </div>
                        <div className="me2-evals-telemetry__stat-detail">
                          median · p95 embed {formatMs(rag.p95EmbedMs)}
                        </div>
                      </div>
                    </article>
                    <article className="me2-evals-telemetry__stat">
                      <div className="me2-evals-telemetry__stat-copy">
                        <div className="me2-evals-telemetry__stat-label">
                          Zero-result rate
                        </div>
                        <div className="me2-evals-telemetry__stat-value">
                          {rag.zeroResultRatePct.toFixed(1)}%
                        </div>
                        <div className="me2-evals-telemetry__stat-detail">
                          {rag.zeroResultRetrievals} of {rag.retrievals} queries
                        </div>
                      </div>
                    </article>
                    <article className="me2-evals-telemetry__stat">
                      <div className="me2-evals-telemetry__stat-copy">
                        <div className="me2-evals-telemetry__stat-label">
                          Chunks / top score
                        </div>
                        <div className="me2-evals-telemetry__stat-value">
                          {rag.avgChunksReturned.toFixed(1)} ·{' '}
                          {formatScore(rag.avgTopScore)}
                        </div>
                        <div className="me2-evals-telemetry__stat-detail">
                          avg returned · avg top similarity
                        </div>
                      </div>
                    </article>
                  </div>
                )}

                {rag.recentRetrievals.length > 0 && (
                  <div className="me2-evals-telemetry__model-list">
                    {rag.recentRetrievals.map((row, index) => (
                      <article
                        key={`${row.timestamp}-${index}`}
                        className="me2-evals-telemetry__model-row"
                      >
                        <div className="me2-evals-telemetry__model-copy">
                          <span className="me2-evals-telemetry__prompt">
                            {row.queryPreview || 'Empty query'}
                          </span>
                          <span className="me2-evals-telemetry__model-meta">
                            {row.category || 'all categories'} ·{' '}
                            {formatCapturedAt(row.timestamp)}
                            {row.status !== 'ok'
                              ? ` · ${row.status}`
                              : ''}
                          </span>
                        </div>
                        <div className="me2-evals-telemetry__model-stats">
                          <span>
                            {row.chunksReturned} chunk
                            {row.chunksReturned === 1 ? '' : 's'}
                          </span>
                          <span>top {formatScore(row.topScore)}</span>
                          <span>embed {formatMs(row.embedLatencyMs)}</span>
                          <span>total {formatMs(row.totalLatencyMs)}</span>
                        </div>
                      </article>
                    ))}
                  </div>
                )}

                {rag.error && (
                  <p className="me2-evals-telemetry__error" role="alert">
                    RAG telemetry warning: {rag.error}
                  </p>
                )}
              </div>
            )}

            {telemetry && telemetry.models.length > 0 && (
              <div className="me2-evals-telemetry__section me2-evals-telemetry__section--models">
                <div className="me2-evals-telemetry__section-head">
                  <h3 className="me2-evals-telemetry__section-title">
                    <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                    Models seen in telemetry
                  </h3>
                </div>
                <div className="me2-evals-telemetry__model-list">
                  {telemetry.models.map((model) => (
                    <article
                      key={model.modelId}
                      className="me2-evals-telemetry__model-row"
                    >
                      <div className="me2-evals-telemetry__model-copy">
                        <span className="me2-evals-telemetry__model-name">
                          {model.modelId}
                        </span>
                        <span className="me2-evals-telemetry__model-meta">
                          {model.turns} turn{model.turns === 1 ? '' : 's'}
                          {model.failedTurns > 0
                            ? ` · ${model.failedTurns} failed`
                            : ''}
                        </span>
                      </div>
                      <div className="me2-evals-telemetry__model-stats">
                        <span>avg {formatMs(model.avgTotalMs)}</span>
                        <span>first {formatMs(model.medianFirstStatusMs)}</span>
                        <span>TTFT {formatMs(model.medianTtftMs)}</span>
                        <span>
                          tokens{' '}
                          {formatCompact(model.promptTokens)} in /{' '}
                          {formatCompact(model.completionTokens)} out
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            )}

            {hasRecent && telemetry && (
              <div className="me2-evals-telemetry__section me2-evals-telemetry__section--recent">
                <div className="me2-evals-telemetry__section-head">
                  <h3 className="me2-evals-telemetry__section-title">
                    <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                    Recent completed turns
                  </h3>
                  <span className="me2-evals-telemetry__section-note">
                    {telemetry.completedTurns} ok · {telemetry.failedTurns}{' '}
                    failed/cancelled
                  </span>
                </div>

                <div className="me2-evals-telemetry__recent">
                  <div className="me2-evals-telemetry__recent-head">
                    <span>Prompt</span>
                    <span>Status</span>
                    <span>Model</span>
                    <span>Total</span>
                    <span>Planning</span>
                    <span>Feedback / TTFT</span>
                    <span>Calls</span>
                    <span>Tokens</span>
                  </div>
                  {telemetry.recent.map((turn) => (
                    <article
                      key={turn.traceId || `${turn.sessionId}-${turn.turnId}`}
                      className="me2-evals-telemetry__recent-row"
                    >
                      <span
                        className="me2-evals-telemetry__prompt"
                        title={turn.promptPreview}
                      >
                        {turn.promptPreview || turn.turnId || 'Untitled turn'}
                      </span>
                      <span
                        className={`me2-evals-telemetry__status-text is-${statusTone(
                          turn.status
                        )}`}
                      >
                        <span className="me2-evals-status-dot" aria-hidden="true" />
                        {turn.status || 'unknown'}
                      </span>
                      <span
                        className="me2-evals-telemetry__model-name"
                        title={turn.modelName}
                      >
                        {turn.modelName || 'unavailable'}
                      </span>
                      <span className="me2-evals-telemetry__metric">
                        {formatMs(turn.totalMs)}
                      </span>
                      <span className="me2-evals-telemetry__metric">
                        {formatMs(turn.planningMs)}
                      </span>
                      <span className="me2-evals-telemetry__metric">
                        {formatMs(turn.firstStatusMs)} / {formatMs(turn.firstVisibleTokenMs)}
                      </span>
                      <span className="me2-evals-telemetry__metric">
                        {turn.modelCallCount}m / {turn.toolCallCount}t
                      </span>
                      <span
                        className="me2-evals-telemetry__tokens"
                        data-usage={turn.usageSource}
                      >
                        {usageLabel(turn)}
                      </span>
                    </article>
                  ))}
                </div>
              </div>
            )}

            {telemetry?.error && (
              <p className="me2-evals-telemetry__error" role="alert">
                Telemetry query warning: {telemetry.error}
              </p>
            )}

            {telemetry && (
              <p className="me2-evals-telemetry__footnote">
                {hasRecent &&
                  `Totals cover the last ${telemetry.recentTurns} persisted turn${
                    telemetry.recentTurns === 1 ? '' : 's'
                  }. `}
                {hasRag && rag &&
                  `RAG totals cover the last ${rag.recentWindow} retrieval/index events. `}
                Missing provider values stay explicitly marked unavailable.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
