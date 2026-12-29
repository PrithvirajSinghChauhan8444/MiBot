import React, { lazy, Suspense, useEffect, useState } from 'react';
import {
  Download,
  Eye,
  LoaderCircle,
  Pencil,
  Send,
  X,
} from 'lucide-react';
import {
  downloadArtifact,
  getArtifactPreview,
  saveArtifactContent,
} from '../../api/artifacts';
import { Button } from '../../components/ui/Button';
import type { ArtifactItem } from '../../types/memory';
import {
  ARTIFACT_KIND_COLOR,
  ARTIFACT_KIND_ICON,
  artifactExtension,
  isEditableArtifact,
} from './artifactKindMeta';

const ArtifactTextPreview = lazy(() =>
  import('./ArtifactTextPreview').then((module) => ({
    default: module.ArtifactTextPreview,
  }))
);

const TEXT_PREVIEW_LIMIT_BYTES = 120 * 1024;
const TEXT_PREVIEW_MAX_LINE_CHARS = 1000;

interface ArtifactPreviewDialogProps {
  artifact: ArtifactItem;
  onClose: () => void;
  onShare: (id: string) => void;
  onAsk: (artifact: ArtifactItem) => void;
  onSaved: () => void;
}

interface PreviewState {
  content: string;
  contentType: string;
  url: string | null;
  truncated: boolean;
}

function capLongPreviewLines(content: string): {
  content: string;
  truncated: boolean;
} {
  let truncated = false;
  const lines = content.split('\n').map((line) => {
    if (line.length <= TEXT_PREVIEW_MAX_LINE_CHARS) return line;
    truncated = true;
    return `${line.slice(0, TEXT_PREVIEW_MAX_LINE_CHARS)}…`;
  });
  return { content: lines.join('\n'), truncated };
}

