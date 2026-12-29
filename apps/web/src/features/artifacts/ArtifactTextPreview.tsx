import React, { useMemo, useRef, useState } from 'react';
import hljs from 'highlight.js/lib/common';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Copy,
  Maximize2,
  Minus,
  Moon,
  Plus,
  Sun,
} from 'lucide-react';
import { MarkdownContent } from '../../components/markdown/MarkdownContent';
import {
  EXCALIDRAW_DARK_BG,
  EXCALIDRAW_LIGHT_BG,
  ExcalidrawSceneSvg,
  parseExcalidrawScene,
  type ExcalidrawCanvasTone,
  type ExcalidrawSceneData,
} from './excalidrawScene';

interface ArtifactTextPreviewProps {
  filename: string;
  content: string;
  contentType: string;
}

const EXTENSION_LANGUAGE: Record<string, string> = {
  json: 'json',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  go: 'go',
  rs: 'rust',
  java: 'java',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  css: 'css',
  scss: 'scss',
  html: 'xml',
  htm: 'xml',
  xml: 'xml',
  svg: 'xml',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  yml: 'yaml',
  yaml: 'yaml',
  toml: 'ini',
  ini: 'ini',
  sql: 'sql',
};

function detectLanguage(filename: string, contentType: string): string | null {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  if (EXTENSION_LANGUAGE[ext]) return EXTENSION_LANGUAGE[ext];
  if (contentType === 'application/json' || contentType.endsWith('+json')) {
    return 'json';
  }
  if (contentType === 'text/html') return 'xml';
  if (contentType === 'text/css') return 'css';
  if (contentType.includes('javascript')) return 'javascript';
  if (contentType.includes('yaml')) return 'yaml';
  if (contentType.includes('xml')) return 'xml';
  return null;
}

