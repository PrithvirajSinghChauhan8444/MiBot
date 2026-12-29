import React, { useEffect, useState } from 'react';
import { FileCode2, Save } from 'lucide-react';
import type { VaultDocument } from '../../types/memory';

interface MemoryVaultEditorProps {
  vaultDocs: VaultDocument[];
  onSaveDoc: (id: string, content: string) => void;
}

export const MemoryVaultEditor: React.FC<MemoryVaultEditorProps> = ({
  vaultDocs,
  onSaveDoc,
}) => {
  const [activeDocId, setActiveDocId] = useState(vaultDocs[0]?.id ?? '');
  const activeDoc =
    vaultDocs.find((doc) => doc.id === activeDocId) ?? vaultDocs[0];
  const [docDraft, setDocDraft] = useState(activeDoc?.content ?? '');

  useEffect(() => {
    if (!activeDoc) return;
    if (!activeDocId) {
      setActiveDocId(activeDoc.id);
    }
    setDocDraft(activeDoc.content);
  }, [activeDoc, activeDocId]);

  const handleSelectDoc = (id: string) => {
    setActiveDocId(id);
    const found = vaultDocs.find((doc) => doc.id === id);
    setDocDraft(found?.content ?? '');
  };

  if (!activeDoc) {
    return (
      <div className="me2-tools-empty">
        <span className="me2-tools-empty__icon" aria-hidden="true">
          <FileCode2 className="h-4 w-4" />
        </span>
        <p className="me2-tools-empty__title">No vault notes yet</p>
        <p className="me2-tools-empty__desc">
          Notes you save here stay available to Me2 in future conversations.
        </p>
      </div>
    );
  }

  return (
    <div className="me2-memory-vault">
      <aside
        className="me2-memory-vault__list"
        aria-label="Knowledge vault documents"
      >
        {vaultDocs.map((doc) => {
          const selected = doc.id === activeDoc.id;
          return (
            <button
              key={doc.id}
              type="button"
              onClick={() => handleSelectDoc(doc.id)}
              data-active={selected}
              aria-pressed={selected}
              className="me2-memory-doc"
            >
              <span className="me2-memory-doc__icon" aria-hidden="true">
                <FileCode2 className="h-4 w-4" />
              </span>
              <span className="me2-memory-doc__copy">
                <span className="me2-memory-doc__title">{doc.title}</span>
                <span className="me2-memory-doc__file">{doc.filename}</span>
                <span className="me2-memory-doc__desc">{doc.description}</span>
              </span>
            </button>
          );
        })}
      </aside>

      <section className="me2-tools-panel me2-memory-editor">
        <div className="me2-memory-editor__head">
          <div>
            <h2 className="me2-tools-panel__title">{activeDoc.title}</h2>
            <p className="me2-memory-editor__meta">
              Memory/{activeDoc.filename} · {activeDoc.updatedAt}
            </p>
          </div>
          <button
            type="button"
            className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
            onClick={() => onSaveDoc(activeDoc.id, docDraft)}
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            Save note
          </button>
        </div>
        <div className="me2-memory-editor__body">
          <textarea
            rows={11}
            value={docDraft}
            onChange={(e) => setDocDraft(e.target.value)}
            aria-label={`Edit ${activeDoc.filename}`}
            className="me2-tools-textarea me2-memory-editor__textarea"
          />
        </div>
      </section>
    </div>
  );
};
