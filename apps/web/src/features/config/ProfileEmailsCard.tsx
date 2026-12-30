import React, { useState } from 'react';
import { Check, Mail, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { ProfileEmailEntry } from './profileMarkdown';
import { GlassDropdown } from './GlassDropdown';

interface ProfileEmailsCardProps {
  emails: ProfileEmailEntry[];
  liveEmails: Set<string>;
  onChange: (nextEmails: ProfileEmailEntry[]) => void;
}

const PROVIDER_OPTIONS = ['google', 'imap', 'work', 'other'];
const EMAIL_PROVIDER_OPTIONS = PROVIDER_OPTIONS.map((provider) => ({
  value: provider,
  label: provider,
}));

export const ProfileEmailsCard: React.FC<ProfileEmailsCardProps> = ({
  emails,
  liveEmails,
  onChange,
}) => {
  const [isAdding, setIsAdding] = useState(false);
  const [draftLabel, setDraftLabel] = useState('');
  const [draftEmail, setDraftEmail] = useState('');
  const [draftProvider, setDraftProvider] = useState('google');
  const [draftNote, setDraftNote] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editProvider, setEditProvider] = useState('google');
  const [editNote, setEditNote] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = draftEmail.trim();
    if (!cleanEmail.includes('@')) return;

    onChange([
      ...emails,
      {
        id: `email-${Date.now()}`,
        label: draftLabel.trim() || 'personal',
        email: cleanEmail,
        provider: draftProvider.trim() || 'google',
        note: draftNote.trim(),
      },
    ]);
    setDraftLabel('');
    setDraftEmail('');
    setDraftProvider('google');
    setDraftNote('');
    setIsAdding(false);
  };

  const startEdit = (entry: ProfileEmailEntry) => {
    setEditingId(entry.id);
    setEditLabel(entry.label);
    setEditEmail(entry.email);
    setEditProvider(entry.provider || 'google');
    setEditNote(entry.note);
  };

  const saveEdit = (id: string) => {
    const cleanEmail = editEmail.trim();
    if (!cleanEmail.includes('@')) return;
    onChange(
      emails.map((item) =>
        item.id === id
          ? {
              ...item,
              label: editLabel.trim() || 'personal',
              email: cleanEmail,
              provider: editProvider.trim() || 'google',
              note: editNote.trim(),
            }
          : item
      )
    );
    setEditingId(null);
  };

  const removeEmail = (id: string) => {
    onChange(emails.filter((item) => item.id !== id));
    if (editingId === id) setEditingId(null);
  };

  return (
    <section className="me2-tools-panel me2-config-emails">
      <div className="me2-config-panel-head">
        <div>
          <h2 className="me2-config-panel-title">
            Your emails &amp; account labels
          </h2>
          <p className="me2-config-panel-desc">
            Stored in <span className="me2-mono">Memory/profile.md</span>.
          </p>
        </div>
        <button
          type="button"
          className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
          onClick={() => setIsAdding((prev) => !prev)}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {isAdding ? 'Close form' : 'Add email'}
        </button>
      </div>

      {isAdding && (
        <form
          onSubmit={handleAdd}
          className="me2-config-inline-form me2-config-inline-form--email"
        >
          <input
            type="text"
            value={draftLabel}
            onChange={(e) => setDraftLabel(e.target.value)}
            placeholder="Label / alias (e.g. personal, college)"
            aria-label="Email label"
            className="me2-tools-input"
          />
          <input
            type="email"
            value={draftEmail}
            onChange={(e) => setDraftEmail(e.target.value)}
            placeholder="name@example.com"
            aria-label="Email address"
            required
            className="me2-tools-input"
          />
          <GlassDropdown
            value={draftProvider}
            options={EMAIL_PROVIDER_OPTIONS}
            onChange={(value) => setDraftProvider(value)}
            ariaLabel="Email provider"
            menuWidth={200}
          />
          <input
            type="text"
            value={draftNote}
            onChange={(e) => setDraftNote(e.target.value)}
            placeholder="What is this used for? (optional)"
            aria-label="Email purpose note"
            className="me2-tools-input"
          />
          <div className="me2-config-inline-form__actions me2-config-inline-form__wide">
            <button
              type="submit"
              className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
            >
              Save email
            </button>
            <button
              type="button"
              className="me2-tools-btn me2-tools-btn--ghost me2-tools-btn--sm"
              onClick={() => setIsAdding(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="me2-config-list me2-scroll">
        {emails.length === 0 && (
          <div className="me2-config-empty-block">
            <span
              className="me2-config-empty-block__icon"
              aria-hidden="true"
            >
              <Mail className="h-5 w-5" />
            </span>
            <p className="me2-config-empty-block__title">
              No emails saved yet
            </p>
            <p className="me2-config-empty-block__desc">
              {isAdding
                ? 'Save the form above to add your first address.'
                : 'Add your primary or work address to get started.'}
            </p>
          </div>
        )}
        {emails.map((entry) => {
          const isOAuthReady = liveEmails.has(
            entry.email.trim().toLowerCase()
          );
          const isEditing = editingId === entry.id;
          return (
            <div
              key={entry.id}
              className={`me2-config-item ${isEditing ? 'me2-config-item--edit' : ''}`}
            >
              {isEditing ? (
                <div className="me2-config-edit-grid">
                  <input
                    type="text"
                    value={editLabel}
                    onChange={(e) => setEditLabel(e.target.value)}
                    placeholder="Label"
                    aria-label="Edit email label"
                    className="me2-tools-input"
                  />
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder="Email address"
                    aria-label="Edit email address"
                    className="me2-tools-input"
                  />
                  <GlassDropdown
                    value={editProvider}
                    options={EMAIL_PROVIDER_OPTIONS}
                    onChange={(value) => setEditProvider(value)}
                    ariaLabel="Edit email provider"
                    menuWidth={200}
                  />
                  <input
                    type="text"
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    placeholder="Note (optional)"
                    aria-label="Edit email note"
                    className="me2-tools-input"
                  />
                  <div className="me2-config-edit-grid__actions">
                    <button
                      type="button"
                      className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
                      onClick={() => saveEdit(entry.id)}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Save
                    </button>
                    <button
                      type="button"
                      className="me2-tools-btn me2-tools-btn--ghost me2-tools-btn--sm"
                      onClick={() => setEditingId(null)}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="me2-config-row__lead">
                    <span
                      className="me2-config-icon-tile"
                      aria-hidden="true"
                    >
                      <Mail className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="me2-config-row__title-row">
                        <span className="me2-config-row__title">
                          {entry.label}
                        </span>
                        <span className="me2-tools-tag me2-tools-tag--neutral">
                          {entry.provider}
                        </span>
                        {isOAuthReady && (
                          <span className="me2-tools-tag me2-tools-tag--emerald">
                            OAuth active
                          </span>
                        )}
                      </div>
                      <div className="me2-config-row__meta">
                        {entry.email}
                        {entry.note ? ` · ${entry.note}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="me2-config-pref-item__actions">
                    <button
                      type="button"
                      onClick={() => startEdit(entry)}
                      className="me2-config-icon-btn"
                      aria-label={`Edit ${entry.email}`}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeEmail(entry.id)}
                      className="me2-config-icon-btn me2-config-icon-btn--danger"
                      aria-label={`Remove ${entry.email}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
