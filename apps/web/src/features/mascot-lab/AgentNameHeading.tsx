import React, { useEffect, useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';

interface AgentNameHeadingProps {
  name: string;
  handle?: string;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  isBusy?: boolean;
  className?: string;
  onRename?: (name: string) => Promise<boolean>;
}

export const AgentNameHeading: React.FC<AgentNameHeadingProps> = ({
  name,
  handle,
  leading,
  trailing,
  isBusy = false,
  className = '',
  onRename,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editing) setDraft(name);
  }, [editing, name]);

  const startEditing = () => {
    setDraft(name);
    setEditing(true);
  };

  const cancelEditing = () => {
    setDraft(name);
    setEditing(false);
  };

  const commitRename = async () => {
    const trimmed = draft.trim();
    if (!onRename || saving) return;
    if (!trimmed || trimmed === name) {
      cancelEditing();
      return;
    }
    setSaving(true);
    const ok = await onRename(trimmed);
    setSaving(false);
    if (ok) setEditing(false);
  };

  if (editing) {
    return (
      <div className={`me2-lab-name-heading ${className}`}>
        <form
          className="me2-lab-name-form"
          onSubmit={(event) => {
            event.preventDefault();
            void commitRename();
          }}
        >
          <input
            autoFocus
            value={draft}
            maxLength={64}
            disabled={saving}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                cancelEditing();
              }
            }}
            aria-label="Agent name"
            className="me2-lab-name-input"
          />
          <button
            type="submit"
            className="me2-lab-name-action me2-lab-name-action--confirm"
            disabled={saving || !draft.trim()}
            aria-label="Save agent name"
            title="Save name"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="me2-lab-name-action"
            disabled={saving}
            onClick={cancelEditing}
            aria-label="Cancel rename"
            title="Cancel"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </form>
        {handle && <p className="me2-lab-selection__handle">{handle}</p>}
        {trailing && <div className="mt-2 flex flex-wrap items-center gap-1.5">{trailing}</div>}
      </div>
    );
  }

  return (
    <div className={`me2-lab-name-heading ${className}`}>
      <div className="me2-lab-name-heading__row">
        {leading}
        <h2 className="me2-lab-name-heading__title">{name}</h2>
        {trailing}
        {onRename && (
          <button
            type="button"
            className="me2-lab-name-pencil"
            disabled={isBusy || saving}
            onClick={startEditing}
            aria-label={`Rename ${name}`}
            title="Rename agent"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
      {handle && <p className="me2-lab-selection__handle">{handle}</p>}
    </div>
  );
};