function formatJSON(content: string): string {
  try {
    return JSON.stringify(JSON.parse(content), null, 2);
  } catch {
    return content;
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function highlightContent(content: string, language: string): string {
  if (language && hljs.getLanguage(language)) {
    try {
      return hljs.highlight(content, {
        language,
        ignoreIllegals: true,
      }).value;
    } catch (error) {
      console.error(`Failed to highlight artifact content as ${language}`, error);
    }
  }
  return escapeHtml(content);
}

function splitHighlightedLines(html: string): string[] {
  const lines: string[] = [];
  const openTags: string[] = [];
  let current = '';
  let index = 0;

  while (index < html.length) {
    if (html[index] === '<') {
      const end = html.indexOf('>', index);
      if (end === -1) {
        current += html.slice(index);
        break;
      }
      const tag = html.slice(index, end + 1);
      if (tag.startsWith('</')) {
        openTags.pop();
      } else {
        openTags.push(tag);
      }
      current += tag;
      index = end + 1;
    } else if (html[index] === '\n') {
      for (let i = openTags.length - 1; i >= 0; i -= 1) {
        const match = openTags[i].match(/^<([a-zA-Z0-9-]+)/);
        if (match) current += `</${match[1]}>`;
      }
      lines.push(current);
      current = openTags.join('');
      index += 1;
    } else {
      current += html[index];
      index += 1;
    }
  }
  lines.push(current);
  return lines;
}

const ArtifactCodePreview: React.FC<{
  content: string;
  language: string;
}> = ({ content, language }) => {
  const [copied, setCopied] = useState(false);
  const highlighted = useMemo(
    () => highlightContent(content, language),
    [content, language]
  );
  const lines = useMemo(() => splitHighlightedLines(highlighted), [highlighted]);
  const languageLabel = language === 'plaintext' ? 'Text' : language.toUpperCase();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch (error) {
      console.error('Failed to copy artifact preview to clipboard', error);
    }
  };

  return (
    <div className="me2-artifacts-code-viewer overflow-hidden rounded-xl border border-[var(--art-card-border)] bg-[var(--art-card-bg)]">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--art-card-border)] px-3 py-1.5">
        <span className="font-mono text-[11px] uppercase tracking-wide text-[var(--art-muted)]">
          {languageLabel}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label={copied ? 'Code copied' : 'Copy code'}
          className="me2-pressable inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[var(--art-muted)] hover:bg-[var(--art-item-hover)] hover:text-[var(--art-heading)] cursor-pointer"
        >
          {copied ? (
            <Check className="me2-check-pop h-3 w-3" aria-hidden="true" />
          ) : (
            <Copy className="h-3 w-3" aria-hidden="true" />
          )}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <div className="me2-scroll overflow-auto overscroll-contain">
        <div className="me2-markdown w-max min-w-full py-2">
          <pre className="me2-artifacts-code-pre font-mono text-xs leading-[1.65]">
            <code className="hljs block">
              {lines.map((line, index) => (
                <span key={index} className="me2-artifacts-code-line">
                  <span aria-hidden="true" className="me2-artifacts-code-gutter">
                    {index + 1}
                  </span>
                  <span
                    className="me2-artifacts-code-text"
                    dangerouslySetInnerHTML={{ __html: line || ' ' }}
                  />
                </span>
              ))}
            </code>
          </pre>
        </div>
      </div>
    </div>
  );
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
      <div className="mx-auto max-w-4xl px-2 py-2 text-[var(--art-muted)] sm:px-4 sm:py-4">
        <MarkdownContent content={content} />
      </div>
    );
  }

  if (isDrawing) {
    const drawing = renderExcalidraw(content);
    if (drawing) return drawing;
  }

  if (isJSON || isDrawing) {
    return <ArtifactCodePreview content={formatJSON(content)} language="json" />;
  }

  const language = detectLanguage(filename, contentType);
  if (language) {
    return (
      <ArtifactCodePreview
        content={language === 'json' ? formatJSON(content) : content}
        language={language}
      />
    );
  }

  const trimmed = content.trimStart();
  if (
    (trimmed.startsWith('{') || trimmed.startsWith('[')) &&
    content.length <= 200 * 1024
  ) {
    try {
      const parsed: unknown = JSON.parse(content);
      return (
        <ArtifactCodePreview
          content={JSON.stringify(parsed, null, 2)}
          language="json"
        />
      );
    } catch {
      // Fall back to plain text when the file only resembles JSON.
    }
  }

  return (
    <pre className="min-h-full whitespace-pre-wrap break-words p-2 font-mono text-xs leading-relaxed text-[var(--art-heading)]">
      {content}
    </pre>
  );
};

function renderExcalidraw(content: string): React.ReactNode | null {
  const scene = parseExcalidrawScene(content);
  if (!scene) return null;
  if (scene.elements.length === 0) {
    return (
      <div className="flex min-h-64 items-center justify-center text-sm text-[var(--art-muted)]">
        This drawing has no visible elements.
      </div>
    );
  }
  return <ExcalidrawPreview scene={scene} />;
}

interface PanOrigin {
  pointerX: number;
  pointerY: number;
  viewBox: ExcalidrawSceneData['viewBox'];
}

