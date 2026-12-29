import React, { useCallback, useState } from 'react';
import { FolderArchive } from 'lucide-react';
import { useWorkspace } from '../../state/WorkspaceContext';
import '../../styles/workspaceToolsTheme.css';
import { ArtifactFileManager } from './ArtifactFileManager';
import { ArtifactPreviewDialog } from './ArtifactPreviewDialog';
import './artifactsTheme.css';

export const ArtifactsView: React.FC = () => {
  const {
    artifacts,
    refreshArtifacts,
    shareArtifactToTelegram,
    submitPrompt,
  } = useWorkspace();
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const previewing =
    previewingId !== null
      ? artifacts.find((artifact) => artifact.id === previewingId) ?? null
      : null;

  const closePreview = useCallback(() => setPreviewingId(null), []);

  return (
    <section className="me2-artifacts-page flex h-full min-h-0 flex-1 flex-col overflow-hidden px-3 py-3 sm:px-4 lg:px-5 lg:py-4">
      <div className="mx-auto flex h-full min-h-0 w-full flex-col gap-4">
        <header className="me2-animate-stagger flex shrink-0 flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="me2-tools-mark shrink-0" aria-hidden="true">
              <FolderArchive className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="me2-tools-title truncate">Artifacts</h1>
                <span className="me2-tools-chip me2-tools-chip--neutral">
                  {artifacts.length} files
                </span>
              </div>
              <p className="me2-tools-subtitle">
                Documents, diagrams, reports, and transcripts saved by your
                helpers.
              </p>
            </div>
          </div>
        </header>

        <div
          className="me2-animate-stagger flex min-h-0 flex-1 flex-col"
          style={{ animationDelay: '35ms' }}
        >
          <ArtifactFileManager
            artifacts={artifacts}
            previewingId={previewingId}
            onPreview={(artifact) => setPreviewingId(artifact.id)}
          />
        </div>
      </div>

      {previewing && (
        <ArtifactPreviewDialog
          key={previewing.id}
          artifact={previewing}
          onClose={closePreview}
          onShare={(id) => shareArtifactToTelegram(id)}
          onAsk={(artifact) =>
            submitPrompt(
              `Open and summarize "${artifact.filename}" with next action items.`,
              artifact.sourceHelper
            )
          }
          onSaved={() => {
            void refreshArtifacts();
          }}
        />
      )}
    </section>
  );
};
