import React, { useMemo, useState } from 'react';
import {
  Activity,
  Clock3,
  Cpu,
  Download,
  Pause,
  Play,
  RefreshCw,
  Timer,
  Zap,
} from 'lucide-react';
import { cancelTurn } from '../../api/sessions';
import type { EvalTelemetry, EvalTelemetryLiveTurn } from '../../types/evals';
import { MonitorLineChart, MonitorStackedBarChart } from './MonitoringCharts';
import { TelemetryActiveTurns } from './TelemetryActiveTurns';
import { TelemetryRagSection } from './TelemetryRagSection';
import { TelemetryOperationsSection } from './TelemetryOperationsSection';
import { TelemetryRecentTurns } from './TelemetryRecentTurns';
import { TelemetrySystemSection } from './TelemetrySystemSection';
import {
  backendSeriesToDerived,
  buildDerivedBuckets,
  buildOutcomeCounts,
  filterTelemetryTurns,
  formatTelemetryCompact,
  formatTelemetryMs,
  formatTelemetryTime,
  type TelemetryStatusFilter,
  type TelemetryWindowMinutes,
} from './telemetryMetrics';

interface TelemetryMonitorPanelProps {
  telemetry: EvalTelemetry | null;
  live: boolean;
  refreshing: boolean;
  onToggleLive: () => void;
  onRefresh: () => void;
}

const WINDOWS: Array<{ id: TelemetryWindowMinutes; label: string }> = [
  { id: 5, label: '5m' },
  { id: 15, label: '15m' },
  { id: 60, label: '1h' },
  { id: 0, label: 'All' },
];

const STATUS_FILTERS: Array<{ id: TelemetryStatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'ok', label: 'Ok' },
  { id: 'error', label: 'Failed' },
  { id: 'cancelled', label: 'Cancelled' },
];

function OutcomeDonut({
  ok,
  failed,
  cancelled,
  successRatePct,
}: {
  ok: number;
  failed: number;
  cancelled: number;
  successRatePct: number;
}) {
  const total = ok + failed + cancelled;
  const radius = 15.9155;
  const circumference = 100;
  const segments = [
    { key: 'ok', value: ok, color: 'var(--tools-emerald)' },
    { key: 'failed', value: failed, color: 'var(--tools-rose)' },
    { key: 'cancelled', value: cancelled, color: 'var(--tools-amber)' },
  ].filter((segment) => segment.value > 0);
  let offset = 0;

  return (
    <div className="me2-monitor-outcomes">
      <div className="me2-monitor-donut" role="img" aria-label={`Outcome mix: ${ok} ok, ${failed} failed, ${cancelled} cancelled`}>
        <svg viewBox="0 0 42 42" className="me2-monitor-donut__svg">
          <circle
            cx="21"
            cy="21"
            r={radius}
            fill="none"
            stroke="var(--tools-surface-inset)"
            strokeWidth="5.5"
            pathLength={circumference}
          />
          {total > 0 &&
            segments.map((segment) => {
              const pct = (segment.value / total) * circumference;
              const dashOffset = -offset;
              offset += pct;
              return (
                <circle
                  key={segment.key}
                  cx="21"
                  cy="21"
                  r={radius}
                  fill="none"
                  stroke={segment.color}
                  strokeWidth="5.5"
                  pathLength={circumference}
                  strokeDasharray={`${Math.max(0, pct - 1)} ${circumference}`}
                  strokeDashoffset={dashOffset}
                />
              );
            })}
        </svg>
        <div className="me2-monitor-donut__center">
          <span>{successRatePct.toFixed(0)}%</span>
          <small>ok</small>
        </div>
      </div>
      <div className="me2-monitor-outcome-legend">
        <div><span className="is-ok" />Ok<strong>{ok}</strong></div>
        <div><span className="is-failed" />Failed<strong>{failed}</strong></div>
        <div><span className="is-cancelled" />Cancelled<strong>{cancelled}</strong></div>
      </div>
    </div>
  );
}

