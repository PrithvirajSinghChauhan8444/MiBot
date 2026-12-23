import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileAudio,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  PenTool,
} from 'lucide-react';
import type { ArtifactItem, ArtifactKind } from '../../types/memory';

interface ArtifactDirectoryTreeProps {
  artifacts: ArtifactItem[];
  selectedId: string | null;
  onSelect: (artifact: ArtifactItem) => void;
}

interface DirectoryNode {
  name: string;
  folders: Map<string, DirectoryNode>;
  files: ArtifactItem[];
}

const FILE_ICON: Record<
  ArtifactKind,
  React.ComponentType<{ className?: string }>
> = {
  diagram: PenTool,
  document: FileSpreadsheet,
  transcript: FileAudio,
  report: FileText,
};

function createDirectoryNode(name: string): DirectoryNode {
  return { name, folders: new Map(), files: [] };
}

function artifactPath(artifact: ArtifactItem): string[] {
  const source = artifact.id.includes('/') ? artifact.id : artifact.filename;
  return source.replaceAll('\\', '/').split('/').filter(Boolean);
}

function buildDirectoryTree(artifacts: ArtifactItem[]): DirectoryNode {
  const root = createDirectoryNode('artifacts');
  for (const artifact of artifacts) {
    const path = artifactPath(artifact);
    const fileName = path.pop() || artifact.filename;
    let current = root;
    for (const folderName of path) {
      if (folderName === '.' || folderName === '..') continue;
      let child = current.folders.get(folderName);
      if (!child) {
        child = createDirectoryNode(folderName);
        current.folders.set(folderName, child);
      }
      current = child;
    }
    current.files.push({ ...artifact, filename: fileName });
  }
  return root;
}

function countFiles(node: DirectoryNode): number {
  return node.files.length + [...node.folders.values()].reduce(
    (total, child) => total + countFiles(child),
    0
  );
}

const ArtifactFileRow: React.FC<{
  artifact: ArtifactItem;
  selected: boolean;
  depth: number;
  onSelect: (artifact: ArtifactItem) => void;
}> = ({ artifact, selected, depth, onSelect }) => {
  const Icon = FILE_ICON[artifact.kind];
  return (
    <button
      type="button"
      onClick={() => onSelect(artifact)}
      aria-current={selected ? 'true' : undefined}
      title={artifact.filename}
      className={`relative flex min-h-9 w-full items-center gap-2 rounded-md pr-2 text-left transition-colors before:absolute before:left-[-5px] before:top-1/2 before:w-2 before:border-t before:border-[#363636] ${
        selected
          ? 'bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)]'
          : 'text-[#C4C4C4] hover:bg-[#121212] hover:text-[#F5F5F5]'
      }`}
      style={{ paddingLeft: `${12 + depth * 18}px` }}
    >
      <Icon className="h-4 w-4 shrink-0 text-[var(--route-accent)]" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate text-[15px] font-medium">
 {artifact.filename}
      </span>
    </button>
  );
};

const DirectoryBranch: React.FC<{
  node: DirectoryNode;
  depth: number;
  selectedId: string | null;
  onSelect: (artifact: ArtifactItem) => void;
}> = ({ node, depth, selectedId, onSelect }) => {
  const [open, setOpen] = useState(true);
  const folders = [...node.folders.values()].sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  const files = [...node.files].sort((a, b) =>
    a.filename.localeCompare(b.filename)
  );

  return (
    <div>
 {depth > 0 && (
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="relative flex min-h-9 w-full items-center gap-2 rounded-md pr-2 text-left text-[#C4C4C4] transition-colors before:absolute before:left-[-5px] before:top-1/2 before:w-2 before:border-t before:border-[#363636] hover:bg-[#303030] hover:text-[#F5F5F5]"
          style={{ paddingLeft: `${8 + depth * 18}px` }}
        >
 {open ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
 {open ? (
            <FolderOpen className="h-4 w-4 shrink-0 text-[#D9B871]" aria-hidden="true" />
          ) : (
            <Folder className="h-4 w-4 shrink-0 text-[#D9B871]" aria-hidden="true" />
          )}
          <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">
 {node.name}
          </span>
          <span className="text-[13px] tabular-nums text-[#A2A2A2]">
 {countFiles(node)}
          </span>
        </button>
      )}

 {(depth === 0 || open) && (
        <div className={depth === 0 ? '' : 'ml-[17px] border-l border-[#474747] pl-1'}>
 {folders.map((folder) => (
            <DirectoryBranch
              key={folder.name}
              node={folder}
              depth={depth + 1}
              selectedId={selectedId}
              onSelect={onSelect}
            />
          ))}
 {files.map((artifact) => (
            <ArtifactFileRow
              key={artifact.id}
              artifact={artifact}
              selected={selectedId === artifact.id}
              depth={depth}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const ArtifactDirectoryTree: React.FC<ArtifactDirectoryTreeProps> = ({
  artifacts,
  selectedId,
  onSelect,
}) => {
  const root = useMemo(() => buildDirectoryTree(artifacts), [artifacts]);

  return (
    <nav aria-label="Artifact folders" className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between px-4 pb-2 pt-4">
        <div>
          <h2 className="text-xs font-semibold text-[#ECECEC]">
            Your files
          </h2>
          <p className="mt-1 text-[14px] text-[#909090]">
 {artifacts.length} items
          </p>
        </div>
        <FolderOpen className="h-4 w-4 text-[#909090]" aria-hidden="true" />
      </div>
      <div className="me2-scroll min-h-0 flex-1 overflow-y-auto p-2">
        <DirectoryBranch
          node={root}
          depth={0}
          selectedId={selectedId}
          onSelect={onSelect}
        />
      </div>
    </nav>
  );
};
