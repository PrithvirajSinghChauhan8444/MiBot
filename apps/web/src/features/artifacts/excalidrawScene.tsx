import React, { useId } from 'react';

export type ExcalidrawCanvasTone = 'light' | 'dark';

export interface DrawingElement {
  id?: string;
  type?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  angle?: number;
  text?: string;
  fontSize?: number;
  strokeColor?: string;
  backgroundColor?: string;
  fillStyle?: string;
  strokeWidth?: number;
  points?: number[][];
  isDeleted?: boolean;
}

export interface ExcalidrawViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExcalidrawSceneData {
  elements: DrawingElement[];
  viewBox: ExcalidrawViewBox;
  background: string;
  defaultTone: ExcalidrawCanvasTone;
}

export const EXCALIDRAW_LIGHT_BG = '#ffffff';
export const EXCALIDRAW_DARK_BG = '#121212';

function parseHexColor(color: string): [number, number, number] | null {
  const value = color.trim().replace(/^#/, '');
  if (!/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(value)) return null;
  const full =
    value.length === 3
      ? value
          .split('')
          .map((char) => `${char}${char}`)
          .join('')
      : value;
  return [
    Number.parseInt(full.slice(0, 2), 16),
    Number.parseInt(full.slice(2, 4), 16),
    Number.parseInt(full.slice(4, 6), 16),
  ];
}

export function excalidrawToneForBackground(
  color: string | undefined
): ExcalidrawCanvasTone {
  if (!color) return 'light';
  const rgb = parseHexColor(color);
  if (!rgb) return 'light';
  const luminance = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  return luminance < 0.5 ? 'dark' : 'light';
}

function elementBounds(element: DrawingElement) {
  const x = element.x ?? 0;
  const y = element.y ?? 0;
  const points = element.points ?? [];
  if (
    (element.type === 'line' ||
      element.type === 'arrow' ||
      element.type === 'freedraw') &&
    points.length > 0
  ) {
    return {
      left: x + Math.min(...points.map(([pointX]) => pointX)),
      top: y + Math.min(...points.map(([, pointY]) => pointY)),
      right: x + Math.max(...points.map(([pointX]) => pointX)),
      bottom: y + Math.max(...points.map(([, pointY]) => pointY)),
    };
  }
  const width = element.width ?? 0;
  const height = element.height ?? 0;
  return {
    left: Math.min(x, x + width),
    top: Math.min(y, y + height),
    right: Math.max(x, x + width),
    bottom: Math.max(y, y + height),
  };
}

function computeViewBox(elements: DrawingElement[]): ExcalidrawViewBox {
  if (elements.length === 0) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }
  const bounds = elements.map(elementBounds);
  const minX = Math.min(...bounds.map((bound) => bound.left));
  const minY = Math.min(...bounds.map((bound) => bound.top));
  const maxX = Math.max(...bounds.map((bound) => bound.right));
  const maxY = Math.max(...bounds.map((bound) => bound.bottom));
  const padding = Math.max(16, Math.min(maxX - minX, maxY - minY) * 0.05);
  return {
    x: minX - padding,
    y: minY - padding,
    width: Math.max(maxX - minX, 1) + padding * 2,
    height: Math.max(maxY - minY, 1) + padding * 2,
  };
}

export function parseExcalidrawScene(
  content: string
): ExcalidrawSceneData | null {
  let parsed: {
    elements?: DrawingElement[];
    appState?: { viewBackgroundColor?: string };
  };
  try {
    parsed = JSON.parse(content) as typeof parsed;
  } catch {
    return null;
  }
  if (!Array.isArray(parsed.elements)) return null;
  const elements = parsed.elements.filter(
    (element) =>
      !element.isDeleted &&
      Number.isFinite(element.x) &&
      Number.isFinite(element.y) &&
      [
        'text',
        'line',
        'arrow',
        'freedraw',
        'ellipse',
        'diamond',
        'rectangle',
      ].includes(element.type ?? '')
  );
  const background =
    typeof parsed.appState?.viewBackgroundColor === 'string' &&
    parsed.appState.viewBackgroundColor.trim()
      ? parsed.appState.viewBackgroundColor.trim()
      : EXCALIDRAW_LIGHT_BG;
  return {
    elements,
    viewBox: computeViewBox(elements),
    background,
    defaultTone: excalidrawToneForBackground(background),
  };
}

