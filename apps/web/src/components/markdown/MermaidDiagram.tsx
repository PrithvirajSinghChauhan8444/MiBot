import React, { useEffect, useId, useState } from 'react';
import { useThemeMode } from '../../state/appearance/ThemeContext';
import type { ResolvedTheme } from '../../state/appearance/themeStorage';
import { CodeBlock } from './CodeBlock';

interface MermaidDiagramProps {
  chart: string;
}

const DARK_MERMAID_CONFIG = {
  startOnLoad: false,
  securityLevel: 'strict' as const,
  theme: 'dark' as const,
  fontFamily: 'Figtree, -apple-system, BlinkMacSystemFont, sans-serif',
  themeVariables: {
    background: '#101010',
    primaryColor: '#1D2433',
    primaryTextColor: '#E5EAF2',
    primaryBorderColor: '#4A5570',
    lineColor: '#8A93A6',
    secondaryColor: '#232323',
    tertiaryColor: '#181818',
    clusterBkg: '#141414',
    clusterBorder: '#333333',
    edgeLabelBackground: '#101010',
  },
};

const LIGHT_MERMAID_CONFIG = {
  startOnLoad: false,
  securityLevel: 'strict' as const,
  theme: 'default' as const,
  fontFamily: 'Figtree, -apple-system, BlinkMacSystemFont, sans-serif',
  themeVariables: {
    background: '#ffffff',
    primaryColor: '#eef3ff',
    primaryTextColor: '#0f172a',
    primaryBorderColor: '#9fb4f5',
    lineColor: '#475569',
    secondaryColor: '#f1f5f9',
    tertiaryColor: '#f8fafc',
    clusterBkg: '#f8fafc',
    clusterBorder: '#cbd5e1',
    edgeLabelBackground: '#ffffff',
  },
};

const RENDER_DEBOUNCE_MS = 140;

export const MermaidDiagram: React.FC<MermaidDiagramProps> = ({ chart }) => {
  const { resolvedTheme } = useThemeMode();
  const rawId = useId();
  const diagramId = `me2-mermaid-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}-${resolvedTheme}`;
  const [svg, setSvg] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    const timer = window.setTimeout(() => {
      void renderMermaidDiagram(diagramId, chart, resolvedTheme)
        .then((renderedSvg) => {
          if (cancelled) return;
          setSvg(renderedSvg);
        })
        .catch((error: unknown) => {
          console.error('Failed to render Mermaid diagram', error);
          if (!cancelled) setFailed(true);
        });
    }, RENDER_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [chart, diagramId, resolvedTheme]);

  if (failed) {
    return (
      <div className="my-3">
        <p className="mb-1 text-xs text-ink-muted">Diagram preview unavailable — showing source.</p>
        <CodeBlock code={chart} language="mermaid" />
      </div>
    );
  }

  return (
    <div className="me2-mermaid me2-scroll my-3 overflow-x-auto rounded-xl border border-line bg-surface-subtle px-4 py-4">
      {svg ? (
        <div className="flex min-w-fit justify-center" dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <div className="flex min-h-20 items-center justify-center text-xs text-ink-muted">
          Rendering diagram…
        </div>
      )}
    </div>
  );
};

async function renderMermaidDiagram(
  id: string,
  chart: string,
  themeMode: ResolvedTheme
): Promise<string> {
  const mermaid = (await import('mermaid')).default;
  mermaid.initialize(themeMode === 'light' ? LIGHT_MERMAID_CONFIG : DARK_MERMAID_CONFIG);
  const result = await mermaid.render(id, chart);
  return result.svg;
}
