import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, FolderTree, LayoutGrid, List } from 'lucide-react';
import { SearchInput } from '../../components/ui/SearchInput';
import type { ArtifactItem } from '../../types/memory';
import {
  ARTIFACT_KIND_LABEL,
  ARTIFACT_KIND_PLURAL,
  artifactFolderPath,
  type ArtifactKindFilter,
} from './artifactKindMeta';
import {
  buildArtifactFolders,
  isArtifactInFolder,
} from './artifactFolders';
import type { ArtifactThumbnailEntry } from './ArtifactGridPreview';
import { ArtifactFileViews } from './ArtifactFileViews';
import { ArtifactManagerSidebar } from './ArtifactManagerSidebar';

type ArtifactSort = 'recent' | 'name-asc' | 'name-desc' | 'size-desc' | 'kind';
type ArtifactViewMode = 'grid' | 'list';

interface ArtifactFileManagerProps {
  artifacts: ArtifactItem[];
  previewingId: string | null;
  onPreview: (artifact: ArtifactItem) => void;
}

const KIND_OPTIONS: ArtifactKindFilter[] = [
  'all',
  'report',
  'document',
  'diagram',
  'transcript',
];

function parseSizeLabel(label: string): number {
  const match = label.trim().match(/^([\d.]+)\s*(B|KB|MB|GB)$/i);
  if (!match) return 0;
  const value = Number.parseFloat(match[1]);
  if (!Number.isFinite(value)) return 0;
  const unit = match[2].toUpperCase();
  if (unit === 'GB') return value * 1024 * 1024 * 1024;
  if (unit === 'MB') return value * 1024 * 1024;
  if (unit === 'KB') return value * 1024;
  return value;
}