export const TelemetryMonitorPanel: React.FC<TelemetryMonitorPanelProps> = ({
  telemetry,
  live,
  refreshing,
  onToggleLive,
  onRefresh,
}) => {
  const [windowMinutes, setWindowMinutes] = useState<TelemetryWindowMinutes>(0);
  const [statusFilter, setStatusFilter] = useState<TelemetryStatusFilter>('all');
  const [cancellingTrace, setCancellingTrace] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const recent = telemetry?.recent ?? [];
  const filteredRecent = useMemo(
    () => filterTelemetryTurns(recent, windowMinutes, statusFilter),
    [recent, windowMinutes, statusFilter]
  );
  const chronological = useMemo(() => [...filteredRecent].reverse(), [filteredRecent]);
  const outcomes = useMemo(() => buildOutcomeCounts(filteredRecent), [filteredRecent]);
  const derivedBuckets = useMemo(() => {
    if (windowMinutes === 0 && statusFilter === 'all' && telemetry?.series?.length) {
      return backendSeriesToDerived(telemetry.series);
    }
    return buildDerivedBuckets(filteredRecent);
  }, [filteredRecent, statusFilter, telemetry?.series, windowMinutes]);

  const hasRecent = (telemetry?.recentTurns ?? 0) > 0;
  const hasSystem = Boolean(telemetry?.system);
  const rag = telemetry?.rag ?? null;
  const hasRag = Boolean(rag && rag.enabled && (rag.retrievals > 0 || rag.indexEvents > 0));
  const hasOperations = Boolean(telemetry?.operations);
  const hasAny = hasRecent || (telemetry?.liveTurnCount ?? 0) > 0 || hasRag || hasSystem || hasOperations;

  const labels = chronological.map((turn, index) =>
    formatTelemetryTime(turn.finishedAt) || `#${index + 1}`
  );
  const maxModelAvg = Math.max(
    1,
    ...(telemetry?.models ?? []).map((model) => model.avgTotalMs)
  );

  const handleCancelTurn = async (turn: EvalTelemetryLiveTurn) => {
    if (!turn.sessionId) return;
    const key = turn.traceId || `${turn.sessionId}-${turn.turnId}`;
    setCancellingTrace(key);
    setCancelError(null);
    try {
      await cancelTurn(turn.sessionId);
      onRefresh();
    } catch (error) {
      setCancelError(error instanceof Error ? error.message : 'Could not cancel the active turn.');
    } finally {
      setCancellingTrace(null);
    }
  };

  const handleExport = () => {
    if (!telemetry) return;
    const blob = new Blob([JSON.stringify(telemetry, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `me2-telemetry-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const overviewCards = telemetry
    ? [
        {
          id: 'success',
          label: 'Success rate',
          value: `${outcomes.successRatePct.toFixed(0)}%`,
          detail: `${outcomes.ok} ok · ${outcomes.failed} failed · ${outcomes.cancelled} cancelled`,
          Icon: Activity,
        },
        {
          id: 'throughput',
          label: 'Throughput',
          value: `${(telemetry.turnsPerMinute ?? 0).toFixed(1)}/min`,
          detail: `${(telemetry.tokensPerMinute ?? 0).toFixed(0)} tok/min · ${(telemetry.errorsPerMinute ?? 0).toFixed(1)} err/min`,
          Icon: Zap,
        },
        {
          id: 'latency',
          label: 'Latency',
          value: formatTelemetryMs(telemetry.medianTotalMs),
          detail: `median · p95 ${formatTelemetryMs(telemetry.p95TotalMs)} · p99 ${formatTelemetryMs(telemetry.p99TotalMs)}`,
          Icon: Timer,
        },
        {
          id: 'ttft',
          label: 'First feedback / TTFT',
          value: `${formatTelemetryMs(telemetry.medianFirstStatusMs)} / ${formatTelemetryMs(telemetry.medianTtftMs)}`,
          detail: `avg TTFT ${formatTelemetryMs(telemetry.avgTtftMs)} · queue p95 ${formatTelemetryMs(telemetry.p95QueueWaitMs)}`,
          Icon: Clock3,
        },
        {
          id: 'calls',
          label: 'Calls per turn',
          value: `${telemetry.avgModelCalls.toFixed(1)}m / ${telemetry.avgToolCalls.toFixed(1)}t`,
          detail: `${telemetry.tokenTurnCount} turns with provider usage · ${telemetry.unavailableUsageTurns} unavailable`,
          Icon: Cpu,
        },
        {
          id: 'tokens',
          label: 'Provider tokens',
          value:
            telemetry.totalPromptTokens === null && telemetry.totalCompletionTokens === null
              ? 'unavailable'
              : `${formatTelemetryCompact(telemetry.totalPromptTokens)} / ${formatTelemetryCompact(telemetry.totalCompletionTokens)}`,
          detail: 'prompt / completion across recent window',
          Icon: Cpu,
        },
      ]
    : [];

  return (
    <section className="me2-tools-panel me2-evals-telemetry me2-monitor-panel">
      <div className="me2-monitor-header">
        <div>
          <h2 className="me2-evals-chart__title">Live monitoring &amp; system metrics</h2>
          <p className="me2-evals-chart__desc">
            Real turn throughput, latency, tokens, RAG quality, runtime health, queue pressure, and service state.
          </p>
        </div>

        <div className="me2-monitor-header__controls">
          <span className="me2-evals-telemetry__source">
            <span
              className={`me2-evals-status-dot ${live ? 'is-live' : 'is-muted'}`}
              aria-hidden="true"
            />
            {telemetry?.enabled === false
              ? 'Telemetry disabled'
              : live
                ? 'Live · 4s refresh'
                : 'Paused'}
          </span>
          <button
            type="button"
            className="me2-monitor-btn"
            onClick={onToggleLive}
            aria-pressed={live}
          >
            {live ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {live ? 'Pause' : 'Resume'}
          </button>
          <button
            type="button"
            className="me2-monitor-btn"
            onClick={onRefresh}
            disabled={refreshing}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            className="me2-monitor-btn"
            onClick={handleExport}
            disabled={!telemetry}
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </button>
        </div>
      </div>

      <div className="me2-monitor-filterbar">
        <div className="me2-monitor-filter-group">
          <span className="me2-monitor-filter-label">Window</span>
          <div className="me2-evals-seg" role="group" aria-label="Telemetry time window">
            {WINDOWS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="me2-evals-seg__btn"
                data-active={windowMinutes === item.id}
                onClick={() => setWindowMinutes(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <div className="me2-monitor-filter-group">
          <span className="me2-monitor-filter-label">Turn status</span>
          <div className="me2-evals-seg" role="group" aria-label="Telemetry status filter">
            {STATUS_FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="me2-evals-seg__btn"
                data-active={statusFilter === item.id}
                onClick={() => setStatusFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        {telemetry?.capturedAt && (
          <span className="me2-monitor-filter-meta">
            Updated {formatTelemetryTime(telemetry.capturedAt, true)} · {telemetry.recentTurns} recent · {telemetry.liveTurnCount} live
          </span>
        )}
      </div>

      <div className="me2-evals-chart__body">
        {telemetry?.enabled === false ? (
          <div className="me2-evals-chart__empty">
            <p className="me2-evals-chart__empty-title">Telemetry is disabled in configuration</p>
            <p className="me2-evals-chart__empty-desc">
              Enable <code>telemetry.enabled</code> in config/system.json to capture real turn spans, timings, tokens, and runtime metrics.
            </p>
          </div>
        ) : !hasAny ? (
          <div className="me2-evals-chart__empty">
            <p className="me2-evals-chart__empty-title">No monitoring data captured yet</p>
            <p className="me2-evals-chart__empty-desc">
              Run a chat turn with telemetry enabled. Latency, throughput, tokens, queue pressure, and live active-turn progress will appear automatically.
            </p>
          </div>
        ) : (
          <div className="me2-evals-telemetry__content">
            <TelemetrySystemSection system={telemetry?.system ?? null} />

            <TelemetryOperationsSection operations={telemetry?.operations ?? null} />

            <TelemetryActiveTurns
              turns={telemetry?.liveTurns ?? []}
              cancellingTrace={cancellingTrace}
              onCancel={(turn) => void handleCancelTurn(turn)}
              error={cancelError}
            />

            {hasRecent && telemetry && (
              <>
                <section className="me2-monitor-section">
                  <div className="me2-monitor-section__head">
                    <div>
                      <h3 className="me2-evals-telemetry__section-title">
                        <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                        Turn overview
                      </h3>
                      <p className="me2-monitor-section__desc">
                        {filteredRecent.length} of {telemetry.recentTurns} recent turns in the current view.
                      </p>
                    </div>
                    <OutcomeDonut
                      ok={outcomes.ok}
                      failed={outcomes.failed}
                      cancelled={outcomes.cancelled}
                      successRatePct={outcomes.successRatePct}
                    />
                  </div>
                  <div className="me2-monitor-kpi-grid me2-monitor-kpi-grid--3">
                    {overviewCards.map(({ id, label, value, detail, Icon }) => (
                      <article key={id} className="me2-monitor-kpi">
                        <span className="me2-monitor-kpi__icon" aria-hidden="true">
                          <Icon className="h-4 w-4" />
                        </span>
                        <div>
                          <div className="me2-monitor-kpi__label">{label}</div>
                          <div className="me2-monitor-kpi__value">{value}</div>
                          <div className="me2-monitor-kpi__detail">{detail}</div>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>

                <div className="me2-monitor-chart-grid">
                  <MonitorLineChart
                    title="Latency trend per turn"
                    description="Total duration, first visible token, and queue wait for each filtered turn."
                    labels={labels}
                    unit="ms"
                    series={[
                      {
                        key: 'total',
                        label: 'Total',
                        color: 'var(--tools-iris)',
                        values: chronological.map((turn) => turn.totalMs),
                      },
                      {
                        key: 'ttft',
                        label: 'First token',
                        color: 'var(--tools-emerald)',
                        values: chronological.map((turn) => turn.firstVisibleTokenMs ?? Number.NaN),
                      },
                      {
                        key: 'queue',
                        label: 'Queue',
                        color: 'var(--tools-slate)',
                        values: chronological.map((turn) => turn.queueWaitMs),
                      },
                    ]}
                    emptyMessage="No turns match the active filters."
                  />
                  <MonitorStackedBarChart
                    title="Turn volume & outcome mix"
                    description="Completed, failed, and cancelled turns per time bucket."
                    data={derivedBuckets.map((bucket) => ({
                      label: bucket.label,
                      values: {
                        ok: bucket.ok,
                        failed: bucket.failed,
                        cancelled: bucket.cancelled,
                      },
                    }))}
                    series={[
                      { key: 'ok', label: 'Ok', color: 'var(--tools-emerald)' },
                      { key: 'failed', label: 'Failed', color: 'var(--tools-rose)' },
                      { key: 'cancelled', label: 'Cancelled', color: 'var(--tools-amber)' },
                    ]}
                    unit="turns"
                  />
                  <MonitorStackedBarChart
                    title="Token usage over time"
                    description="Prompt and completion tokens grouped by the same time buckets."
                    data={derivedBuckets.map((bucket) => ({
                      label: bucket.label,
                      values: {
                        prompt: bucket.promptTokens,
                        completion: bucket.completionTokens,
                      },
                    }))}
                    series={[
                      { key: 'prompt', label: 'Prompt tokens', color: 'var(--tools-iris)' },
                      { key: 'completion', label: 'Completion tokens', color: 'var(--tools-slate)' },
                    ]}
                    unit="tokens"
                  />
                  <MonitorLineChart
                    title="Model & tool calls per turn"
                    description="Call counts per turn reveal retry loops, tool-heavy turns, and planner overhead."
                    labels={labels}
                    unit="calls"
                    valueFormatter={(value) => `${Math.round(value)}`}
                    series={[
                      {
                        key: 'model-calls',
                        label: 'Model calls',
                        color: 'var(--tools-iris)',
                        values: chronological.map((turn) => turn.modelCallCount),
                      },
                      {
                        key: 'tool-calls',
                        label: 'Tool calls',
                        color: 'var(--tools-emerald)',
                        values: chronological.map((turn) => turn.toolCallCount),
                      },
                    ]}
                    emptyMessage="No turns match the active filters."
                  />
                </div>
              </>
            )}

            {hasRag && rag && <TelemetryRagSection rag={rag} />}

            {telemetry && telemetry.models.length > 0 && (
              <section className="me2-monitor-section">
                <div className="me2-monitor-section__head">
                  <div>
                    <h3 className="me2-evals-telemetry__section-title">
                      <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                      Model breakdown
                    </h3>
                    <p className="me2-monitor-section__desc">
                      Real usage and timing by actual model observed in telemetry.
                    </p>
                  </div>
                </div>
                <div className="me2-monitor-model-grid">
                  {telemetry.models.map((model) => (
                    <article key={model.modelId} className="me2-monitor-model-card">
                      <div className="me2-monitor-model-card__head">
                        <span className="me2-monitor-model-card__name">{model.modelId}</span>
                        <span className="me2-monitor-chip">
                          {model.turns} turn{model.turns === 1 ? '' : 's'}
                          {model.failedTurns > 0 ? ` · ${model.failedTurns} failed` : ''}
                        </span>
                      </div>
                      <div className="me2-monitor-model-card__bar-row">
                        <span>Avg total</span>
                        <strong>{formatTelemetryMs(model.avgTotalMs)}</strong>
                      </div>
                      <div className="me2-monitor-progress">
                        <div
                          className="me2-monitor-progress__fill"
                          style={{ width: `${Math.max(4, (model.avgTotalMs / maxModelAvg) * 100)}%` }}
                        />
                      </div>
                      <div className="me2-monitor-model-card__stats">
                        <span>first {formatTelemetryMs(model.medianFirstStatusMs)}</span>
                        <span>TTFT {formatTelemetryMs(model.medianTtftMs)}</span>
                        <span>
                          tokens {formatTelemetryCompact(model.promptTokens)} / {formatTelemetryCompact(model.completionTokens)}
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {hasRecent && telemetry && (
              <TelemetryRecentTurns
                turns={filteredRecent}
                totalRecent={telemetry.recentTurns}
                completedTurns={telemetry.completedTurns}
                failedTurns={telemetry.failedTurns}
                cancelledTurns={telemetry.cancelledTurns}
              />
            )}

            {telemetry?.error && (
              <p className="me2-evals-telemetry__error" role="alert">
                Telemetry query warning: {telemetry.error}
              </p>
            )}

            {telemetry && (
              <p className="me2-evals-telemetry__footnote">
                Totals cover the last {telemetry.recentTurns} persisted turn{telemetry.recentTurns === 1 ? '' : 's'}.
                Missing provider values stay explicitly marked unavailable.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
