import React, { useId, useState } from 'react';

export interface MonitorLineSeries {
  key: string;
  label: string;
  color: string;
  values: number[];
}

interface MonitorLineChartProps {
  title: string;
  description?: string;
  labels: string[];
  series: MonitorLineSeries[];
  unit?: string;
  valueFormatter?: (value: number) => string;
  emptyMessage?: string;
  height?: number;
}

function defaultFormat(value: number, unit?: string): string {
  if (!Number.isFinite(value)) return '—';
  const formatted =
    Math.abs(value) >= 1000
      ? value.toLocaleString('en-US', { maximumFractionDigits: 0 })
      : Math.abs(value) >= 10
        ? value.toFixed(1).replace(/\.0$/, '')
        : value.toFixed(2);
  return unit ? `${formatted} ${unit}` : formatted;
}

export const MonitorLineChart: React.FC<MonitorLineChartProps> = ({
  title,
  description,
  labels,
  series,
  unit,
  valueFormatter,
  emptyMessage = 'No measured turns yet.',
  height = 214,
}) => {
  const gradId = useId();
  const [hovered, setHovered] = useState<number | null>(null);
  const width = 680;
  const padLeft = 46;
  const padRight = 18;
  const padTop = 16;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const format = valueFormatter ?? ((value: number) => defaultFormat(value, unit));
  const pointCount = labels.length;
  const hasData = pointCount > 0 && series.some((item) => item.values.length > 0);

  const allValues = series.flatMap((item) => item.values.filter(Number.isFinite));
  const rawMax = allValues.length > 0 ? Math.max(...allValues, 0) : 0;
  const maxValue = Math.max(
    1,
    rawMax <= 10 ? Math.ceil(rawMax) : Math.ceil(rawMax / 10) * 10
  );
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(maxValue * ratio));
  const activeIdx =
    hovered !== null && hovered >= 0 && hovered < pointCount
      ? hovered
      : pointCount - 1;

  const xFor = (index: number) =>
    padLeft +
    (pointCount > 1 ? (index / (pointCount - 1)) * plotW : plotW / 2);
  const yFor = (value: number) =>
    padTop + plotH - Math.max(0, Math.min(1, value / maxValue)) * plotH;

  const paths = series.map((item) => {
    let path = '';
    item.values.forEach((value, index) => {
      if (!Number.isFinite(value)) return;
      path += `${path ? 'L' : 'M'} ${xFor(index).toFixed(1)} ${yFor(value).toFixed(1)} `;
    });
    return { ...item, path: path.trim() };
  });

  const activeLabel = labels[activeIdx] ?? '';
  const activeReadout = series
    .map((item) => `${item.label} ${format(item.values[activeIdx] ?? 0)}`)
    .join(' · ');

  return (
    <section className="me2-tools-panel me2-evals-chart me2-monitor-chart">
      <div className="me2-evals-chart__head">
        <div>
          <h2 className="me2-evals-chart__title">{title}</h2>
          {description && <p className="me2-evals-chart__desc">{description}</p>}
        </div>
        <div className="me2-monitor-chart__readout">
          {hasData && activeLabel && (
            <span className="me2-monitor-chart__active-label">{activeLabel}</span>
          )}
          <div className="me2-evals-legend">
            {series.map((item) => (
              <span key={item.key} className="me2-evals-legend__item">
                <span
                  className="me2-evals-legend__swatch"
                  style={{ background: item.color }}
                />
                {item.label}
              </span>
            ))}
          </div>
          {hasData && activeReadout && (
            <span className="me2-monitor-chart__active-values">{activeReadout}</span>
          )}
        </div>
      </div>

      <div className="me2-evals-chart__body">
        {!hasData ? (
          <div className="me2-evals-chart__empty me2-monitor-chart__empty">
            <p className="me2-evals-chart__empty-desc">{emptyMessage}</p>
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={title}
            className="me2-evals-chart__svg"
          >
            <defs>
              {series.map((item) => (
                <linearGradient
                  key={item.key}
                  id={`${gradId}-${item.key}`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor={item.color} stopOpacity="0.18" />
                  <stop offset="100%" stopColor={item.color} stopOpacity="0.01" />
                </linearGradient>
              ))}
            </defs>

            {ticks.map((tick) => {
              const y = yFor(tick);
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
                    {valueFormatter ? format(tick) : defaultFormat(tick, unit)}
                  </text>
                </g>
              );
            })}

            {paths.map((item, seriesIndex) => {
              const firstPoint = item.values.findIndex(Number.isFinite);
              const lastPoint = item.values.length - 1;
              const areaPath =
                seriesIndex === 0 && item.path && firstPoint >= 0
                  ? `${item.path} L ${xFor(lastPoint).toFixed(1)} ${(
                      padTop + plotH
                    ).toFixed(1)} L ${xFor(firstPoint).toFixed(1)} ${(
                      padTop + plotH
                    ).toFixed(1)} Z`
                  : '';
              return (
                <g key={item.key}>
                  {areaPath && (
                    <path
                      d={areaPath}
                      fill={`url(#${gradId}-${item.key})`}
                    />
                  )}
                  {item.path && (
                    <path
                      d={item.path}
                      fill="none"
                      stroke={item.color}
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                </g>
              );
            })}

            {activeIdx >= 0 && activeIdx < pointCount && (
              <line
                x1={xFor(activeIdx)}
                y1={padTop}
                x2={xFor(activeIdx)}
                y2={padTop + plotH}
                stroke="var(--tools-border-strong)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            )}

            {labels.map((label, index) => {
              const x = xFor(index);
              const isActive = index === activeIdx;
              const showLabel =
                pointCount <= 8 ||
                index % Math.ceil(pointCount / 7) === 0 ||
                index === pointCount - 1;
              return (
                <g
                  key={`${label}-${index}`}
                  onMouseEnter={() => setHovered(index)}
                  onFocus={() => setHovered(index)}
                  className="cursor-pointer"
                >
                  <rect
                    x={x - Math.max(12, plotW / Math.max(pointCount, 1) / 2)}
                    y={padTop}
                    width={Math.max(24, plotW / Math.max(pointCount, 1))}
                    height={plotH + 24}
                    fill="transparent"
                  />
                  {series.map((item) => {
                    const value = item.values[index];
                    if (!Number.isFinite(value)) return null;
                    return (
                      <circle
                        key={item.key}
                        cx={x}
                        cy={yFor(value)}
                        r={isActive ? 4.4 : 2.8}
                        fill={isActive ? item.color : 'var(--tools-surface)'}
                        stroke={item.color}
                        strokeWidth="1.8"
                      />
                    );
                  })}
                  {showLabel && (
                    <text
                      x={x}
                      y={height - 8}
                      textAnchor="middle"
                      data-active={isActive}
                      className="me2-evals-chart__xlabel"
                    >
                      {label.length > 10 ? `${label.slice(0, 9)}…` : label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>
    </section>
  );
};

export interface MonitorBarSeries {
  key: string;
  label: string;
  color: string;
}

export interface MonitorBarDatum {
  label: string;
  values: Record<string, number>;
}

interface MonitorStackedBarChartProps {
  title: string;
  description?: string;
  data: MonitorBarDatum[];
  series: MonitorBarSeries[];
  unit?: string;
  emptyMessage?: string;
  height?: number;
}

export const MonitorStackedBarChart: React.FC<MonitorStackedBarChartProps> = ({
  title,
  description,
  data,
  series,
  unit,
  emptyMessage = 'No buckets to plot yet.',
  height = 196,
}) => {
  const [hovered, setHovered] = useState<number | null>(null);
  const width = 680;
  const padLeft = 46;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const totals = data.map((datum) =>
    series.reduce((sum, item) => sum + (datum.values[item.key] ?? 0), 0)
  );
  const rawMax = Math.max(0, ...totals);
  const maxValue = Math.max(
    1,
    rawMax <= 10 ? Math.ceil(rawMax) : Math.ceil(rawMax / 10) * 10
  );
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(maxValue * ratio));
  const hasData = data.length > 0 && rawMax > 0;
  const groupW = plotW / Math.max(data.length, 1);
  const barW = Math.max(6, Math.min(30, groupW * 0.52));
  const activeIdx =
    hovered !== null && hovered >= 0 && hovered < data.length
      ? hovered
      : data.length - 1;

  return (
    <section className="me2-tools-panel me2-evals-chart me2-monitor-chart">
      <div className="me2-evals-chart__head">
        <div>
          <h2 className="me2-evals-chart__title">{title}</h2>
          {description && <p className="me2-evals-chart__desc">{description}</p>}
        </div>
        <div className="me2-evals-legend">
          {series.map((item) => (
            <span key={item.key} className="me2-evals-legend__item">
              <span
                className="me2-evals-legend__swatch"
                style={{ background: item.color }}
              />
              {item.label}
            </span>
          ))}
        </div>
      </div>

      <div className="me2-evals-chart__body">
        {!hasData ? (
          <div className="me2-evals-chart__empty me2-monitor-chart__empty">
            <p className="me2-evals-chart__empty-desc">{emptyMessage}</p>
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={title}
            className="me2-evals-chart__svg"
          >
            {ticks.map((tick) => {
              const y = padTop + plotH - (tick / maxValue) * plotH;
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

            {data.map((datum, index) => {
              const centerX = padLeft + groupW * index + groupW / 2;
              const total = totals[index] ?? 0;
              const totalH = (total / maxValue) * plotH;
              let offset = 0;
              const isActive = index === activeIdx;
              return (
                <g
                  key={`${datum.label}-${index}`}
                  onMouseEnter={() => setHovered(index)}
                  onFocus={() => setHovered(index)}
                >
                  <rect
                    x={centerX - groupW / 2}
                    y={padTop}
                    width={groupW}
                    height={plotH + 24}
                    fill="transparent"
                  />
                  <rect
                    x={centerX - barW / 2}
                    y={padTop + plotH - totalH}
                    width={barW}
                    height={totalH}
                    rx="4"
                    fill="var(--tools-surface-inset)"
                    opacity={isActive ? 0.55 : 0.25}
                  />
                  {series.map((item) => {
                    const value = datum.values[item.key] ?? 0;
                    if (value <= 0) return null;
                    const segH = (value / maxValue) * plotH;
                    const y = padTop + plotH - offset - segH;
                    offset += segH;
                    return (
                      <rect
                        key={item.key}
                        x={centerX - barW / 2}
                        y={y}
                        width={barW}
                        height={Math.max(segH, 1)}
                        rx="2.5"
                        fill={item.color}
                        opacity={isActive ? 1 : 0.8}
                      >
                        <title>{`${datum.label} · ${item.label}: ${value}${unit ? ` ${unit}` : ''}`}</title>
                      </rect>
                    );
                  })}
                  {data.length <= 12 && (
                    <text
                      x={centerX}
                      y={height - 9}
                      textAnchor="middle"
                      className="me2-evals-chart__xlabel"
                      data-active={isActive}
                    >
                      {datum.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>
    </section>
  );
};
