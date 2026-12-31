import React from 'react';
import { Activity, Boxes, Database, Gauge, Layers, ServerCog, Wrench } from 'lucide-react';
import type {
  EvalLiveOperations,
  EvalOperationCategory,
  EvalPipelineSnapshot,
} from '../../types/evals';
import {
  formatTelemetryMs,
  formatTelemetryNumber,
  formatTelemetryTime,
} from './telemetryMetrics';
import {
  operationCategoryLabel,
  orderedOperationCategories,
  pipelineBreakdownLabel,
  pipelineCategoryCount,
  pipelineCategoryErrors,
} from './operationsMetrics';

interface TelemetryOperationsSectionProps {
  operations: EvalLiveOperations | null;
}

const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  memory: Database,
  agent: ServerCog,
  tool: Wrench,
  mcp: Boxes,
  read: Gauge,
  write: Layers,
  db_update: Database,
  model: CpuIcon,
};

function CpuIcon({ className }: { className?: string }) {
  return <Activity className={className} aria-hidden="true" />;
}

function CategoryCard({ category }: { category: EvalOperationCategory }) {
  const Icon = CATEGORY_ICONS[category.key] ?? Activity;
  return (
    <article className="me2-monitor-kpi me2-operation-category-card">
      <span className="me2-monitor-kpi__icon" aria-hidden="true">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="me2-monitor-kpi__label">{operationCategoryLabel(category.key)}</div>
        <div className="me2-monitor-kpi__value">
          {formatTelemetryNumber(category.count)} calls
        </div>
        <div className="me2-monitor-kpi__detail">
          {category.active} active · {category.errors} errors · {category.cancelled} cancelled ·{' '}
          {formatTelemetryNumber(Math.round(category.requestsPerMinute))}/min
        </div>
        <div className="me2-monitor-kpi__detail">
          avg {formatTelemetryMs(category.avgDurationMs)} · p95{' '}
          {formatTelemetryMs(category.p95DurationMs)} · last{' '}
          {formatTelemetryMs(category.lastDurationMs)}
        </div>
        {category.operations.length > 0 ? (
          <ul className="me2-operation-list">
            {category.operations.map((operation) => (
              <li key={`${operation.name}:${operation.operation}`}>
                <span className="me2-operation-list__name" title={`${operation.name} · ${operation.operation}`}>
                  {operation.name}
                  {operation.operation ? ` (${operation.operation})` : ''}
                </span>
                <span className="me2-operation-list__meta">
                  {operation.count}× · {formatTelemetryMs(operation.avgDurationMs)}
                  {operation.active > 0 ? ` · ${operation.active} active` : ''}
                  {operation.errors > 0 ? ` · ${operation.errors} err` : ''}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="me2-monitor-kpi__detail">No recorded calls yet.</div>
        )}
      </div>
    </article>
  );
}

function PipelineRow({ pipeline }: { pipeline: EvalPipelineSnapshot }) {
  const categories = ['memory', 'agent', 'tool', 'mcp', 'read', 'write', 'db_update', 'model']
    .map((key) => ({ key, count: pipelineCategoryCount(pipeline, key), errors: pipelineCategoryErrors(pipeline, key) }))
    .filter((item) => item.count > 0 || item.errors > 0);
  return (
    <tr>
      <td title={pipeline.traceId}>{pipeline.turnId || pipeline.traceId || '—'}</td>
      <td>{pipeline.route || 'auto'}</td>
      <td>{pipeline.status || 'unknown'}</td>
      <td>{formatTelemetryMs(pipeline.totalMs)}</td>
      <td>{formatTelemetryMs(pipeline.queueWaitMs)}</td>
      <td>{formatTelemetryMs(pipeline.planningMs)}</td>
      <td>{formatTelemetryMs(pipeline.executionMs)}</td>
      <td>{formatTelemetryMs(pipeline.firstStatusMs)}</td>
      <td>{formatTelemetryMs(pipeline.ttftMs)}</td>
      <td title={pipelineBreakdownLabel(pipeline)}>
        {categories.length === 0
          ? '—'
          : categories
              .map((item) => `${item.key.replace('_', ' ')} ${item.count}${item.errors ? `!${item.errors}` : ''}`)
              .join(' · ')}
      </td>
      <td>{formatTelemetryTime(pipeline.finishedAt, true) || '—'}</td>
    </tr>
  );
}

export const TelemetryOperationsSection: React.FC<TelemetryOperationsSectionProps> = ({
  operations,
}) => {
  if (!operations) {
    return (
      <section className="me2-monitor-section">
        <div className="me2-monitor-section__head">
          <div>
            <h3 className="me2-evals-telemetry__section-title">
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              Live system operations
            </h3>
            <p className="me2-monitor-section__desc">
              Per-operation and complete-pipeline metrics are unavailable until the next backend snapshot.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const categories = orderedOperationCategories(operations.categories);
  const pipelines = operations.pipelines;

  return (
    <section className="me2-monitor-section me2-operations-section">
      <div className="me2-monitor-section__head">
        <div>
          <h3 className="me2-evals-telemetry__section-title">
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            Live system operations
          </h3>
          <p className="me2-monitor-section__desc">
            {operations.scope === 'live_process_snapshot' ? 'Live process snapshot' : operations.scope} ·{' '}
            {formatTelemetryTime(operations.capturedAt, true)} · separate calls by category and complete turn pipeline breakdowns
          </p>
        </div>
        <span className="me2-monitor-live-pill" data-active={pipelines.count > 0}>
          <span className="me2-evals-status-dot" aria-hidden="true" />
          {pipelines.count} pipeline{pipelines.count === 1 ? '' : 's'} · {pipelines.completed} ok
        </span>
      </div>

      <div className="me2-monitor-kpi-grid me2-monitor-kpi-grid--4">
        <article className="me2-monitor-kpi">
          <span className="me2-monitor-kpi__icon" aria-hidden="true">
            <Layers className="h-4 w-4" />
          </span>
          <div>
            <div className="me2-monitor-kpi__label">Complete pipelines</div>
            <div className="me2-monitor-kpi__value">{formatTelemetryNumber(pipelines.count)}</div>
            <div className="me2-monitor-kpi__detail">
              {pipelines.completed} ok · {pipelines.failed} failed · {pipelines.cancelled} cancelled
            </div>
          </div>
        </article>
        <article className="me2-monitor-kpi">
          <span className="me2-monitor-kpi__icon" aria-hidden="true">
            <Gauge className="h-4 w-4" />
          </span>
          <div>
            <div className="me2-monitor-kpi__label">Pipeline latency</div>
            <div className="me2-monitor-kpi__value">{formatTelemetryMs(pipelines.avgTotalMs)}</div>
            <div className="me2-monitor-kpi__detail">avg · p95 {formatTelemetryMs(pipelines.p95TotalMs)}</div>
          </div>
        </article>
        <article className="me2-monitor-kpi">
          <span className="me2-monitor-kpi__icon" aria-hidden="true">
            <Database className="h-4 w-4" />
          </span>
          <div>
            <div className="me2-monitor-kpi__label">Pipeline ops / turn</div>
            <div className="me2-monitor-kpi__value">
              {formatTelemetryNumber(
                Math.round(
                  Object.values(pipelines.avgCategoryCounts).reduce((sum, value) => sum + value, 0)
                )
              )}
            </div>
            <div className="me2-monitor-kpi__detail">
              avg across memory, agent, tool, MCP, read, write, DB updates
            </div>
          </div>
        </article>
        <article className="me2-monitor-kpi">
          <span className="me2-monitor-kpi__icon" aria-hidden="true">
            <Activity className="h-4 w-4" />
          </span>
          <div>
            <div className="me2-monitor-kpi__label">Active operations</div>
            <div className="me2-monitor-kpi__value">
              {formatTelemetryNumber(categories.reduce((sum, category) => sum + category.active, 0))}
            </div>
            <div className="me2-monitor-kpi__detail">
              {categories.reduce((sum, category) => sum + category.errors, 0)} total errors
            </div>
          </div>
        </article>
      </div>

      <div className="me2-monitor-kpi-grid me2-monitor-kpi-grid--4">
        {categories.map((category) => (
          <CategoryCard key={category.key} category={category} />
        ))}
      </div>

      <div className="me2-monitor-section">
        <div className="me2-monitor-section__head">
          <div>
            <h4 className="me2-evals-telemetry__section-title">Complete pipeline breakdown</h4>
            <p className="me2-monitor-section__desc">
              Per-turn total latency plus measured memory, agent, tool, MCP, read, write, DB-update, and model operations.
            </p>
          </div>
        </div>
        {pipelines.recent.length === 0 ? (
          <p className="me2-monitor-section__desc">
            No completed turn pipelines captured yet. Run a turn to populate the per-turn breakdown.
          </p>
        ) : (
          <div className="me2-operations-pipeline-table-wrap">
            <table className="me2-operations-pipeline-table">
              <thead>
                <tr>
                  <th>Turn</th>
                  <th>Route</th>
                  <th>Status</th>
                  <th>Total</th>
                  <th>Queue</th>
                  <th>Planning</th>
                  <th>Execution</th>
                  <th>First status</th>
                  <th>TTFT</th>
                  <th>Operations</th>
                  <th>Finished</th>
                </tr>
              </thead>
              <tbody>
                {pipelines.recent.slice(0, 12).map((pipeline) => (
                  <PipelineRow key={pipeline.traceId || pipeline.turnId} pipeline={pipeline} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