export const ArtifactFileManager: React.FC<ArtifactFileManagerProps> = ({
  artifacts,
  previewingId,
  onPreview,
}) => {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<ArtifactSort>('recent');
  const [filterKind, setFilterKind] = useState<ArtifactKindFilter>('all');
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ArtifactViewMode>('grid');
  const thumbnailCacheRef = useRef(new Map<string, ArtifactThumbnailEntry>());

  useEffect(
    () => () => {
      for (const entry of thumbnailCacheRef.current.values()) {
        if (entry.url) URL.revokeObjectURL(entry.url);
      }
      thumbnailCacheRef.current.clear();
    },
    []
  );

  const folders = useMemo(() => buildArtifactFolders(artifacts), [artifacts]);
  const visibleFolders = useMemo(() => {
    if (search.trim() || filterKind !== 'all') return [];
    if (!selectedFolder) {
      return folders.filter((folder) => folder.depth === 0);
    }
    const selectedDepth = selectedFolder.split('/').length - 1;
    const prefix = `${selectedFolder}/`;
    return folders.filter(
      (folder) => folder.depth === selectedDepth + 1 && folder.path.startsWith(prefix)
    );
  }, [filterKind, folders, search, selectedFolder]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    const browsingDefault = !query && filterKind === 'all';
    const indexed = artifacts
      .map((artifact, index) => ({ artifact, index }))
      .filter(({ artifact }) => {
        const artifactFolder = artifactFolderPath(artifact);
        if (browsingDefault) {
          const expectedFolder = selectedFolder ?? 'artifacts';
          return artifactFolder === expectedFolder;
        }
        if (
          selectedFolder &&
          !isArtifactInFolder(artifactFolder, selectedFolder)
        ) {
          return false;
        }
        if (filterKind !== 'all' && artifact.kind !== filterKind) return false;
        if (!query) return true;
        return (
          artifact.title.toLowerCase().includes(query) ||
          artifact.filename.toLowerCase().includes(query) ||
          artifact.summary.toLowerCase().includes(query) ||
          artifactFolder.toLowerCase().includes(query)
        );
      });

    indexed.sort((a, b) => {
      if (sort === 'recent') return a.index - b.index;
      if (sort === 'name-asc') {
        return a.artifact.filename.localeCompare(b.artifact.filename);
      }
      if (sort === 'name-desc') {
        return b.artifact.filename.localeCompare(a.artifact.filename);
      }
      if (sort === 'size-desc') {
        return parseSizeLabel(b.artifact.sizeLabel) - parseSizeLabel(a.artifact.sizeLabel);
      }
      const kindDiff = ARTIFACT_KIND_LABEL[a.artifact.kind].localeCompare(
        ARTIFACT_KIND_LABEL[b.artifact.kind]
      );
      return kindDiff !== 0
        ? kindDiff
        : a.artifact.filename.localeCompare(b.artifact.filename);
    });

    return indexed.map(({ artifact }) => artifact);
  }, [artifacts, filterKind, search, selectedFolder, sort]);

  const hasActiveFilters =
    Boolean(search.trim()) || filterKind !== 'all' || selectedFolder !== null;
  const showFolders = visibleFolders.length > 0;
  const viewTitle = search.trim()
    ? 'Search results'
    : selectedFolder ??
      (filterKind === 'all' ? 'All files' : ARTIFACT_KIND_PLURAL[filterKind]);
  const headerCount =
    showFolders
      ? `${visible.length} ${visible.length === 1 ? 'file' : 'files'} · ${visibleFolders.length} ${visibleFolders.length === 1 ? 'folder' : 'folders'}`
      : `${visible.length} ${visible.length === 1 ? 'item' : 'items'}`;

  const resetFilters = () => {
    setSearch('');
    setFilterKind('all');
    setSelectedFolder(null);
  };

  return (
    <section
      aria-label="Artifact files"
      className="me2-artifacts-card flex min-h-0 flex-1 overflow-hidden"
    >
      <ArtifactManagerSidebar
        artifacts={artifacts}
        folders={folders}
        filterKind={filterKind}
        selectedFolder={selectedFolder}
        onFilterKindChange={setFilterKind}
        onSelectFolder={setSelectedFolder}
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-4 pt-4 pb-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate font-display text-[20px] font-bold tracking-[-0.03em] text-[var(--art-heading)]">
              {viewTitle}
            </h2>
            <span className="shrink-0 text-[12px] font-medium tabular-nums text-[var(--art-muted)]">
              {headerCount}
            </span>
          </div>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search..."
            ariaLabel="Search saved artifacts"
            className="me2-artifacts-search w-full sm:w-[240px]"
          />
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 px-4 pb-3 sm:px-5">
          <div className="relative shrink-0">
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as ArtifactSort)}
              aria-label="Sort artifacts"
              className="me2-artifacts-select h-8 rounded-full pr-7 pl-3 text-[12px] font-semibold cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)]"
            >
              <option value="recent">Newest</option>
              <option value="name-asc">Name A–Z</option>
              <option value="name-desc">Name Z–A</option>
              <option value="size-desc">Largest first</option>
              <option value="kind">Type</option>
            </select>
            <ChevronDown
              className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--art-muted)]"
              aria-hidden="true"
            />
          </div>

          <div className="relative shrink-0 md:hidden">
            <select
              value={selectedFolder ?? ''}
              onChange={(event) => setSelectedFolder(event.target.value || null)}
              aria-label="Filter artifacts by folder"
              className="me2-artifacts-select h-8 max-w-[170px] rounded-full pr-7 pl-3 text-[12px] font-semibold cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)]"
            >
              <option value="">All folders</option>
              {folders.map((folder) => (
                <option key={folder.path} value={folder.path}>
                  {folder.path}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--art-muted)]"
              aria-hidden="true"
            />
          </div>

          <div className="relative shrink-0 md:hidden">
            <select
              value={filterKind}
              onChange={(event) =>
                setFilterKind(event.target.value as ArtifactKindFilter)
              }
              aria-label="Filter artifacts by type"
              className="me2-artifacts-select h-8 rounded-full pr-7 pl-3 text-[12px] font-semibold cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)]"
            >
              {KIND_OPTIONS.map((kind) => (
                <option key={kind} value={kind}>
                  {kind === 'all' ? 'All types' : ARTIFACT_KIND_PLURAL[kind]}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--art-muted)]"
              aria-hidden="true"
            />
          </div>

          <div className="ml-auto inline-flex shrink-0 items-center rounded-full bg-[var(--art-item)] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              title="Grid view"
              aria-pressed={viewMode === 'grid'}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'me2-artifacts-inverse'
                  : 'text-[var(--art-muted)] hover:text-[var(--art-heading)]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              title="List view"
              aria-pressed={viewMode === 'list'}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors cursor-pointer ${
                viewMode === 'list'
                  ? 'me2-artifacts-inverse'
                  : 'text-[var(--art-muted)] hover:text-[var(--art-heading)]'
              }`}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {visible.length === 0 && visibleFolders.length === 0 ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 pb-8 text-center">
            <span className="me2-artifacts-item flex h-11 w-11 items-center justify-center rounded-xl text-[var(--art-muted)]">
              <FolderTree className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="mt-3 font-display text-[18px] font-bold tracking-[-0.03em] text-[var(--art-heading)]">
              No files match this view
            </h3>
            <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-[var(--art-muted)]">
              Try another search or filter, or add files to your artifacts folder.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="me2-artifacts-action mt-4 inline-flex h-8 items-center rounded-full px-3.5 text-[12px] font-semibold cursor-pointer"
              >
                Clear search &amp; filters
              </button>
            )}
          </div>
        ) : (
          <div className="me2-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 sm:px-4">
            <ArtifactFileViews
              artifacts={visible}
              topFolders={visibleFolders}
              showFolders={showFolders}
              viewMode={viewMode}
              previewingId={previewingId}
              onPreview={onPreview}
              onOpenFolder={setSelectedFolder}
              thumbnailCache={thumbnailCacheRef.current}
            />
          </div>
        )}
      </div>
    </section>
  );
};