function resolveStroke(
  element: DrawingElement,
  tone: ExcalidrawCanvasTone
): string {
  const original = element.strokeColor?.trim();
  if (!original) {
    return tone === 'dark' ? '#f0f6fc' : '#1e1e1e';
  }
  const lower = original.toLowerCase();
  if (
    tone === 'dark' &&
    ['#000', '#000000', '#1e1e1e', '#2f2f2f', '#343a40'].includes(lower)
  ) {
    return '#f0f6fc';
  }
  if (
    tone === 'light' &&
    ['#fff', '#ffffff', '#f0f6fc', '#f5f5f5'].includes(lower)
  ) {
    return '#1e1e1e';
  }
  return original;
}

interface ExcalidrawSceneSvgProps
  extends Omit<React.SVGProps<SVGSVGElement>, 'viewBox'> {
  elements: DrawingElement[];
  viewBox: ExcalidrawViewBox;
  tone: ExcalidrawCanvasTone;
}

export const ExcalidrawSceneSvg = React.forwardRef<
  SVGSVGElement,
  ExcalidrawSceneSvgProps
>(({ elements, viewBox, tone, ...svgProps }, ref) => {
  const markerId = `excalidraw-arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const markerStroke = tone === 'dark' ? '#f0f6fc' : '#1e1e1e';

  return (
    <svg
      ref={ref}
      viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
      preserveAspectRatio="xMidYMid meet"
      {...svgProps}
    >
      {elements.map((element, index) => {
        const x = element.x ?? 0;
        const y = element.y ?? 0;
        const width = Math.max(element.width ?? 0, 1);
        const height = Math.max(element.height ?? 0, 1);
        const stroke = resolveStroke(element, tone);
        const fill =
          element.fillStyle === 'solid' && element.backgroundColor
            ? element.backgroundColor
            : 'transparent';
        const transform = element.angle
          ? `rotate(${(element.angle * 180) / Math.PI} ${x + width / 2} ${y + height / 2})`
          : undefined;
        const key = element.id || `element-${index}`;

        if (element.type === 'text') {
          return (
            <text
              key={key}
              x={x}
              y={y + (element.fontSize ?? 20)}
              fill={stroke}
              fontSize={element.fontSize ?? 20}
              fontFamily="Arial, sans-serif"
              transform={transform}
            >
              {(element.text || '').split('\n').map((line, lineIndex) => (
                <tspan
                  key={`${key}-${lineIndex}`}
                  x={x}
                  dy={lineIndex ? '1.25em' : 0}
                >
                  {line}
                </tspan>
              ))}
            </text>
          );
        }

        if (
          element.type === 'line' ||
          element.type === 'arrow' ||
          element.type === 'freedraw'
        ) {
          const points = element.points ?? [
            [0, 0],
            [width, height],
          ];
          return (
            <polyline
              key={key}
              points={points
                .map(([pointX, pointY]) => `${x + pointX},${y + pointY}`)
                .join(' ')}
              fill="none"
              stroke={stroke}
              strokeWidth={element.strokeWidth ?? 2}
              strokeLinecap="round"
              strokeLinejoin="round"
              markerEnd={
                element.type === 'arrow' ? `url(#${markerId})` : undefined
              }
              transform={transform}
            />
          );
        }

        if (element.type === 'ellipse') {
          return (
            <ellipse
              key={key}
              cx={x + width / 2}
              cy={y + height / 2}
              rx={width / 2}
              ry={height / 2}
              fill={fill}
              stroke={stroke}
              strokeWidth={element.strokeWidth ?? 2}
              transform={transform}
            />
          );
        }

        if (element.type === 'diamond') {
          return (
            <polygon
              key={key}
              points={`${x + width / 2},${y} ${x + width},${y + height / 2} ${x + width / 2},${y + height} ${x},${y + height / 2}`}
              fill={fill}
              stroke={stroke}
              strokeWidth={element.strokeWidth ?? 2}
              transform={transform}
            />
          );
        }

        if (element.type === 'rectangle') {
          return (
            <rect
              key={key}
              x={x}
              y={y}
              width={width}
              height={height}
              rx={element.strokeWidth && element.strokeWidth < 2 ? 0 : 4}
              fill={fill}
              stroke={stroke}
              strokeWidth={element.strokeWidth ?? 2}
              transform={transform}
            />
          );
        }
        return null;
      })}
      <defs>
        <marker
          id={markerId}
          markerWidth="8"
          markerHeight="8"
          refX="7"
          refY="4"
          orient="auto"
        >
          <path
            d="M0,0 L8,4 L0,8"
            fill="none"
            stroke={markerStroke}
            strokeWidth="1.5"
          />
        </marker>
      </defs>
    </svg>
  );
});
ExcalidrawSceneSvg.displayName = 'ExcalidrawSceneSvg';
