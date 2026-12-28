import React, { lazy, Suspense, useEffect, useState } from 'react';
import {
  Download,
  FileAudio,
  FileSpreadsheet,
  FileText,
  FolderTree,
  LoaderCircle,
  PenTool,
  Send,
} from 'lucide-react';
import { downloadArtifact, getArtifactPreview } from '../../api/artifacts';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { SearchInput } from '../../components/ui/SearchInput';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { ArtifactKind } from '../../types/memory';
import { ArtifactDirectoryTree } from './ArtifactDirectoryTree';

const ArtifactTextPreview = lazy(() =>
  import('./ArtifactTextPreview').then((module) => ({
    default: module.ArtifactTextPreview,
  }))
);

const KIND_ICON: Record<
  ArtifactKind,
  React.ComponentType<{ className?: string }>
> = {
  diagram: PenTool,
  document: FileSpreadsheet,
  transcript: FileAudio,
  report: FileText,
};

export const ArtifactsView: React.FC = () => {
  const { artifacts, shareArtifactToTelegram, submitPrompt } = useWorkspace();
  const [search, setSearch] = useState('');
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    content: string;
    contentType: string;
    url: string | null;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const visible = artifacts.filter((item) => {
    const matchesSearch =
      !search.trim() ||
      item.title.toLowerCase().includes(search.toLowerCase()) ||
      item.filename.toLowerCase().includes(search.toLowerCase()) ||
      item.summary.toLowerCase().includes(search.toLowerCase());
    return matchesSearch;
  });
  const selected =
    visible.find((item) => item.id === selectedId) ?? visible[0] ?? null;
  const SelectedIcon = selected ? KIND_ICON[selected.kind] : FolderTree;
  const selectedTypeLabel = selected?.filename.split('.').pop()?.toUpperCase() ?? '';

  const handleDownload = (id: string, filename: string) => {
    setDownloadError(null);
    void downloadArtifact(id, filename).catch((err) => {
      setDownloadError(
        err instanceof Error ? err.message : 'Failed to download artifact'
      );
    });
  };

  useEffect(() => {
    if (!selected) {
      setPreview(null);
      return;
    }
    let active = true;
    let objectUrl: string | null = null;
    setPreview(null);
    setPreviewError(null);
    setPreviewLoading(true);

    void getArtifactPreview(selected.id)
      .then(({ blob, contentType }) => {
        if (!active) return;
        const type = contentType.split(';')[0].toLowerCase();
        const filename = selected.filename.toLowerCase();
        const isMarkupOrData =
          /\.(md|markdown|html?|json|excalidraw)$/.test(filename);
        const isText =
          isMarkupOrData ||
          type.startsWith('text/') ||
          /json|xml|javascript|yaml|csv/.test(type);
        if (isText) {
          return blob.text().then((content) => {
            if (active) setPreview({ content, contentType: type, url: null });
          });
        }
        objectUrl = URL.createObjectURL(blob);
        setPreview({ content: '', contentType: type, url: objectUrl });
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
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selected?.id]);

  return (
    <section className="flex h-full min-h-0 flex-1 flex-col overflow-hidden px-3 py-3 sm:px-4 lg:px-4 lg:py-4">
      <div className="flex h-full min-h-0 w-full flex-col gap-5">
        <header className="flex shrink-0 flex-wrap items-end justify-between gap-4">
          <div className="flex items-end gap-3">
            <div>
              <p className="mb-1 text-[13px] font-semibold uppercase tracking-[0.16em] text-ink-secondary">
                Workspace
              </p>
              <h1 className="text-2xl font-semibold tracking-[-0.04em] text-ink sm:text-[30px]">
                Artifacts
              </h1>
            </div>
            <span className="mb-1 rounded-full bg-surface px-2.5 py-1 text-[14px] font-medium tabular-nums text-ink-muted shadow-sm">
 {artifacts.length} files
            </span>
          </div>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search your files"
            ariaLabel="Search saved artifacts"
            className="w-full sm:w-[280px]"
          />
        </header>

 {/* Directory tree and selected-file details */}
        <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(180px,30%)_minmax(0,1fr)] gap-3 overflow-hidden lg:grid-cols-[250px_minmax(0,1fr)] lg:grid-rows-1">
 {visible.length === 0 ? (
            <div className="col-span-full flex min-h-[220px] flex-col items-center justify-center rounded-2xl bg-surface px-6 text-center">
              <FolderTree className="h-8 w-8 text-amber-ink" aria-hidden="true" />
              <h2 className="mt-3 text-sm font-semibold text-ink">
                No files match this view
              </h2>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-secondary">
                Try another search, or add files to your artifacts folder.
              </p>
            </div>
          ) : (
            <>
              <aside className="min-h-0 overflow-hidden rounded-2xl bg-surface">
                <ArtifactDirectoryTree
                  artifacts={visible}
                  selectedId={selected?.id ?? null}
                  onSelect={(artifact) => setSelectedId(artifact.id)}
                />
              </aside>
 {selected && (
                <article
                  aria-label={`Details for ${selected.filename}`}
                  className="flex min-h-0 flex-col overflow-hidden rounded-2xl bg-surface shadow-[0_8px_28px_rgba(24,28,38,0.045)]"
                >
                  <div className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-soft text-violet-ink">
                        <SelectedIcon className="h-[18px] w-[18px]" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate text-[18px] font-semibold tracking-[-0.02em] text-ink">
 {selected.filename}
                          </h2>
                          <Badge tone="iris">{selectedTypeLabel}</Badge>
                        </div>
                        <p className="mt-1 truncate text-[14px] text-ink-muted">
 {selected.title} <span className="px-1 text-ink-faint">/</span> {selected.sizeLabel}
                          <span className="px-1 text-ink-faint">/</span> {selected.createdAt}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleDownload(selected.id, selected.filename)}
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        Download
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={selected.sharedToTelegram}
                        onClick={() => shareArtifactToTelegram(selected.id)}
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
 {selected.sharedToTelegram ? 'Shared' : 'Share'}
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() =>
                          submitPrompt(
 `Open and summarize "${selected.filename}" with next action items.`,
                            selected.sourceHelper
                          )
                        }
                      >
                        Ask Me2
                      </Button>
                    </div>
 {downloadError && (
                      <p role="alert" className="basis-full pl-[52px] text-xs text-rose-ink">
 {downloadError}
                      </p>
                    )}
                  </div>

                  <div className="me2-scroll min-h-0 flex-1 overflow-auto rounded-b-2xl bg-surface-hover p-3 sm:p-4">
 {previewLoading ? (
                      <div className="flex h-full min-h-40 items-center justify-center gap-2 text-xs text-ink-muted">
                        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                        Loading file…
                      </div>
                    ) : previewError ? (
                      <p role="alert" className="p-4 text-sm text-rose-ink">{previewError}</p>
                    ) : preview?.contentType.startsWith('image/') && preview.url ? (
                      <div className="flex min-h-full items-center justify-center rounded-xl bg-surface">
                        <img src={preview.url} alt={selected.filename} className="max-h-full max-w-full object-contain" />
                      </div>
                    ) : preview?.contentType === 'application/pdf' && preview.url ? (
                      <iframe title={`Preview of ${selected.filename}`} src={preview.url} className="h-full min-h-[420px] w-full rounded-xl bg-surface" />
                    ) : preview?.contentType.startsWith('audio/') && preview.url ? (
                      <div className="flex min-h-40 items-center justify-center">
                        <audio controls src={preview.url} className="w-full max-w-xl" />
                      </div>
                    ) : preview?.contentType.startsWith('video/') && preview.url ? (
                      <div className="flex min-h-full items-center justify-center">
                        <video controls src={preview.url} className="max-h-full max-w-full" />
                      </div>
                    ) : preview && !preview.url && /\.html?$/i.test(selected.filename) ? (
                      <iframe
                        title={`Preview of ${selected.filename}`}
                        srcDoc={preview.content}
                        sandbox=""
                        className="h-full min-h-[480px] w-full rounded-xl bg-surface shadow-sm"
                      />
                    ) : preview && !preview.url ? (
                      <Suspense
                        fallback={
                          <div className="flex min-h-40 items-center justify-center text-xs text-ink-muted">
                            Preparing preview…
                          </div>
                        }
                      >
                        <ArtifactTextPreview
                          filename={selected.filename}
                          content={preview.content}
                          contentType={preview.contentType}
                        />
                      </Suspense>
                    ) : (
                      <div className="flex h-full min-h-40 flex-col items-center justify-center text-center">
                        <p className="text-sm font-medium text-ink">Preview isn’t available for this file type.</p>
                        <p className="mt-1 text-xs text-ink-muted">Download the file to open it with a compatible app.</p>
                      </div>
                    )}
                  </div>

                </article>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
};
