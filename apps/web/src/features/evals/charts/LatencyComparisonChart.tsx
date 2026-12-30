import React from 'react';
import type { EvalSuite } from '../../../types/evals';

interface LatencyComparisonChartProps {
  suites: EvalSuite[];
}

export const LatencyComparisonChart: React.FC<LatencyComparisonChartProps> = ({
  suites,
}) => {
  const width = 560;
  const height = 220;
  const padLeft = 44;
  const padRight = 16;
  const padTop = 22;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const observedMax = suites.reduce(
    (max, suite) => Math.max(max, suite.avgLatencyMs, suite.p95LatencyMs),
    1000
  );
  const maxMs = Math.max(2000, Math.ceil((observedMax * 1.15) / 500) * 500);
  const targetMs = 1000;
  const targetY = padTop + plotH - (targetMs / maxMs) * plotH;
  const gridTicks = [0, 1, 2, 3, 4].map((idx) =>
    Math.round((maxMs / 4) * idx)
  );

  const groupWidth = plotW / Math.max(suites.length, 1);

  return (
    <section className="me2-tools-panel me2-evals-chart">
      <div className="me2-evals-chart__head">
        <div>
          <h2 className="me2-evals-chart__title">
            Latency by suite
          </h2>
          <p className="me2-evals-chart__desc">
            Average and p95 response time per suite; dashed line marks the 1,000ms target.
          </p>
        </div>

        <div className="me2-evals-legend">
          <span className="me2-evals-legend__item">
            <span className="me2-evals-legend__swatch me2-evals-legend__swatch--iris" />
            Avg
          </span>
          <span className="me2-evals-legend__item">
            <span className="me2-evals-legend__swatch me2-evals-legend__swatch--slate" />
            p95
          </span>
        </div>
      </div>

      <div className="me2-evals-chart__body">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Average and p95 latency bar chart by suite"
          className="me2-evals-chart__svg"
        >
          {gridTicks.map((tick) => {
            const y = padTop + plotH - (tick / maxMs) * plotH;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="var(--tools-border)"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="me2-evals-chart__tick"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          <line
            x1={padLeft}
            y1={targetY}
            x2={width - padRight}
            y2={targetY}
            stroke="var(--tools-amber)"
            strokeWidth="1.25"
            strokeDasharray="4 4"
          />
          <text
            x={padLeft + 6}
            y={targetY - 5}
            textAnchor="start"
            className="me2-evals-chart__target-label"
          >
            1s
          </text>

          {suites.map((suite, idx) => {
            const centerX = padLeft + groupWidth * idx + groupWidth / 2;
            const barW = Math.min(20, groupWidth * 0.28);
            const avgH = Math.min(1, suite.avgLatencyMs / maxMs) * plotH;
            const p95H = Math.min(1, suite.p95LatencyMs / maxMs) * plotH;

            return (
              <g key={suite.id}>
                <rect
                  x={centerX - barW - 2}
                  y={padTop + plotH - avgH}
                  width={barW}
                  height={avgH}
                  rx="4"
                  fill="var(--tools-iris)"
                />
                <rect
                  x={centerX + 2}
                  y={padTop + plotH - p95H}
                  width={barW}
                  height={p95H}
                  rx="4"
                  fill="var(--tools-slate)"
                />
                <text
                  x={centerX - 4}
                  y={padTop + plotH - avgH - 5}
                  textAnchor="end"
                  className="me2-evals-chart__value"
                >
                  {suite.avgLatencyMs}
                </text>
                <text
                  x={centerX + 4}
                  y={padTop + plotH - p95H - 5}
                  textAnchor="start"
                  className="me2-evals-chart__value me2-evals-chart__value--secondary"
                >
                  {suite.p95LatencyMs}
                </text>
                <text
                  x={centerX}
                  y={height - 12}
                  textAnchor="middle"
                  className="me2-evals-chart__xlabel"
                >
                  {suite.shortName}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
};
