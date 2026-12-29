import React, { useEffect, useRef, useState } from 'react';
import { getArtifactPreview } from '../../api/artifacts';
import type { ArtifactItem } from '../../types/memory';
import {
  EXCALIDRAW_DARK_BG,
  EXCALIDRAW_LIGHT_BG,
  ExcalidrawSceneSvg,
  parseExcalidrawScene,
  type ExcalidrawSceneData,
} from './excalidrawScene';

export interface ArtifactThumbnailEntry {
  kind:
    | 'image'
    | 'pdf'
    | 'video'
    | 'audio'
    | 'html'
    | 'excalidraw'
    | 'text'
    | 'none';
  url?: string;
  content?: string;
  scene?: ExcalidrawSceneData;
}

interface ArtifactGridPreviewProps {
  artifact: ArtifactItem;
  cache: Map<string, ArtifactThumbnailEntry>;
  cacheKey: string;
}

function compactThumbnailText(filename: string, content: string): string {
  const isMarkdown = /\.(md|markdown)$/i.test(filename);
  const lines = content.replaceAll('\r', '').split('\n');
  const processed = isMarkdown
    ? lines.map((line) =>
        line
          .replace(/^#{1,6}\s+/, '')
          .replace(/^[-*+]\s+/, '• ')
          .replace(/^>\s?/, '')
          .replace(/\*\*(.*?)\*\*/g, '$1')
          .replace(/`([^`]+)`/g, '$1')
      )
    : lines;
  return processed
    .filter((line) => line.trim().length > 0)
    .slice(0, 9)
    .join('\n')
    .slice(0, 650);
}

export const ArtifactGridPreview: React.FC<ArtifactGridPreviewProps> = ({
  artifact,
  cache,
  cacheKey,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(() => cache.has(cacheKey));
  const [entry, setEntry] = useState<ArtifactThumbnailEntry | null>(
    () => cache.get(cacheKey) ?? null
  );

  useEffect(() => {
    const cached = cache.get(cacheKey);
    if (cached) {
      setEntry(cached);
      setVisible(true);
      return;
    }
    setEntry(null);
    setVisible(false);
  }, [cache, cacheKey]);

  useEffect(() => {
    if (visible || entry) return;
    const node = containerRef.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((item) => item.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '180px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [entry, visible]);

  useEffect(() => {
    if (!visible || entry) return;
    const controller = new AbortController();
    let active = true;

    void getArtifactPreview(artifact.id, controller.signal)
      .then(async ({ blob, contentType }) => {
        if (!active) return;
        const type = contentType.split(';')[0].toLowerCase();
        const filename = artifact.filename.toLowerCase();
        let next: ArtifactThumbnailEntry;
        if (type.startsWith('image/')) {
          next = { kind: 'image', url: URL.createObjectURL(blob) };
        } else if (type === 'application/pdf' || filename.endsWith('.pdf')) {
          next = { kind: 'pdf', url: URL.createObjectURL(blob) };
        } else if (type.startsWith('video/')) {
          next = { kind: 'video', url: URL.createObjectURL(blob) };
        } else if (type.startsWith('audio/')) {
          next = { kind: 'audio', url: URL.createObjectURL(blob) };
        } else if (/\.excalidraw$/i.test(filename)) {
          const content = await blob.text();
          if (!active) return;
          const scene = parseExcalidrawScene(content);
          next =
            scene && scene.elements.length > 0
              ? { kind: 'excalidraw', scene }
              : {
                  kind: 'text',
                  content: compactThumbnailText(artifact.filename, content),
                };
        } else if (/\.html?$/i.test(filename) || type === 'text/html') {
          const htmlBlob =
            blob.size > 180 * 1024 ? blob.slice(0, 180 * 1024) : blob;
          const content = await htmlBlob.text();
          if (!active) return;
          next = { kind: 'html', content };
        } else {
          const textBlob = blob.slice(0, 8000);
          const content = await textBlob.text();
          if (!active) return;
          next = {
            kind: 'text',
            content: compactThumbnailText(artifact.filename, content),
          };
        }
        cache.set(cacheKey, next);
        setEntry(next);
      })
      .catch((error: unknown) => {
        if (!active) return;
        console.error(`Failed to load grid preview for ${artifact.filename}`, error);
        const next: ArtifactThumbnailEntry = { kind: 'none' };
        cache.set(cacheKey, next);
        setEntry(next);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [artifact.filename, artifact.id, cache, cacheKey, entry, visible]);

  const isMarkdown = /\.(md|markdown)$/i.test(artifact.filename);

  return (
    <div
      ref={containerRef}
      className="pointer-events-none relative h-full w-full overflow-hidden"
    >
      {!entry ? (
        <div className="h-full w-full animate-pulse bg-[var(--art-item-hover)]" />
      ) : entry.kind === 'image' && entry.url ? (
        <img
          src={entry.url}
          alt=""
          aria-hidden="true"
          className="h-full w-full object-cover"
        />
      ) : entry.kind === 'pdf' && entry.url ? (
        <iframe
          title={`Thumbnail of ${artifact.filename}`}
          src={`${entry.url}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`}
          tabIndex={-1}
          aria-hidden="true"
          className="h-full w-full border-0 bg-white"
        />
      ) : entry.kind === 'video' && entry.url ? (
        <video
          src={entry.url}
          muted
          playsInline
          preload="metadata"
          aria-hidden="true"
          className="h-full w-full object-cover"
        />
      ) : entry.kind === 'excalidraw' && entry.scene ? (
        <div
          className="flex h-full w-full items-center justify-center p-2"
          style={{
            backgroundColor:
              entry.scene.defaultTone === 'light'
                ? EXCALIDRAW_LIGHT_BG
                : EXCALIDRAW_DARK_BG,
          }}
        >
          <ExcalidrawSceneSvg
            elements={entry.scene.elements}
            viewBox={entry.scene.viewBox}
            tone={entry.scene.defaultTone}
            className="h-full w-full"
          />
        </div>
      ) : entry.kind === 'html' && entry.content ? (
        <iframe
          title={`Thumbnail of ${artifact.filename}`}
          srcDoc={entry.content}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          loading="lazy"
          tabIndex={-1}
          aria-hidden="true"
          scrolling="no"
          className="h-full w-full border-0 bg-white"
        />
      ) : entry.kind === 'text' && entry.content ? (
        <pre
          className={`m-0 h-full w-full overflow-hidden whitespace-pre-wrap break-words p-2 text-[var(--art-muted)] ${
            isMarkdown
              ? 'font-sans text-[11px] leading-[1.5]'
              : 'font-mono text-[9.5px] leading-[1.5]'
          }`}
        >
          {entry.content}
        </pre>
      ) : (
        <div className="flex h-full w-full items-center justify-center text-[10px] font-medium text-[var(--art-muted)]">
          No inline preview
        </div>
      )}
    </div>
  );
};
