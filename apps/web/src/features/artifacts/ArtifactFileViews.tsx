import React from 'react';
import { Eye, Folder } from 'lucide-react';
import type { ArtifactItem } from '../../types/memory';
import {
  ARTIFACT_KIND_COLOR,
  ARTIFACT_KIND_ICON,
  ARTIFACT_KIND_LABEL,
  artifactFolderPath,
} from './artifactKindMeta';
import type { ArtifactFolderEntry } from './artifactFolders';
import {
  ArtifactGridPreview,
  type ArtifactThumbnailEntry,
} from './ArtifactGridPreview';

interface ArtifactFileViewsProps {
  artifacts: ArtifactItem[];
  topFolders: ArtifactFolderEntry[];
  showFolders: boolean;
  viewMode: 'grid' | 'list';
  previewingId: string | null;
  onPreview: (artifact: ArtifactItem) => void;
  onOpenFolder: (folder: string) => void;
  thumbnailCache: Map<string, ArtifactThumbnailEntry>;
}

export const ArtifactFileViews: React.FC<ArtifactFileViewsProps> = ({
  artifacts,
  topFolders,
  showFolders,
  viewMode,
  previewingId,
  onPreview,
  onOpenFolder,
  thumbnailCache,
}) => {
  return (
    <>
      {showFolders && (
        <section aria-label="Folders" className="mb-5">
          <h3 className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--art-muted)]">
            Folders
          </h3>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-2.5">
            {topFolders.map((folder) => (
              <button
                key={folder.path}
                type="button"
                onClick={() => onOpenFolder(folder.path)}
                title={folder.path}
                className="group flex flex-col rounded-2xl bg-[var(--art-item)] p-2.5 text-left transition-colors hover:bg-[var(--art-item-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)]"
              >
                <span className="flex h-[88px] w-full items-center justify-center rounded-xl bg-[var(--art-card-bg)] text-[var(--art-muted)]">
                  <Folder className="h-9 w-9" strokeWidth={1.5} aria-hidden="true" />
                </span>
                <span className="mt-2.5 block w-full truncate text-[13px] font-semibold text-[var(--art-heading)]">
                  {folder.name}
                </span>
                <span className="text-[11px] tabular-nums text-[var(--art-muted)]">
                  {folder.count} {folder.count === 1 ? 'file' : 'files'}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {showFolders && artifacts.length > 0 && (
        <h3 className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--art-muted)]">
          Files
        </h3>
      )}

      {artifacts.length === 0 ? null : viewMode === 'grid' ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2.5">
          {artifacts.map((artifact) => {
            const active = previewingId === artifact.id;
            const cacheKey = `${artifact.id}|${artifact.sizeLabel}|${artifact.createdAt}`;
            return (
              <div
                key={artifact.id}
                className={`group relative flex flex-col rounded-2xl p-2 transition-colors ${
                  active
                    ? 'bg-[var(--art-item-hover)] ring-1 ring-[var(--route-accent)]'
                    : 'bg-[var(--art-item)] hover:bg-[var(--art-item-hover)]'
                }`}
              >
                <div className="h-[150px] w-full overflow-hidden rounded-xl bg-[var(--art-card-bg)]">
                  <ArtifactGridPreview
                    artifact={artifact}
                    cache={thumbnailCache}
                    cacheKey={cacheKey}
                  />
                </div>
                <span
                  className="mt-2 block truncate px-1 text-[12.5px] font-medium text-[var(--art-heading)]"
                  title={artifact.filename}
                >
                  {artifact.filename}
                </span>
                <button
                  type="button"
                  onClick={() => onPreview(artifact)}
                  aria-label={`Preview ${artifact.filename}`}
                  title={`Preview ${artifact.filename}`}
                  className="absolute inset-0 z-10 cursor-pointer rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)]"
                />
              </div>
            );
          })}
        </div>
      ) : (
        <>
          <div className="mb-1.5 hidden grid-cols-[minmax(0,1fr)_82px_70px_86px_96px] items-center gap-3 px-3 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--art-muted)] lg:grid">
            <span>File</span>
            <span>Type</span>
            <span className="text-right">Size</span>
            <span className="text-right">Modified</span>
            <span className="text-right">Action</span>
          </div>
          <div className="space-y-1.5">
            {artifacts.map((artifact) => {
              const Icon = ARTIFACT_KIND_ICON[artifact.kind];
              const folder = artifactFolderPath(artifact);
              const active = previewingId === artifact.id;
              return (
                <div
                  key={artifact.id}
                  className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-2.5 py-2 transition-colors sm:px-3 lg:grid-cols-[minmax(0,1fr)_82px_70px_86px_96px] ${
                    active
                      ? 'bg-[var(--art-item-hover)]'
                      : 'bg-[var(--art-item)] hover:bg-[var(--art-item-hover)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onPreview(artifact)}
                    className="flex min-w-0 items-center gap-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)]"
                  >
                    <span
                      data-artifact-color={ARTIFACT_KIND_COLOR[artifact.kind]}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-[var(--art-heading)]">
                        {artifact.filename}
                      </span>
                      <span className="mt-0.5 flex min-w-0 items-center gap-1.5 truncate text-[11.5px] text-[var(--art-muted)]">
                        <Folder className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{folder}</span>
                        <span className="opacity-60">·</span>
                        <span className="truncate">{artifact.title}</span>
                      </span>
                    </span>
                  </button>

                  <span className="hidden text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--art-muted)] lg:block">
                    {ARTIFACT_KIND_LABEL[artifact.kind]}
                  </span>
                  <span className="hidden text-right text-[12px] tabular-nums text-[var(--art-muted)] lg:block">
                    {artifact.sizeLabel}
                  </span>
                  <span className="hidden text-right text-[12px] text-[var(--art-muted)] lg:block">
                    {artifact.createdAt}
                  </span>

                  <button
                    type="button"
                    onClick={() => onPreview(artifact)}
                    aria-label={`Preview ${artifact.filename}`}
                    title={`Preview ${artifact.filename}`}
                    className="inline-flex h-8 shrink-0 items-center justify-self-end rounded-full bg-[var(--art-card-bg)] px-2.5 text-[12px] font-semibold text-[var(--art-heading)] transition-opacity hover:opacity-80 cursor-pointer lg:w-[86px] lg:justify-center lg:px-0"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="ml-1.5 hidden sm:inline">Preview</span>
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
};
