import React from 'react';
import type { ModelEvalScore } from '../../../types/evals';

interface ModelComparisonChartProps {
  models: ModelEvalScore[];
}

export const ModelComparisonChart: React.FC<ModelComparisonChartProps> = ({
  models,
}) => {
  const maxSpeed = 2.5;

  return (
    <section className="me2-tools-panel me2-evals-chart me2-evals-model-chart">
      <div className="me2-evals-chart__head">
        <div>
          <h2 className="me2-evals-chart__title">
            Model benchmarks
          </h2>
          <p className="me2-evals-chart__desc">
            Accuracy, safety compliance, and turn duration by model.
          </p>
        </div>

        <div className="me2-evals-legend">
          <span className="me2-evals-legend__item">
            <span className="me2-evals-legend__swatch me2-evals-legend__swatch--iris" />
            Accuracy
          </span>
          <span className="me2-evals-legend__item">
            <span className="me2-evals-legend__swatch me2-evals-legend__swatch--pass" />
            Safety
          </span>
          <span className="me2-evals-legend__item">
            <span className="me2-evals-legend__swatch me2-evals-legend__swatch--slate" />
            Speed
          </span>
        </div>
      </div>

      <div className="me2-evals-chart__body">
        {models.length === 0 ? (
          <div className="me2-evals-chart__empty">
            <p className="me2-evals-chart__empty-title">
              No model benchmarks yet
            </p>
            <p className="me2-evals-chart__empty-desc">
              Model accuracy, safety, and speed appear after the next live eval
              run.
            </p>
          </div>
        ) : (
          <div className="me2-evals-model-list">
            {models.map((row) => {
              const speedBarPct = Math.min(
                100,
                (row.avgSpeedSec / maxSpeed) * 100
              );
              return (
                <article key={row.modelId} className="me2-evals-model-row">
                  <div className="me2-evals-model-row__head">
                    <div className="me2-evals-model-row__name-wrap">
                      <span className="me2-evals-model-row__name">
                        {row.label}
                      </span>
                      {row.isLocal && (
                        <span className="me2-tools-tag me2-tools-tag--emerald">
                          Offline
                        </span>
                      )}
                    </div>
                    <div className="me2-evals-model-row__stats">
                      <span>{row.accuracyPct}% acc</span>
                      <span>{row.safetyCompliancePct}% safe</span>
                      <span>{row.avgSpeedSec.toFixed(1)}s turn</span>
                    </div>
                  </div>

                  <div className="me2-evals-model-row__grid">
                    <div>
                      <div className="me2-evals-model-bar__label">
                        Accuracy
                      </div>
                      <div className="me2-evals-model-bar__track">
                        <div
                          className="me2-evals-model-bar__fill me2-evals-model-bar__fill--iris"
                          style={{ width: `${row.accuracyPct}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="me2-evals-model-bar__label">
                        Safety gate
                      </div>
                      <div className="me2-evals-model-bar__track">
                        <div
                          className="me2-evals-model-bar__fill me2-evals-model-bar__fill--emerald"
                          style={{ width: `${row.safetyCompliancePct}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="me2-evals-model-bar__label">
                        Turn duration ({row.avgSpeedSec.toFixed(1)}s)
                      </div>
                      <div className="me2-evals-model-bar__track">
                        <div
                          className="me2-evals-model-bar__fill me2-evals-model-bar__fill--slate"
                          style={{ width: `${speedBarPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
