import { apiRequest, buildApiUrl } from './client';
import { formatRelativeTimeLabel, mapHelperId } from './mappers';
import type { ArtifactItem, ArtifactKind } from '../types/memory';

interface BackendArtifact {
  id: string;
  title: string;
  filename: string;
  kind: ArtifactKind;
  size_bytes: number;
  size_label: string;
  created_at: string;
  summary: string;
  source_helper: string;
  shared_to_telegram: boolean;
}

export async function listArtifacts(): Promise<ArtifactItem[]> {
  const res = await apiRequest<{ artifacts: BackendArtifact[] }>(
    '/api/artifacts'
  );
  return (res.artifacts ?? []).map(mapArtifact);
}

export async function getArtifactContent(id: string): Promise<{
  artifact: ArtifactItem;
  content: string;
  contentType: string;
}> {
  const res = await apiRequest<{
    artifact: BackendArtifact;
    content: string;
    content_type: string;
  }>(`/api/artifacts/${encodeURIComponent(id)}`);
  return {
    artifact: mapArtifact(res.artifact),
    content: res.content,
    contentType: res.content_type,
  };
}

export async function shareArtifactToTelegram(id: string): Promise<ArtifactItem> {
  const updated = await apiRequest<BackendArtifact>(
    `/api/artifacts/${encodeURIComponent(id)}/share-telegram`,
    { method: 'POST' }
  );
  return mapArtifact(updated);
}

export function getArtifactDownloadUrl(id: string): string {
  return buildApiUrl(`/api/artifacts/${encodeURIComponent(id)}?download=1`);
}

function mapArtifact(a: BackendArtifact): ArtifactItem {
  return {
    id: a.id,
    title: a.title,
    filename: a.filename,
    kind: a.kind,
    sizeLabel: a.size_label,
    createdAt: formatRelativeTimeLabel(a.created_at),
    summary: a.summary,
    sourceHelper: mapHelperId(a.source_helper),
    sharedToTelegram: a.shared_to_telegram,
  };
}
