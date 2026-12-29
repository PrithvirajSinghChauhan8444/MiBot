import { apiRequest, buildApiUrl, getAuthToken } from './client';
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

export async function getArtifactPreview(
  id: string,
  signal?: AbortSignal
): Promise<{
  blob: Blob;
  contentType: string;
}> {
  const headers = new Headers();
  const token = getAuthToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(
    buildApiUrl(`/api/artifacts/${encodeURIComponent(id)}?download=1`),
    { headers, credentials: 'include', signal }
  );
  if (!response.ok) {
    const message = (await response.text().catch(() => '')).trim();
    throw new Error(message || `Unable to open file (${response.status})`);
  }
  return {
    blob: await response.blob(),
    contentType: response.headers.get('Content-Type') ?? 'application/octet-stream',
  };
}

export async function saveArtifactContent(
  id: string,
  content: string
): Promise<ArtifactItem> {
  const res = await apiRequest<BackendArtifact>(
    `/api/artifacts/${encodeURIComponent(id)}/content`,
    {
      method: 'PUT',
      body: { content },
    }
  );
  return mapArtifact(res);
}

export async function shareArtifactToTelegram(id: string): Promise<ArtifactItem> {
  const updated = await apiRequest<BackendArtifact>(
    `/api/artifacts/${encodeURIComponent(id)}/share-telegram`,
    { method: 'POST' }
  );
  return mapArtifact(updated);
}

export function getArtifactDownloadUrl(id: string): string {
  const token = getAuthToken();
  const base = buildApiUrl(`/api/artifacts/${encodeURIComponent(id)}?download=1`);
  return token ? `${base}&token=${encodeURIComponent(token)}` : base;
}

export async function downloadArtifact(
  id: string,
  filename: string
): Promise<void> {
  const headers = new Headers();
  const token = getAuthToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const response = await fetch(
    buildApiUrl(`/api/artifacts/${encodeURIComponent(id)}?download=1`),
    {
      method: 'GET',
      headers,
      credentials: 'include',
    }
  );
  if (!response.ok) {
    const rawErr = (await response.text().catch(() => '')).trim();
    throw new Error(rawErr || `Download failed (${response.status})`);
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename || id;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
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
