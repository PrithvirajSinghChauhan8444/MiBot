import React, { useState } from 'react';
import {
  Check,
  Download,
  FileAudio,
  FileSpreadsheet,
  FileText,
  PenTool,
  Send,
  Sparkles,
} from 'lucide-react';
import { downloadArtifact } from '../../api/artifacts';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import { SearchInput } from '../../components/ui/SearchInput';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { ArtifactKind } from '../../types/memory';
import { ArtifactStorageCard } from './ArtifactStorageCard';

const KIND_FILTERS: { id: 'all' | ArtifactKind; label: string }[] = [
  { id: 'all', label: 'All artifacts' },
  { id: 'diagram', label: 'Diagrams' },
  { id: 'document', label: 'Parsed Docs' },
  { id: 'transcript', label: 'Audio Transcripts' },
  { id: 'report', label: 'Reports' },
];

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
  const [filter, setFilter] = useState<'all' | ArtifactKind>('all');
  const [search, setSearch] = useState('');
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const visible = artifacts.filter((item) => {
    const matchesFilter = filter === 'all' || item.kind === filter;
    const matchesSearch =
      !search.trim() ||
      item.title.toLowerCase().includes(search.toLowerCase()) ||
      item.filename.toLowerCase().includes(search.toLowerCase()) ||
      item.summary.toLowerCase().includes(search.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  return (
    <section className="flex h-full min-h-0 flex-1 flex-col overflow-hidden px-4 py-4 sm:px-6 lg:px-7 lg:py-5">
      <div className="mx-auto flex h-full min-h-0 w-full max-w-[1200px] flex-col gap-3.5">
        {/* Header */}
        <header className="me2-animate-stagger flex shrink-0 flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#14171F] sm:text-2xl">
              Artifacts &amp; Files
            </h1>
            <p className="mt-0.5 text-xs text-[#767C8E]">
              Visual diagrams, parsed PDFs, transcripts, and reports saved by Me2.
            </p>
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={() =>
              submitPrompt(
                'Create a visual Excalidraw diagram summarizing my week.',
                'auto'
              )
            }
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            New diagram
          </Button>
        </header>

        {/* Storage + Filters Toolbar (Fixed) */}
        <div className="flex shrink-0 flex-col gap-3">
          <ArtifactStorageCard artifacts={artifacts} />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap gap-1 rounded-full border border-[#E6E6F0] bg-white p-0.5 shadow-[0_1px_3px_rgba(20,23,31,0.03)]">
              {KIND_FILTERS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition-all cursor-pointer ${
                    filter === tab.id
                      ? 'bg-[#5B4AE6] text-white shadow-[0_1px_4px_rgba(91,74,230,0.28)]'
                      : 'text-[#4E5466] hover:text-[#14171F]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search files..."
              ariaLabel="Search saved artifacts"
              className="w-full sm:w-64"
            />
          </div>
        </div>

        {downloadError && (
          <div
            role="alert"
            className="shrink-0 rounded-2xl border border-[#F0D3CD] bg-[#FBF2F0] px-4 py-2 text-xs text-[#9E3F33]"
          >
            {downloadError}
          </div>
        )}

        {/* Internally Scrollable Artifacts Grid (Zero Page Scroll) */}
        <div className="me2-scroll min-h-0 flex-1 overflow-y-auto pr-1">
          {visible.length === 0 ? (
            <Card className="flex h-full min-h-[180px] items-center justify-center bg-white text-center text-sm text-[#767C8E]">
              No matching artifacts found. Try another filter or ask Me2 to parse a document or create a diagram.
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {visible.map((item) => {
                const Icon = KIND_ICON[item.kind];
                return (
                  <Card
                    key={item.id}
                    padding="md"
                    className="flex flex-col justify-between bg-white"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EEECFC] text-[#5B4AE6]">
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <h2 className="truncate text-sm font-semibold text-[#14171F]">
                              {item.title}
                            </h2>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#767C8E]">
                              <span className="truncate font-mono">{item.filename}</span>
                              <span>·</span>
                              <span className="tabular-nums">{item.sizeLabel}</span>
                              <span>·</span>
                              <span>{item.createdAt}</span>
                            </div>
                          </div>
                        </div>
                        <HelperAvatar helperId={item.sourceHelper} size="xs" />
                      </div>

                      <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-[#4E5466]">
                        {item.summary}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F0F0F7] pt-2.5">
                      {item.sharedToTelegram ? (
                        <Badge tone="emerald">
                          <Check className="h-3 w-3" aria-hidden="true" />
                          Sent to Telegram
                        </Badge>
                      ) : (
                        <span className="text-[11px] text-[#767C8E]">
                          workspace/artifacts
                        </span>
                      )}

                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setDownloadError(null);
                            void downloadArtifact(item.id, item.filename).catch(
                              (err) => {
                                setDownloadError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Failed to download artifact'
                                );
                              }
                            );
                          }}
                        >
                          <Download className="h-3 w-3" aria-hidden="true" />
                          Download
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={item.sharedToTelegram}
                          onClick={() => shareArtifactToTelegram(item.id)}
                        >
                          <Send className="h-3 w-3" aria-hidden="true" />
                          {item.sharedToTelegram ? 'Shared' : 'Telegram'}
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() =>
                            submitPrompt(
                              `Open and summarize "${item.filename}" with next action items.`,
                              item.sourceHelper
                            )
                          }
                        >
                          Ask Me2
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