const ExcalidrawPreview: React.FC<{ scene: ExcalidrawSceneData }> = ({
  scene,
}) => {
  const { elements, viewBox: initialViewBox } = scene;
  const svgRef = useRef<SVGSVGElement>(null);
  const panOrigin = useRef<PanOrigin | null>(null);
  const [viewBox, setViewBox] = useState(initialViewBox);
  const [panning, setPanning] = useState(false);
  const [canvasTone, setCanvasTone] = useState<ExcalidrawCanvasTone>(
    scene.defaultTone
  );
  const canvasBackground =
    canvasTone === 'light' ? EXCALIDRAW_LIGHT_BG : EXCALIDRAW_DARK_BG;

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
    <div
      className="relative h-full min-h-[520px] overflow-hidden rounded-xl transition-colors"
      style={{ backgroundColor: canvasBackground }}
    >
      <div className="absolute left-3 top-3 z-10 inline-flex items-center gap-0.5 rounded-full bg-[var(--art-card-bg)] p-0.5 ring-1 ring-[var(--art-card-border)]">
        <button
          type="button"
          aria-label="Light canvas"
          title="Light canvas"
          aria-pressed={canvasTone === 'light'}
          onClick={() => setCanvasTone('light')}
          className={`me2-pressable inline-flex h-8 w-8 items-center justify-center rounded-full cursor-pointer ${
            canvasTone === 'light'
              ? 'me2-artifacts-inverse'
              : 'text-[var(--art-muted)] hover:bg-[var(--art-item-hover)] hover:text-[var(--art-heading)]'
          }`}
        >
          <Sun className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Dark canvas"
          title="Dark canvas"
          aria-pressed={canvasTone === 'dark'}
          onClick={() => setCanvasTone('dark')}
          className={`me2-pressable inline-flex h-8 w-8 items-center justify-center rounded-full cursor-pointer ${
            canvasTone === 'dark'
              ? 'me2-artifacts-inverse'
              : 'text-[var(--art-muted)] hover:bg-[var(--art-item-hover)] hover:text-[var(--art-heading)]'
          }`}
        >
          <Moon className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-xl bg-[var(--art-card-bg)] p-1 ring-1 ring-[var(--art-card-border)]">
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out"
          onClick={() => zoom(1.25)}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--art-muted)] transition-colors hover:bg-[var(--art-item-hover)] hover:text-[var(--art-heading)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--route-accent)]"
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Reset zoom to fit"
          title="Fit diagram"
          onClick={() => setViewBox(initialViewBox)}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--art-muted)] transition-colors hover:bg-[var(--art-item-hover)] hover:text-[var(--art-heading)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--route-accent)]"
        >
          <Maximize2 className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in"
          onClick={() => zoom(0.8)}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--art-muted)] transition-colors hover:bg-[var(--art-item-hover)] hover:text-[var(--art-heading)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--route-accent)]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <p className="pointer-events-none absolute bottom-3 left-4 z-10 text-[14px] text-[var(--art-muted)]">
        Drag canvas or use the move pad
      </p>
      <div
        role="group"
        aria-label="Move diagram"
        className="absolute bottom-3 right-3 z-10 grid grid-cols-3 gap-0.5 rounded-xl bg-[var(--art-card-bg)] p-1 ring-1 ring-[var(--art-card-border)]"
      >
        <span />
        <button
          type="button"
          aria-label="Move diagram up"
          onClick={() => panBy(0, -0.15)}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--art-muted)] transition-colors hover:bg-[var(--art-item-hover)] hover:text-[var(--art-heading)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--route-accent)]"
        >
          <ArrowUp className="h-4 w-4" aria-hidden="true" />
        </button>
        <span />
        <button
          type="button"
          aria-label="Move diagram left"
          onClick={() => panBy(-0.15, 0)}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--art-muted)] transition-colors hover:bg-[var(--art-item-hover)] hover:text-[var(--art-heading)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--route-accent)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        <span className="flex h-8 w-8 items-center justify-center text-[11px] font-medium text-[var(--art-muted)]">
          MOVE
        </span>
        <button
          type="button"
          aria-label="Move diagram right"
          onClick={() => panBy(0.15, 0)}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--art-muted)] transition-colors hover:bg-[var(--art-item-hover)] hover:text-[var(--art-heading)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--route-accent)]"
        >
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
        <span />
        <button
          type="button"
          aria-label="Move diagram down"
          onClick={() => panBy(0, 0.15)}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--art-muted)] transition-colors hover:bg-[var(--art-item-hover)] hover:text-[var(--art-heading)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--route-accent)]"
        >
          <ArrowDown className="h-4 w-4" aria-hidden="true" />
        </button>
        <span />
      </div>

      <ExcalidrawSceneSvg
        ref={svgRef}
        role="img"
        aria-label="Excalidraw diagram preview. Drag to pan."
        elements={elements}
        viewBox={viewBox}
        tone={canvasTone}
        className={`h-full min-h-[520px] w-full touch-none select-none ${
          panning ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        onPointerDown={beginPan}
        onPointerMove={movePan}
        onPointerUp={endPan}
        onPointerCancel={endPan}
      />
    </div>
  );
};
