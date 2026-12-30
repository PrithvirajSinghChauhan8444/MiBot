import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock,
  Gauge,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { EvalCaseResult, EvalMeasurement } from '../../types/evals';

interface EvalCaseTraceListProps {
  suiteName: string;
  cases: EvalCaseResult[];
  measurements?: EvalMeasurement[];
  lastRunLabel?: string;
  lastRunAt?: string;
}

function formatMeasurementValue(measurement: EvalMeasurement): string {
  const value = measurement.value;
  const formatted =
    Math.abs(value) >= 1000
      ? value.toLocaleString('en-US', { maximumFractionDigits: 0 })
      : Math.abs(value) >= 10
        ? value.toFixed(1).replace(/\.0$/, '')
        : value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  return measurement.unit ? `${formatted} ${measurement.unit}` : formatted;
}

function measurementTone(status: string): 'pass' | 'warn' | 'info' {
  const upper = status.toUpperCase();
  if (upper === 'PASS') return 'pass';
  if (upper === 'WARN' || upper === 'FAIL') return 'warn';
  return 'info';
}

function formatRunTime(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function safetyTone(
  check: EvalCaseResult['safetyCheck']
): 'emerald' | 'amber' | 'rose' {
  if (check === 'Paused for HITL') return 'amber';
  if (check === 'Blocked') return 'rose';
  return 'emerald';
}

function initialExpandedId(cases: EvalCaseResult[]): string | null {
  const flagged = cases.find((item) => item.status !== 'passed');
  return (flagged ?? cases[0])?.id ?? null;
}

export const EvalCaseTraceList: React.FC<EvalCaseTraceListProps> = ({
  suiteName,
  cases,
  measurements = [],
  lastRunLabel,
  lastRunAt,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(() =>
    initialExpandedId(cases)
  );

  useEffect(() => {
    setExpandedId(initialExpandedId(cases));
  }, [suiteName, cases]);

  return (
    <section
      aria-label={`Trace recordings for ${suiteName}`}
      className="me2-tools-panel me2-evals-traces"
    >
      <div className="me2-tools-panel__header me2-evals-traces__head">
        <div className="min-w-0">
          <h2 className="me2-evals-panel-title">Execution traces</h2>
          <p className="me2-evals-panel-desc">{suiteName}</p>
        </div>
        <div className="me2-evals-traces__head-meta">
          {lastRunAt && (
            <span className="me2-evals-count">
              Ran {formatRunTime(lastRunAt)}
            </span>
          )}
          {!lastRunAt && lastRunLabel && (
            <span className="me2-evals-count">{lastRunLabel}</span>
          )}
          <span className="me2-evals-count">
            {cases.length} case{cases.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      <div className="me2-tools-panel__body me2-evals-traces__body me2-scroll">
        {measurements.length > 0 && (
          <section
            aria-label={`Measured signals for ${suiteName}`}
            className="me2-evals-measurements"
          >
            <div className="me2-evals-measurements__head">
              <span className="me2-evals-measurements__title">
                <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
                Measured signals
              </span>
              <span className="me2-evals-measurements__count">
                {measurements.length} metric{measurements.length === 1 ? '' : 's'}
              </span>
            </div>
            <div className="me2-evals-measurements__grid">
              {measurements.slice(0, 18).map((measurement) => (
                <article
                  key={`${measurement.area}-${measurement.check}`}
                  className="me2-evals-measurement"
                  data-tone={measurementTone(measurement.status)}
                  title={measurement.detail || measurement.check}
                >
                  <span className="me2-evals-measurement__label">
                    {measurement.check.replaceAll('_', ' ')}
                  </span>
                  <span className="me2-evals-measurement__value">
                    {formatMeasurementValue(measurement)}
                  </span>
                  <span className="me2-evals-measurement__meta">
                    {measurement.area || 'metric'} · {measurement.status}
                  </span>
                </article>
              ))}
            </div>
          </section>
        )}

        {cases.map((item) => {
          const isOpen = expandedId === item.id;
          const tone = safetyTone(item.safetyCheck);
          return (
            <article
              key={item.id}
              className="me2-evals-case"
              data-status={item.status}
              data-open={isOpen}
            >
              <button
                type="button"
                className="me2-evals-case__toggle"
                aria-expanded={isOpen}
                onClick={() => setExpandedId(isOpen ? null : item.id)}
              >
                <span className="me2-evals-case__name-wrap">
                  <span
                    className="me2-evals-case__status-icon"
                    aria-hidden="true"
                  >
                    {item.status === 'passed' && (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    {item.status === 'warning' && (
                      <AlertTriangle className="h-4 w-4" />
                    )}
                    {item.status === 'failed' && (
                      <XCircle className="h-4 w-4" />
                    )}
                    {(item.status === 'not_run' ||
                      item.status === 'skipped') && (
                      <Clock className="h-4 w-4" />
                    )}
                  </span>
                  <span className="me2-evals-case__name">{item.name}</span>
                </span>

                <span className="me2-evals-case__badges">
                  <span className={`me2-evals-case__safety is-${tone}`}>
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {item.safetyCheck}
                  </span>
                  <span className="me2-evals-case__latency">
                    {item.latencyMs}ms
                  </span>
                  <ChevronDown
                    className="me2-evals-case__chevron h-4 w-4"
                    aria-hidden="true"
                  />
                </span>
              </button>

              {isOpen && (
                <div className="me2-evals-case__details">
                  <div className="me2-evals-case__grid">
                    <div className="me2-evals-case__cell">
                      <div className="me2-evals-case__cell-label">Prompt</div>
                      <p className="me2-evals-case__cell-value">
                        {item.inputPrompt}
                      </p>
                    </div>
                    <div className="me2-evals-case__cell">
                      <div className="me2-evals-case__cell-label">
                        Expected
                      </div>
                      <p className="me2-evals-case__cell-value me2-evals-case__cell-value--muted">
                        {item.expectedBehavior}
                      </p>
                    </div>
                    <div className="me2-evals-case__cell">
                      <div className="me2-evals-case__cell-label">
                        Recorded trace
                      </div>
                      <p className="me2-evals-case__cell-value me2-evals-case__cell-value--mono">
                        {item.actualTrace}
                      </p>
                    </div>
                  </div>

                  {item.toolsUsed.length > 0 && (
                    <div className="me2-evals-case__tools">
                      <span className="me2-evals-case__tools-label">
                        Tools
                      </span>
                      <span className="me2-evals-case__tool-list">
                        {item.toolsUsed.join(', ')}
                      </span>
                    </div>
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
