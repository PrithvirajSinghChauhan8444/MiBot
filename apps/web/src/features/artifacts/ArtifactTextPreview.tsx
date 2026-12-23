import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Maximize2,
  Minus,
  Plus,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface ArtifactTextPreviewProps {
  filename: string;
  content: string;
  contentType: string;
}

interface DrawingElement {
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

const JSON_TOKEN =
  /("(?:\\.|[^"\\])*")(?=\s*:)|("(?:\\.|[^"\\])*")|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b|([{}[\],:])/g;

function formatJSON(content: string): string {
  try {
    return JSON.stringify(JSON.parse(content), null, 2);
  } catch {
    return content;
  }
}

function renderHighlightedJSON(content: string): React.ReactNode[] {
  const rows: React.ReactNode[] = [];
  let previousIndex = 0;
  let tokenIndex = 0;

  for (const match of content.matchAll(JSON_TOKEN)) {
    const index = match.index ?? 0;
    if (index > previousIndex) rows.push(content.slice(previousIndex, index));
    const token = match[0];
    const tokenClass = match[1]
      ? 'text-[#E2D8CA]'
      : match[2]
        ? 'text-[#7FD1AE]'
        : match[3]
        ? 'text-[var(--route-accent)]'
        : match[4]
          ? 'text-[#DFCDD5]'
          : 'text-[#A2A2A2]';
    rows.push(
      <span key={`token-${tokenIndex++}`} className={tokenClass}>
 {token}
      </span>
    );
    previousIndex = index + token.length;
  }
  if (previousIndex < content.length) rows.push(content.slice(previousIndex));
  return rows;
}

const MARKDOWN_COMPONENTS = {
  h1: ({ children }: React.PropsWithChildren) => (
    <h1 className="mb-4 mt-7 text-2xl font-bold text-[#F5F5F5] first:mt-0">
 {children}
    </h1>
  ),
  h2: ({ children }: React.PropsWithChildren) => (
    <h2 className="mb-3 mt-7 text-xl font-semibold text-[#F5F5F5]">{children}</h2>
  ),
  h3: ({ children }: React.PropsWithChildren) => (
    <h3 className="mb-2 mt-5 text-base font-semibold text-[#F5F5F5]">{children}</h3>
  ),
  p: ({ children }: React.PropsWithChildren) => (
    <p className="mb-4 leading-7 text-[#CACACA]">{children}</p>
  ),
  ul: ({ children }: React.PropsWithChildren) => (
    <ul className="mb-4 ml-6 list-disc space-y-1.5 text-[#CACACA]">{children}</ul>
  ),
  ol: ({ children }: React.PropsWithChildren) => (
    <ol className="mb-4 ml-6 list-decimal space-y-1.5 text-[#CACACA]">{children}</ol>
  ),
  li: ({ children }: React.PropsWithChildren) => <li className="pl-1 leading-7">{children}</li>,
  blockquote: ({ children }: React.PropsWithChildren) => (
    <blockquote className="mb-4 border-l-4 border-[#3F3F3F] pl-4 text-[#C4C4C4]">
 {children}
    </blockquote>
  ),
  hr: () => <hr className="my-6 border-[#333333]" />,
  table: ({ children }: React.PropsWithChildren) => (
    <div className="mb-4 overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">{children}</table>
    </div>
  ),
  th: ({ children }: React.PropsWithChildren) => (
    <th className="border-b border-[#3F3F3F] px-3 py-2 font-semibold text-[#F5F5F5]">
 {children}
    </th>
  ),
  td: ({ children }: React.PropsWithChildren) => (
    <td className="border-b border-[#333333] px-3 py-2 text-[#CACACA]">{children}</td>
  ),
  a: ({ children, href }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-[var(--route-accent-ink)] underline decoration-[#332E5A] underline-offset-2 hover:decoration-[var(--route-accent-ink)]"
    >
 {children}
    </a>
  ),
  code: ({ children, className }: React.HTMLAttributes<HTMLElement>) => (
    <code className={`rounded bg-[#2F2F2F] px-1.5 py-0.5 font-mono text-[0.9em] text-[#CACACA] ${className ?? ''}`}>
 {children}
    </code>
  ),
  pre: ({ children }: React.HTMLAttributes<HTMLPreElement>) => (
    <pre className="mb-4 overflow-x-auto rounded-lg border border-[#333333] bg-[#2D2D2D] p-4 text-xs leading-relaxed">
 {children}
    </pre>
  ),
};

export const ArtifactTextPreview: React.FC<ArtifactTextPreviewProps> = ({
  filename,
  content,
  contentType,
}) => {
  const isMarkdown =
    /\.md(?:own)?$/i.test(filename) ||
    contentType === 'text/markdown';
  const isJSON =
    /\.json$/i.test(filename) ||
    contentType === 'application/json' ||
    contentType.endsWith('+json');
  const isDrawing = /\.excalidraw$/i.test(filename);

  if (isMarkdown) {
    return (
      <div className="mx-auto max-w-4xl bg-[#181818] px-5 py-6 sm:px-9 sm:py-8">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
 {content}
        </ReactMarkdown>
      </div>
    );
  }

  if (isDrawing) {
    const drawing = renderExcalidraw(content);
    if (drawing) return drawing;
  }

  const text = isJSON || isDrawing ? formatJSON(content) : content;
  return (
    <pre className="min-h-full whitespace-pre-wrap break-words bg-[#181818] p-4 font-mono text-xs leading-relaxed text-[#DCE3EE]">
 {isJSON || isDrawing ? renderHighlightedJSON(text) : text}
    </pre>
  );
};

function renderExcalidraw(content: string): React.ReactNode | null {
  let elements: DrawingElement[];
  try {
    const parsed = JSON.parse(content) as { elements?: DrawingElement[] };
    if (!Array.isArray(parsed.elements)) return null;
    elements = parsed.elements.filter(
      (element) =>
        !element.isDeleted &&
        Number.isFinite(element.x) &&
        Number.isFinite(element.y) &&
        ['text', 'line', 'arrow', 'freedraw', 'ellipse', 'diamond', 'rectangle'].includes(
          element.type ?? ''
        )
    );
  } catch {
    return null;
  }

  if (elements.length === 0) {
    return (
      <div className="flex min-h-64 items-center justify-center text-sm text-[#A2A2A2]">
        This drawing has no visible elements.
      </div>
    );
  }

  return (
    <ExcalidrawPreview elements={elements} />
  );
}

interface ViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PanOrigin {
  pointerX: number;
  pointerY: number;
  viewBox: ViewBox;
}

const ExcalidrawPreview: React.FC<{ elements: DrawingElement[] }> = ({
  elements,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const panOrigin = useRef<PanOrigin | null>(null);
  const bounds = elements.map(elementBounds);
  const minX = Math.min(...bounds.map((bound) => bound.left));
  const minY = Math.min(...bounds.map((bound) => bound.top));
  const maxX = Math.max(...bounds.map((bound) => bound.right));
  const maxY = Math.max(...bounds.map((bound) => bound.bottom));
  const padding = Math.max(16, Math.min(maxX - minX, maxY - minY) * 0.05);
  const initialViewBox: ViewBox = {
    x: minX - padding,
    y: minY - padding,
    width: Math.max(maxX - minX, 1) + padding * 2,
    height: Math.max(maxY - minY, 1) + padding * 2,
  };
  const [viewBox, setViewBox] = useState(initialViewBox);
  const [panning, setPanning] = useState(false);

  const zoom = (factor: number) => {
    setViewBox((current) => {
      const width = Math.min(
        initialViewBox.width * 4,
        Math.max(initialViewBox.width * 0.2, current.width * factor)
      );
      const height = Math.min(
        initialViewBox.height * 4,
        Math.max(initialViewBox.height * 0.2, current.height * factor)
      );
      return {
        x: current.x + (current.width - width) / 2,
        y: current.y + (current.height - height) / 2,
        width,
        height,
      };
    });
  };

  const panBy = (horizontal: number, vertical: number) => {
    setViewBox((current) => ({
      ...current,
      x: current.x + current.width * horizontal,
      y: current.y + current.height * vertical,
    }));
  };

  const beginPan = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    panOrigin.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      viewBox,
    };
    setPanning(true);
  };

  const movePan = (event: React.PointerEvent<SVGSVGElement>) => {
    const origin = panOrigin.current;
    const svg = svgRef.current;
    if (!origin || !svg) return;
    const rect = svg.getBoundingClientRect();
    const scaleX = origin.viewBox.width / rect.width;
    const scaleY = origin.viewBox.height / rect.height;
    setViewBox({
      ...origin.viewBox,
      x: origin.viewBox.x - (event.clientX - origin.pointerX) * scaleX,
      y: origin.viewBox.y - (event.clientY - origin.pointerY) * scaleY,
    });
  };

  const endPan = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    panOrigin.current = null;
    setPanning(false);
  };

  return (
    <div className="relative h-full min-h-[520px] overflow-hidden rounded-xl bg-[#181818]">
      <div className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-xl bg-[#1D1D1D] p-1 shadow-[0_2px_12px_rgba(20,23,31,0.12)] ring-1 ring-black/[0.06]">
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out"
          onClick={() => zoom(1.25)}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#B6B6B6] transition-colors hover:bg-[#1F1F1F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--route-accent)]"
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Reset zoom to fit"
          title="Fit diagram"
          onClick={() => setViewBox(initialViewBox)}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#B6B6B6] transition-colors hover:bg-[#1F1F1F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--route-accent)]"
        >
          <Maximize2 className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in"
          onClick={() => zoom(0.8)}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#B6B6B6] transition-colors hover:bg-[#1F1F1F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--route-accent)]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <p className="pointer-events-none absolute bottom-3 left-4 z-10 text-[14px] text-[#909090]">
        Drag canvas or use the move pad
      </p>
      <div
        role="group"
        aria-label="Move diagram"
        className="absolute bottom-3 right-3 z-10 grid grid-cols-3 gap-0.5 rounded-xl bg-[#1D1D1D] p-1 shadow-[0_2px_12px_rgba(20,23,31,0.12)] ring-1 ring-black/[0.06]"
      >
        <span />
        <button
          type="button"
          aria-label="Move diagram up"
          onClick={() => panBy(0, -0.15)}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B6B6B6] hover:bg-[#1F1F1F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--route-accent)]"
        >
          <ArrowUp className="h-4 w-4" aria-hidden="true" />
        </button>
        <span />
        <button
          type="button"
          aria-label="Move diagram left"
          onClick={() => panBy(-0.15, 0)}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B6B6B6] hover:bg-[#1F1F1F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--route-accent)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        <span className="flex h-8 w-8 items-center justify-center text-[11px] font-medium text-[#909090]">
          MOVE
        </span>
        <button
          type="button"
          aria-label="Move diagram right"
          onClick={() => panBy(0.15, 0)}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B6B6B6] hover:bg-[#1F1F1F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--route-accent)]"
        >
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
        <span />
        <button
          type="button"
          aria-label="Move diagram down"
          onClick={() => panBy(0, 0.15)}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B6B6B6] hover:bg-[#1F1F1F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--route-accent)]"
        >
          <ArrowDown className="h-4 w-4" aria-hidden="true" />
        </button>
        <span />
      </div>
      <svg
        ref={svgRef}
        role="img"
        aria-label="Excalidraw diagram preview. Drag to pan."
        viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
        className={`h-full min-h-[520px] w-full touch-none select-none ${
          panning ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={beginPan}
        onPointerMove={movePan}
        onPointerUp={endPan}
        onPointerCancel={endPan}
      >
 {elements.map((element, index) => {
          const x = element.x ?? 0;
          const y = element.y ?? 0;
          const width = Math.max(element.width ?? 0, 1);
          const height = Math.max(element.height ?? 0, 1);
          const stroke = element.strokeColor || '#404040';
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
                  <tspan key={`${key}-${lineIndex}`} x={x} dy={lineIndex ? '1.25em' : 0}>
 {line}
                  </tspan>
                ))}
              </text>
            );
          }

          if (element.type === 'line' || element.type === 'arrow' || element.type === 'freedraw') {
            const points = element.points ?? [[0, 0], [width, height]];
            return (
              <polyline
                key={key}
                points={points.map(([px, py]) => `${x + px},${y + py}`).join(' ')}
                fill="none"
                stroke={stroke}
                strokeWidth={element.strokeWidth ?? 2}
                strokeLinecap="round"
                strokeLinejoin="round"
                markerEnd={element.type === 'arrow' ? 'url(#artifact-arrow)' : undefined}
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
          <marker id="artifact-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8" fill="none" stroke="#404040" strokeWidth="1.5" />
          </marker>
        </defs>
      </svg>
    </div>
  );
};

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
