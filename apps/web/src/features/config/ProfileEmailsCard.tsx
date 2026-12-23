import React, { useState } from 'react';
import { Check, Mail, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import type { ProfileEmailEntry } from './profileMarkdown';

interface ProfileEmailsCardProps {
  emails: ProfileEmailEntry[];
  liveEmails: Set<string>;
  onChange: (nextEmails: ProfileEmailEntry[]) => void;
}

const PROVIDER_OPTIONS = ['google', 'imap', 'work', 'other'];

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
    <Card className="bg-[#181818]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#F5F5F5]">
            Your Emails &amp; Account Labels
          </h3>
          <p className="mt-1 text-xs text-[#C4C4C4]">
            Add, edit, or remove the email addresses Me2 knows about in <span className="font-mono text-[#E5E5E5]">Memory/profile.md</span> (e.g. primary, college, work).
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={() => setIsAdding((prev) => !prev)}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add email
        </Button>
      </div>

      {isAdding && (
        <form
          onSubmit={handleAdd}
          className="mt-4 grid grid-cols-1 gap-2.5 rounded-xl border border-[#333333] bg-[#161616] p-3 sm:grid-cols-2"
        >
          <input
            type="text"
            value={draftLabel}
            onChange={(e) => setDraftLabel(e.target.value)}
            placeholder="Label / alias (e.g. personal, college)"
            aria-label="Email label"
            className="h-9 rounded-lg border border-[#333333] bg-[#181818] px-3 text-xs text-[#F5F5F5] placeholder-[#8E8E8E] focus:border-[#555555] focus:outline-none"
          />
          <input
            type="email"
            value={draftEmail}
            onChange={(e) => setDraftEmail(e.target.value)}
            placeholder="name@example.com"
            aria-label="Email address"
            required
            className="h-9 rounded-lg border border-[#333333] bg-[#181818] px-3 text-xs text-[#F5F5F5] placeholder-[#8E8E8E] focus:border-[#555555] focus:outline-none"
          />
          <select
            value={draftProvider}
            onChange={(e) => setDraftProvider(e.target.value)}
            aria-label="Email provider"
            className="h-9 rounded-lg border border-[#333333] bg-[#181818] px-3 text-xs text-[#F5F5F5] focus:border-[#555555] focus:outline-none"
          >
            {PROVIDER_OPTIONS.map((prov) => (
              <option key={prov} value={prov}>
                {prov}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={draftNote}
            onChange={(e) => setDraftNote(e.target.value)}
            placeholder="What is this used for? (optional)"
            aria-label="Email purpose note"
            className="h-9 rounded-lg border border-[#333333] bg-[#181818] px-3 text-xs text-[#F5F5F5] placeholder-[#8E8E8E] focus:border-[#555555] focus:outline-none"
          />
          <div className="flex items-center gap-2 sm:col-span-2">
            <Button type="submit" variant="primary" size="sm">
              Save email
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setIsAdding(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      <div className="mt-4 divide-y divide-[#222222]">
        {emails.length === 0 && (
          <p className="py-2 text-xs text-[#A2A2A2]">
            No emails saved in your profile yet. Add your primary or work address above.
          </p>
        )}
        {emails.map((entry) => {
          const isOAuthReady = liveEmails.has(entry.email.trim().toLowerCase());
          return (
            <div key={entry.id} className="py-3 first:pt-0 last:pb-0">
              {editingId === entry.id ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={editLabel}
                    onChange={(e) => setEditLabel(e.target.value)}
                    placeholder="Label"
                    aria-label="Edit email label"
                    className="h-8 rounded-lg border border-[#333333] bg-[#161616] px-2.5 text-xs text-[#F5F5F5] focus:border-[#555555] focus:outline-none"
                  />
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder="Email address"
                    aria-label="Edit email address"
                    className="h-8 rounded-lg border border-[#333333] bg-[#161616] px-2.5 text-xs text-[#F5F5F5] focus:border-[#555555] focus:outline-none"
                  />
                  <select
                    value={editProvider}
                    onChange={(e) => setEditProvider(e.target.value)}
                    aria-label="Edit email provider"
                    className="h-8 rounded-lg border border-[#333333] bg-[#161616] px-2.5 text-xs text-[#F5F5F5] focus:border-[#555555] focus:outline-none"
                  >
                    {PROVIDER_OPTIONS.map((prov) => (
                      <option key={prov} value={prov}>
                        {prov}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    placeholder="Note (optional)"
                    aria-label="Edit email note"
                    className="h-8 rounded-lg border border-[#333333] bg-[#161616] px-2.5 text-xs text-[#F5F5F5] focus:border-[#555555] focus:outline-none"
                  />
                  <div className="flex items-center gap-1.5 sm:col-span-2">
                    <Button variant="primary" size="sm" onClick={() => saveEdit(entry.id)}>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Save
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#222222] text-[#F5F5F5]">
                      <Mail className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[#F5F5F5]">
                          {entry.label}
                        </span>
                        <Badge tone="neutral">{entry.provider}</Badge>
                        {isOAuthReady && <Badge tone="emerald">OAuth active</Badge>}
                      </div>
                      <div className="truncate text-xs text-[#C4C4C4]">
                        {entry.email}
                        {entry.note ? ` · ${entry.note}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEdit(entry)}
                      className="rounded-lg p-1.5 text-[#A2A2A2] hover:bg-[#222222] hover:text-[#F5F5F5] cursor-pointer"
                      aria-label={`Edit ${entry.email}`}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeEmail(entry.id)}
                      className="rounded-lg p-1.5 text-[#A2A2A2] hover:bg-[#251314] hover:text-[#FF9B93] cursor-pointer"
                      aria-label={`Remove ${entry.email}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
};
