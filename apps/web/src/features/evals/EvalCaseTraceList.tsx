import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { EvalCaseResult } from '../../types/evals';

interface EvalCaseTraceListProps {
  suiteName: string;
  cases: EvalCaseResult[];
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
        <span className="me2-evals-count">
          {cases.length} case{cases.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className="me2-tools-panel__body me2-evals-traces__body me2-scroll">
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
