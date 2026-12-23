import React from 'react';
import { Card } from '../../../components/ui/Card';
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

  const maxMs = 1600;
  const targetMs = 1000;
  const targetY = padTop + plotH - (targetMs / maxMs) * plotH;
  const gridTicks = [0, 400, 800, 1200, 1600];

  const groupWidth = plotW / Math.max(suites.length, 1);

  return (
    <Card className="bg-[#181818]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[#F5F5F5]">
            Latency by Suite (Avg vs. p95)
          </h2>
          <p className="mt-0.5 text-xs text-[#C4C4C4]">
            Dashed line marks the 1,000ms responsiveness target.
          </p>
        </div>

        <div className="flex items-center gap-3 text-[14px] text-[#C4C4C4]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--route-accent)]" />
            Avg
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#181538]" />
            p95
          </span>
        </div>
      </div>

      <div className="mt-3 w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Average and p95 latency bar chart by suite"
          className="h-auto w-full overflow-visible"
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
                  stroke="#EFEFEF"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-[#A2A2A2] text-[13px] tabular-nums"
                >
 {tick}
                </text>
              </g>
            );
          })}

 {/* 1000ms Target SLA Line */}
          <line
            x1={padLeft}
            y1={targetY}
            x2={width - padRight}
            y2={targetY}
            stroke="#D98816"
            strokeWidth="1.25"
            strokeDasharray="4 4"
          />
          <text
            x={padLeft + 6}
            y={targetY - 5}
            textAnchor="start"
            className="fill-[#F0B860] text-[13px] font-medium tabular-nums"
          >
            1000ms target
          </text>

 {/* Bars per Suite */}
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
                  fill="#1E1E1E"
                />
                <rect
                  x={centerX + 2}
                  y={padTop + plotH - p95H}
                  width={barW}
                  height={p95H}
                  rx="4"
                  fill="#9A93EC"
                />
                <text
                  x={centerX - barW / 2 - 2}
                  y={padTop + plotH - avgH - 5}
                  textAnchor="middle"
                  className="fill-[#F5F5F5] text-[13px] font-medium tabular-nums"
                >
 {suite.avgLatencyMs}
                </text>
                <text
                  x={centerX + barW / 2 + 2}
                  y={padTop + plotH - p95H - 5}
                  textAnchor="middle"
                  className="fill-[var(--route-accent-ink)] text-[13px] font-medium tabular-nums"
                >
 {suite.p95LatencyMs}
                </text>
                <text
                  x={centerX}
                  y={height - 12}
                  textAnchor="middle"
                  className="fill-[#C4C4C4] text-[13px] font-medium"
                >
 {suite.shortName}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </Card>
  );
};
