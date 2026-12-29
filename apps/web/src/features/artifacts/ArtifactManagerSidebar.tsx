import React, { useMemo } from 'react';
import { Folder, FolderOpen, FolderTree } from 'lucide-react';
import type { ArtifactItem, ArtifactKind } from '../../types/memory';
import {
  ARTIFACT_KIND_ICON,
  ARTIFACT_KIND_LABEL,
  type ArtifactKindFilter,
} from './artifactKindMeta';
import type { ArtifactFolderEntry } from './artifactFolders';

interface ArtifactManagerSidebarProps {
  artifacts: ArtifactItem[];
  folders: ArtifactFolderEntry[];
  filterKind: ArtifactKindFilter;
  selectedFolder: string | null;
  onFilterKindChange: (kind: ArtifactKindFilter) => void;
  onSelectFolder: (folder: string | null) => void;
}

const KIND_ORDER: ArtifactKind[] = [
  'report',
  'document',
  'diagram',
  'transcript',
];

const ITEM_BASE =
  'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)]';

export const ArtifactManagerSidebar: React.FC<ArtifactManagerSidebarProps> = ({
  artifacts,
  folders,
  filterKind,
  selectedFolder,
  onFilterKindChange,
  onSelectFolder,
}) => {
  const kindCounts = useMemo(() => {
    const counts: Record<ArtifactKindFilter, number> = {
      all: artifacts.length,
      report: 0,
      document: 0,
      diagram: 0,
      transcript: 0,
    };
    for (const artifact of artifacts) counts[artifact.kind] += 1;
    return counts;
  }, [artifacts]);

  const itemClass = (active: boolean) =>
    `${ITEM_BASE} ${
      active
        ? 'me2-artifacts-nav-active'
        : 'text-[var(--art-muted)] hover:bg-[var(--art-item-hover)] hover:text-[var(--art-heading)]'
    }`;

  return (
    <aside
      aria-label="File manager navigation"
      className="hidden w-[236px] shrink-0 flex-col overflow-hidden bg-[var(--art-item)] md:flex"
    >
      <div className="me2-scroll flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-3">
        <section aria-label="File types">
          <h3 className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--art-muted)]">
            File types
          </h3>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => onFilterKindChange('all')}
              aria-pressed={filterKind === 'all'}
              className={itemClass(filterKind === 'all')}
            >
              <FolderTree className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">All files</span>
              <span className="text-[11px] tabular-nums text-[var(--art-muted)]">
                {kindCounts.all}
              </span>
            </button>
            {KIND_ORDER.map((kind) => {
              const Icon = ARTIFACT_KIND_ICON[kind];
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => onFilterKindChange(kind)}
                  aria-pressed={filterKind === kind}
                  className={itemClass(filterKind === kind)}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">
                    {ARTIFACT_KIND_LABEL[kind]}s
                  </span>
                  <span className="text-[11px] tabular-nums text-[var(--art-muted)]">
                    {kindCounts[kind]}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section aria-label="Folders">
          <h3 className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--art-muted)]">
            Folders
          </h3>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => onSelectFolder(null)}
              aria-pressed={selectedFolder === null}
              className={itemClass(selectedFolder === null)}
            >
              <FolderOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">All folders</span>
              <span className="text-[11px] tabular-nums text-[var(--art-muted)]">
                {artifacts.length}
              </span>
            </button>
            {folders.map((folder) => {
              const active = selectedFolder === folder.path;
              return (
                <button
                  key={folder.path}
                  type="button"
                  onClick={() => onSelectFolder(active ? null : folder.path)}
                  aria-pressed={active}
                  title={folder.path}
                  className={itemClass(active)}
                  style={{ paddingLeft: `${10 + folder.depth * 14}px` }}
                >
                  <Folder className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                  <span className="text-[11px] tabular-nums text-[var(--art-muted)]">
                    {folder.count}
                  </span>
                </button>
              );
            })}
            {folders.length === 0 && (
              <p className="px-2 py-1.5 text-[11.5px] leading-relaxed text-[var(--art-muted)]">
                No folders yet
              </p>
            )}
          </div>
        </section>
      </div>
    </aside>
  );
};
