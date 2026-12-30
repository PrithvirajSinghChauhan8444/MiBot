import React from 'react';
import { Database } from 'lucide-react';
import type { EvalRagTelemetry } from '../../types/evals';
import {
  formatTelemetryCompact,
  formatTelemetryMs,
  formatTelemetryTime,
} from './telemetryMetrics';

interface TelemetryRagSectionProps {
  rag: EvalRagTelemetry;
}

function formatScore(value: number): string {
  return Number.isFinite(value) ? value.toFixed(2) : '—';
}

export const TelemetryRagSection: React.FC<TelemetryRagSectionProps> = ({ rag }) => {
  const latencyParts = [
    { label: 'Embed', value: rag.medianEmbedMs, color: 'var(--tools-iris)' },
    { label: 'Index', value: rag.medianIndexMs, color: 'var(--tools-slate)' },
    { label: 'Rank', value: rag.medianRankMs, color: 'var(--tools-emerald)' },
  ];
  const totalLatency = Math.max(
    1,
    latencyParts.reduce((sum, part) => sum + part.value, 0),
    rag.medianTotalMs
  );
  const maxRecentLatency = Math.max(
    1,
    ...rag.recentRetrievals.map((row) => row.totalLatencyMs)
  );

  return (
    <section className="me2-monitor-section">
      <div className="me2-monitor-section__head">
        <div>
          <h3 className="me2-evals-telemetry__section-title">
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
            Memory retrieval &amp; index
          </h3>
          <p className="me2-monitor-section__desc">
            Layer 5 hybrid retrieval telemetry: {rag.retrievals} retrieval{rag.retrievals === 1 ? '' : 's'} ·{' '}
            {rag.indexEvents} index ops · {rag.storedFacts} stored · {rag.deletedFacts} deleted ·{' '}
            {rag.rebuiltIndexes} rebuilds
          </p>
        </div>
        <span className="me2-monitor-chip">
          window {rag.recentWindow} events
        </span>
      </div>

      {rag.retrievals > 0 ? (
        <>
          <div className="me2-monitor-kpi-grid me2-monitor-kpi-grid--4">
            <article className="me2-monitor-kpi">
              <div>
                <div className="me2-monitor-kpi__label">Retrieval latency</div>
                <div className="me2-monitor-kpi__value">{formatTelemetryMs(rag.medianTotalMs)}</div>
                <div className="me2-monitor-kpi__detail">median · p95 {formatTelemetryMs(rag.p95TotalMs)}</div>
              </div>
            </article>
            <article className="me2-monitor-kpi">
              <div>
                <div className="me2-monitor-kpi__label">Zero-result rate</div>
                <div className="me2-monitor-kpi__value">{rag.zeroResultRatePct.toFixed(1)}%</div>
                <div className="me2-monitor-kpi__detail">
                  {rag.zeroResultRetrievals} of {rag.retrievals} queries
                </div>
              </div>
            </article>
            <article className="me2-monitor-kpi">
              <div>
                <div className="me2-monitor-kpi__label">Chunks / similarity</div>
                <div className="me2-monitor-kpi__value">
                  {rag.avgChunksReturned.toFixed(1)} · {formatScore(rag.avgTopScore)}
                </div>
                <div className="me2-monitor-kpi__detail">avg returned · avg top score</div>
              </div>
            </article>
            <article className="me2-monitor-kpi">
              <div>
                <div className="me2-monitor-kpi__label">Index health</div>
                <div className="me2-monitor-kpi__value">
                  {rag.failedIndexEvents === 0 ? 'stable' : `${rag.failedIndexEvents} failed`}
                </div>
                <div className="me2-monitor-kpi__detail">
                  {formatTelemetryCompact(rag.indexEvents)} index ops
                </div>
              </div>
            </article>
          </div>

          <div className="me2-monitor-meter-card">
            <div className="me2-monitor-meter-card__head">
              <span>Median retrieval latency composition</span>
              <strong>{formatTelemetryMs(rag.medianTotalMs)}</strong>
            </div>
            <div className="me2-monitor-stacked-meter" aria-label="Retrieval latency composition">
              {latencyParts.map((part) => (
                <div
                  key={part.label}
                  className="me2-monitor-stacked-meter__seg"
                  style={{
                    width: `${Math.max(2, (part.value / totalLatency) * 100)}%`,
                    background: part.color,
                  }}
                  title={`${part.label}: ${formatTelemetryMs(part.value)}`}
                />
              ))}
            </div>
            <div className="me2-monitor-meter-card__foot">
              {latencyParts.map((part) => (
                <span key={part.label}>
                  {part.label} {formatTelemetryMs(part.value)}
                </span>
              ))}
            </div>
          </div>

          {rag.recentRetrievals.length > 0 && (
            <div className="me2-monitor-rag-list">
              {rag.recentRetrievals.map((row, index) => (
                <article
                  key={`${row.timestamp}-${index}`}
                  className="me2-monitor-rag-row"
                >
                  <div className="me2-monitor-rag-row__main">
                    <span className="me2-monitor-rag-row__query">
                      {row.queryPreview || 'Empty query'}
                    </span>
                    <span className="me2-monitor-rag-row__meta">
                      {row.category || 'all categories'} · {formatTelemetryTime(row.timestamp)}
                      {row.status !== 'ok' ? ` · ${row.status}` : ''} · {row.chunksReturned} chunk
                      {row.chunksReturned === 1 ? '' : 's'} · top {formatScore(row.topScore)}
                    </span>
                  </div>
                  <div className="me2-monitor-rag-row__bar">
                    <div
                      className="me2-monitor-rag-row__bar-fill"
                      style={{
                        width: `${Math.max(3, (row.totalLatencyMs / maxRecentLatency) * 100)}%`,
                      }}
                    />
                  </div>
                  <span className="me2-monitor-rag-row__latency">
                    {formatTelemetryMs(row.totalLatencyMs)}
                  </span>
                </article>
              ))}
            </div>
          )}
        </>
      ) : (
        <p className="me2-monitor-section__desc">
          No retrieval events in the recent window yet.
        </p>
      )}

      {rag.error && (
        <p className="me2-evals-telemetry__error" role="alert">
          RAG telemetry warning: {rag.error}
        </p>
      )}
    </section>
  );
};
