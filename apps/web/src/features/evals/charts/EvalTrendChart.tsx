import React, { useId, useState } from 'react';
import type { EvalTrendPoint } from '../../../types/evals';

interface EvalTrendChartProps {
  data: EvalTrendPoint[];
}

type MetricMode = 'passRate' | 'latency';

export const EvalTrendChart: React.FC<EvalTrendChartProps> = ({ data }) => {
  const [metric, setMetric] = useState<MetricMode>('passRate');
  const [hoveredIdx, setHoveredIdx] = useState<number>(data.length - 1);
  const gradId = useId();

  const width = 560;
  const height = 210;
  const padLeft = 42;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const isPass = metric === 'passRate';
  const rawVals = data.map((pt) => (isPass ? pt.passRatePct : pt.avgLatencyMs));
  const minVal = 0;
  const maxVal = isPass
    ? 100
    : Math.max(100, Math.ceil(Math.max(...rawVals, 100) / 100) * 100);

  const coords = data.map((pt, idx) => {
    const val = isPass ? pt.passRatePct : pt.avgLatencyMs;
    const x =
      padLeft +
      (data.length > 1 ? (idx / (data.length - 1)) * plotW : plotW / 2);
    const span = maxVal - minVal || 1;
    const ratio = (val - minVal) / span;
    const y = padTop + plotH - Math.max(0, Math.min(1, ratio)) * plotH;
    return { x, y, pt, val };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(
          padTop + plotH
        ).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(
          1
        )} Z`
      : '';

  const gridTicks = isPass
    ? [0, 25, 50, 75, 100]
    : [0, Math.round(maxVal * 0.33), Math.round(maxVal * 0.67), maxVal];
  const active = coords[hoveredIdx] ?? coords[coords.length - 1];
  const strokeColor = isPass
    ? 'var(--tools-emerald)'
    : 'var(--tools-iris)';

  return (
    <section className="me2-tools-panel me2-evals-chart">
      <div className="me2-evals-chart__head">
        <div>
          <h2 className="me2-evals-chart__title">
            10-run performance trend
          </h2>
          <p className="me2-evals-chart__desc">
            {active
              ? `Run ${active.pt.runLabel} (${active.pt.dateLabel}): ${active.pt.passRatePct}% pass · ${active.pt.avgLatencyMs}ms avg`
              : 'Recent eval trajectory'}
          </p>
        </div>

        <div
          className="me2-evals-seg"
          role="group"
          aria-label="Trend metric"
        >
          <button
            type="button"
            data-active={isPass}
            aria-pressed={isPass}
            onClick={() => setMetric('passRate')}
            className="me2-evals-seg__btn"
          >
            Pass rate
          </button>
          <button
            type="button"
            data-active={!isPass}
            aria-pressed={!isPass}
            onClick={() => setMetric('latency')}
            className="me2-evals-seg__btn"
          >
            Latency
          </button>
        </div>
      </div>

      <div className="me2-evals-chart__body">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="10-run eval trend chart"
          className="me2-evals-chart__svg"
        >
          <defs>
            <linearGradient id={`${gradId}-area`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.22" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {gridTicks.map((tick) => {
            const ratio = (tick - minVal) / (maxVal - minVal);
            const y = padTop + plotH - ratio * plotH;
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
                  {isPass ? `${tick}%` : `${tick}`}
                </text>
              </g>
            );
          })}

          {areaPath && <path d={areaPath} fill={`url(#${gradId}-area)`} />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2.25"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {active && (
            <line
              x1={active.x}
              y1={padTop}
              x2={active.x}
              y2={padTop + plotH}
              stroke="var(--tools-border-strong)"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          )}

          {coords.map((c, idx) => {
            const isHovered = idx === hoveredIdx;
            return (
              <g
                key={`${c.pt.runLabel}-${idx}`}
                onMouseEnter={() => setHoveredIdx(idx)}
                className="cursor-pointer"
              >
                <rect
                  x={c.x - 16}
                  y={padTop}
                  width={32}
                  height={plotH + 22}
                  fill="transparent"
                />
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={isHovered ? 5 : 3.2}
                  fill={isHovered ? strokeColor : 'var(--tools-surface)'}
                  stroke={strokeColor}
                  strokeWidth="2"
                />
                {(idx % 2 === 0 || idx === coords.length - 1) && (
                  <text
                    x={c.x}
                    y={height - 8}
                    textAnchor="middle"
                    data-active={isHovered}
                    className="me2-evals-chart__xlabel"
                  >
                    {c.pt.runLabel.length > 10
                      ? `${c.pt.runLabel.slice(0, 9)}…`
                      : c.pt.runLabel}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
};
