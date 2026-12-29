import type { ArtifactItem } from '../../types/memory';
import { artifactFolderPath } from './artifactKindMeta';

export interface ArtifactFolderEntry {
  path: string;
  name: string;
  depth: number;
  count: number;
}

export function buildArtifactFolders(
  artifacts: ArtifactItem[]
): ArtifactFolderEntry[] {
  const counts = new Map<string, number>();
  for (const artifact of artifacts) {
    const folder = artifactFolderPath(artifact);
    if (folder === 'artifacts') continue;
    const parts = folder.split('/').filter(Boolean);
    for (let depth = 1; depth <= parts.length; depth += 1) {
      const path = parts.slice(0, depth).join('/');
      counts.set(path, (counts.get(path) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([path, count]) => ({
      path,
      name: path.split('/').pop() ?? path,
      depth: path.split('/').length - 1,
      count,
    }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

export function isArtifactInFolder(
  artifactFolder: string,
  selectedFolder: string
): boolean {
  return (
    artifactFolder === selectedFolder ||
    artifactFolder.startsWith(`${selectedFolder}/`)
  );
}
