import { apiRequest } from './client';
import { formatRelativeTimeLabel } from './mappers';
import type {
  CuriosityQuestion,
  MemoryEntry,
  MemoryTier,
  VaultDocument,
} from '../types/memory';

interface BackendMemoryEntry {
  id: string;
  tier: MemoryTier;
  title: string;
  detail: string;
  source: string;
  updated_at: string;
}

interface BackendVaultDoc {
  id: string;
  filename: string;
  title: string;
  description: string;
  updated_at: string;
  content: string;
}

interface BackendCuriosityQuestion {
  id: string;
  question: string;
  context: string;
  suggestions: string[];
  answered_value?: string;
}

export async function listMemoryEntries(): Promise<MemoryEntry[]> {
  const res = await apiRequest<{ entries: BackendMemoryEntry[] }>(
    '/api/memory/entries'
  );
  return (res.entries ?? []).map(mapMemoryEntry);
}

export async function createMemoryEntry(input: {
  tier: MemoryTier;
  title: string;
  detail: string;
}): Promise<MemoryEntry> {
  const created = await apiRequest<BackendMemoryEntry>('/api/memory/entries', {
    method: 'POST',
    body: input,
  });
  return mapMemoryEntry(created);
}

export async function deleteMemoryEntry(id: string): Promise<void> {
  await apiRequest(`/api/memory/entries/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function listVaultDocs(): Promise<VaultDocument[]> {
  const res = await apiRequest<{ documents: BackendVaultDoc[] }>(
    '/api/memory/vault'
  );
  return (res.documents ?? []).map(mapVaultDoc);
}

export async function updateVaultDoc(
  id: string,
  content: string
): Promise<VaultDocument> {
  const updated = await apiRequest<BackendVaultDoc>(
    `/api/memory/vault/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: { content },
    }
  );
  return mapVaultDoc(updated);
}

export async function listCuriosityQuestions(): Promise<CuriosityQuestion[]> {
  const res = await apiRequest<{ questions: BackendCuriosityQuestion[] }>(
    '/api/memory/curiosity'
  );
  return (res.questions ?? []).map(mapCuriosityQuestion);
}

export async function answerCuriosityQuestion(
  id: string,
  answer: string
): Promise<CuriosityQuestion> {
  const updated = await apiRequest<BackendCuriosityQuestion>(
    `/api/memory/curiosity/${encodeURIComponent(id)}/answer`,
    {
      method: 'POST',
      body: { answer },
    }
  );
  return mapCuriosityQuestion(updated);
}

function mapMemoryEntry(e: BackendMemoryEntry): MemoryEntry {
  return {
    id: e.id,
    tier: e.tier,
    title: e.title,
    detail: e.detail,
    source: e.source,
    updatedAt: formatRelativeTimeLabel(e.updated_at),
  };
}

function mapVaultDoc(d: BackendVaultDoc): VaultDocument {
  return {
    id: d.id,
    filename: d.filename,
    title: d.title,
    description: d.description,
    updatedAt: formatRelativeTimeLabel(d.updated_at),
    content: d.content,
  };
}

function mapCuriosityQuestion(q: BackendCuriosityQuestion): CuriosityQuestion {
  return {
    id: q.id,
    question: q.question,
    context: q.context,
    suggestions: q.suggestions ?? [],
    answeredValue: q.answered_value,
  };
}
