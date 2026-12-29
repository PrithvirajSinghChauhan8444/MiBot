import React from 'react';
import {
  FileAudio,
  FileSpreadsheet,
  FileText,
  PenTool,
} from 'lucide-react';
import type { ArtifactKind } from '../../types/memory';

export const ARTIFACT_KIND_ICON: Record<
  ArtifactKind,
  React.ComponentType<{ className?: string }>
> = {
  diagram: PenTool,
  document: FileSpreadsheet,
  transcript: FileAudio,
  report: FileText,
};

export const ARTIFACT_KIND_COLOR: Record<
  ArtifactKind,
  'blue' | 'purple' | 'teal' | 'pink'
> = {
  report: 'blue',
  diagram: 'purple',
  document: 'teal',
  transcript: 'pink',
};

export const ARTIFACT_KIND_LABEL: Record<ArtifactKind, string> = {
  report: 'Report',
  document: 'Document',
  diagram: 'Diagram',
  transcript: 'Transcript',
};

export const ARTIFACT_KIND_PLURAL: Record<ArtifactKind, string> = {
  report: 'Reports',
  document: 'Documents',
  diagram: 'Diagrams',
  transcript: 'Transcripts',
};

export type ArtifactKindFilter = 'all' | ArtifactKind;

export function artifactFolderPath(artifact: {
  id: string;
  filename: string;
}): string {
  const source = artifact.id.includes('/') ? artifact.id : artifact.filename;
  const parts = source.replaceAll('\\', '/').split('/').filter(Boolean);
  parts.pop();
  return parts.length > 0 ? parts.join('/') : 'artifacts';
}

export function artifactExtension(filename: string): string {
  const parts = filename.split('.');
  return parts.length > 1 ? parts.pop()!.toUpperCase() : 'FILE';
}

export function isEditableArtifact(filename: string): boolean {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  return [
    'txt',
    'md',
    'markdown',
    'json',
    'html',
    'htm',
    'css',
    'js',
    'jsx',
    'ts',
    'tsx',
    'py',
    'go',
    'rs',
    'java',
    'c',
    'h',
    'cpp',
    'hpp',
    'cs',
    'sh',
    'bash',
    'zsh',
    'yml',
    'yaml',
    'toml',
    'ini',
    'xml',
    'svg',
    'csv',
    'sql',
    'excalidraw',
    'mermaid',
    'log',
  ].includes(ext);
}