export const ArtifactPreviewDialog: React.FC<ArtifactPreviewDialogProps> = ({
  artifact,
  onClose,
  onShare,
  onAsk,
  onSaved,
}) => {
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [previewLoading, setPreviewLoading] = useState(true);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [editMode, setEditMode] = useState(false);
  const [editContent, setEditContent] = useState('');
  const [editLoading, setEditLoading] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const Icon = ARTIFACT_KIND_ICON[artifact.kind];
  const typeLabel = artifactExtension(artifact.filename);
  const canEdit = isEditableArtifact(artifact.filename);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    let objectUrl: string | null = null;
    setPreview(null);
    setPreviewError(null);
    setPreviewLoading(true);

    void getArtifactPreview(artifact.id, controller.signal)
      .then(({ blob, contentType }) => {
        if (!active) return;
        const type = contentType.split(';')[0].toLowerCase();
        const filename = artifact.filename.toLowerCase();
        const isHtml = /\.html?$/i.test(filename) || type === 'text/html';
        const isMarkdown =
          /\.(md|markdown)$/i.test(filename) || type === 'text/markdown';
        const isJson =
          /\.json$/i.test(filename) ||
          type === 'application/json' ||
          type.endsWith('+json');
        const isExcalidraw = /\.excalidraw$/i.test(filename);
        const isMarkupOrData = isHtml || isMarkdown || isJson || isExcalidraw;
        const isText =
          isMarkupOrData ||
          type.startsWith('text/') ||
          /json|xml|javascript|yaml|csv/.test(type);
        if (isText) {
          if (isMarkupOrData) {
            return blob.text().then((content) => {
              if (active) {
                setPreview({ content, contentType: type, url: null, truncated: false });
              }
            });
          }
          const textBlob =
            blob.size > TEXT_PREVIEW_LIMIT_BYTES
              ? blob.slice(0, TEXT_PREVIEW_LIMIT_BYTES)
              : blob;
          const truncated = blob.size > TEXT_PREVIEW_LIMIT_BYTES;
          return textBlob.text().then((content) => {
            if (!active) return;
            const capped = capLongPreviewLines(content);
            setPreview({
              content: capped.content,
              contentType: type,
              url: null,
              truncated: truncated || capped.truncated,
            });
          });
        }
        objectUrl = URL.createObjectURL(blob);
        setPreview({
          content: '',
          contentType: type,
          url: objectUrl,
          truncated: false,
        });
      })
      .catch((error: unknown) => {
        if (active) {
          setPreviewError(
            error instanceof Error ? error.message : 'Unable to preview this file'
          );
        }
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [artifact.filename, artifact.id, reloadKey]);

  useEffect(() => {
    if (!editMode) return;
    const controller = new AbortController();
    let active = true;
    setEditLoading(true);
    setEditError(null);
    void getArtifactPreview(artifact.id, controller.signal)
      .then(({ blob }) => blob.text())
      .then((content) => {
        if (active) setEditContent(content);
      })
      .catch((error: unknown) => {
        if (active) {
          setEditError(
            error instanceof Error ? error.message : 'Unable to load file for editing'
          );
        }
      })
      .finally(() => {
        if (active) setEditLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [artifact.id, editMode]);

  const handleDownload = () => {
    setDownloadError(null);
    void downloadArtifact(artifact.id, artifact.filename).catch((err) => {
      setDownloadError(
        err instanceof Error ? err.message : 'Failed to download artifact'
      );
    });
  };

  const handleSave = () => {
    if (!canEdit || editLoading || editSaving) return;
    setEditSaving(true);
    setEditError(null);
    void saveArtifactContent(artifact.id, editContent)
      .then(() => {
        setEditMode(false);
        setReloadKey((value) => value + 1);
        onSaved();
      })
      .catch((error: unknown) => {
        setEditError(
          error instanceof Error ? error.message : 'Failed to save artifact'
        );
      })
      .finally(() => setEditSaving(false));
  };

  const truncatedNotice = preview?.truncated ? (
    <p className="mb-3 rounded-xl border border-[var(--art-card-border)] bg-[var(--art-card-bg)] px-3 py-2 text-[12px] font-medium text-[var(--art-muted)]">
      Preview shortened for a faster view. Download the file to see everything.
    </p>
  ) : null;

  return (
    <div
      className="me2-animate-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-[2px] sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${artifact.filename}`}
    >
      <div
        className="me2-artifacts-dialog me2-animate-popover flex h-[min(90vh,920px)] w-full max-w-[1160px] flex-col overflow-hidden rounded-[24px]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span
              data-artifact-color={ARTIFACT_KIND_COLOR[artifact.kind]}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
            >
              <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate font-display text-[18px] font-bold tracking-[-0.03em] text-[var(--art-heading)] sm:text-[20px]">
                  {artifact.filename}
                </h2>
                <span className="inline-flex shrink-0 items-center rounded-full border border-[var(--art-card-border)] bg-[var(--art-item)] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--art-muted)]">
                  {typeLabel}
                </span>
              </div>
              <p className="mt-1 truncate text-[12px] font-medium text-[var(--art-muted)]">
                {artifact.title} <span className="px-1 opacity-60">/</span> {artifact.sizeLabel}
                <span className="px-1 opacity-60">/</span> {artifact.createdAt}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-nowrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              className="me2-artifacts-action rounded-full px-3.5"
              onClick={handleDownload}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="me2-artifacts-action rounded-full px-3.5"
              disabled={artifact.sharedToTelegram}
              onClick={() => onShare(artifact.id)}
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {artifact.sharedToTelegram ? 'Shared' : 'Share'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="me2-artifacts-primary rounded-full px-3.5"
              onClick={() => onAsk(artifact)}
            >
              Ask Me2
            </Button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              title="Close"
              className="me2-artifacts-action inline-flex h-8 w-8 items-center justify-center rounded-full border cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          {downloadError && (
            <p
              role="alert"
              className="basis-full text-[12px] font-medium text-rose-ink"
            >
              {downloadError}
            </p>
          )}
        </div>

        {(canEdit || editMode) && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-4 pb-2 sm:px-5">
            {canEdit ? (
              <div className="inline-flex items-center rounded-full border border-[var(--art-card-border)] bg-[var(--art-item)] p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditMode(false);
                    setEditError(null);
                  }}
                  className={`me2-pressable-soft inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold cursor-pointer ${
                    !editMode
                      ? 'me2-artifacts-inverse'
                      : 'text-[var(--art-muted)] hover:text-[var(--art-heading)]'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  Preview
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditError(null);
                    setEditContent('');
                    setEditLoading(true);
                    setEditMode(true);
                  }}
                  className={`me2-pressable-soft inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold cursor-pointer ${
                    editMode
                      ? 'me2-artifacts-inverse'
                      : 'text-[var(--art-muted)] hover:text-[var(--art-heading)]'
                  }`}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit
                </button>
              </div>
            ) : (
              <span />
            )}

            {editMode && (
              <div className="flex items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  className="me2-artifacts-action rounded-full px-3.5"
                  disabled={editSaving}
                  onClick={() => {
                    setEditMode(false);
                    setEditError(null);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="me2-artifacts-primary rounded-full px-3.5"
                  disabled={editSaving || editLoading}
                  onClick={handleSave}
                >
                  {editSaving ? 'Saving…' : 'Save changes'}
                </Button>
              </div>
            )}
          </div>
        )}

        {editError && (
          <p role="alert" className="shrink-0 px-5 pb-2 text-[12px] font-medium text-rose-ink">
            {editError}
          </p>
        )}

        <div className="me2-artifacts-preview me2-scroll mx-4 mb-4 min-h-0 flex-1 overflow-auto overscroll-contain rounded-2xl p-3 sm:p-4">
          {editMode ? (
            editLoading ? (
              <div className="flex h-full min-h-40 items-center justify-center gap-2 text-[12px] font-medium text-[var(--art-muted)]">
                <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                Loading file for editing…
              </div>
            ) : (
              <textarea
                value={editContent}
                onChange={(event) => setEditContent(event.target.value)}
                spellCheck={false}
                aria-label={`Edit ${artifact.filename}`}
                className="me2-artifacts-editor me2-scroll h-full min-h-[320px] w-full resize-none rounded-xl border border-[var(--art-card-border)] bg-[var(--art-card-bg)] p-3 font-mono text-xs leading-relaxed text-[var(--art-heading)] outline-none"
              />
            )
          ) : previewLoading ? (
            <div className="flex h-full min-h-40 items-center justify-center gap-2 text-[12px] font-medium text-[var(--art-muted)]">
              <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
              Loading file…
            </div>
          ) : previewError ? (
            <p role="alert" className="p-4 text-sm text-rose-ink">
              {previewError}
            </p>
          ) : preview?.contentType.startsWith('image/') && preview.url ? (
            <div className="me2-artifacts-preview-surface flex min-h-full items-center justify-center rounded-xl border p-3">
              <img
                src={preview.url}
                alt={artifact.filename}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          ) : preview?.contentType === 'application/pdf' && preview.url ? (
            <iframe
              title={`Preview of ${artifact.filename}`}
              src={preview.url}
              className="me2-artifacts-preview-surface h-full min-h-[420px] w-full rounded-xl border"
            />
          ) : preview?.contentType.startsWith('audio/') && preview.url ? (
            <div className="flex min-h-40 items-center justify-center">
              <audio controls src={preview.url} className="w-full max-w-xl" />
            </div>
          ) : preview?.contentType.startsWith('video/') && preview.url ? (
            <div className="flex min-h-full items-center justify-center">
              <video controls src={preview.url} className="max-h-full max-w-full" />
            </div>
          ) : preview && !preview.url && /\.html?$/i.test(artifact.filename) ? (
            <>
              {truncatedNotice}
              <iframe
                title={`Preview of ${artifact.filename}`}
                srcDoc={preview.content}
                sandbox="allow-scripts"
                referrerPolicy="no-referrer"
                className="me2-artifacts-preview-surface h-full min-h-[480px] w-full rounded-xl border"
              />
            </>
          ) : preview && !preview.url ? (
            <>
              {truncatedNotice}
              <Suspense
                fallback={
                  <div className="flex min-h-40 items-center justify-center text-[12px] font-medium text-[var(--art-muted)]">
                    Preparing preview…
                  </div>
                }
              >
                <ArtifactTextPreview
                  filename={artifact.filename}
                  content={preview.content}
                  contentType={preview.contentType}
                />
              </Suspense>
            </>
          ) : (
            <div className="flex h-full min-h-40 flex-col items-center justify-center text-center">
              <p className="text-sm font-medium text-[var(--art-heading)]">
                Preview isn’t available for this file type.
              </p>
              <p className="mt-1 text-[12px] text-[var(--art-muted)]">
                Download the file to open it with a compatible app.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
