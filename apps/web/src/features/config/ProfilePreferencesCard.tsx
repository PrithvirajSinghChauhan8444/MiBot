import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Check,
  ChevronDown,
  FolderOpen,
  FolderPlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { springOrInstant, SPRING_LAYOUT, SPRING_SMOOTH } from '../../lib/motion';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { VaultDocument } from '../../types/memory';
import { VaultGlobalSearchResults } from './VaultGlobalSearchResults';
import {
  addVaultDocumentItem,
  buildNewCategoryFilename,
  buildStarterCategoryContent,
  categorizeVaultDocs,
  groupCategorizedDocsByFolder,
  parseVaultDocumentItems,
  removeVaultDocumentItem,
  searchAllVaultItems,
  updateVaultDocumentItem,
  type NewCategoryKind,
  type VaultItem,
} from './vaultCategorizer';

const FALLBACK_RULES_DOC: VaultDocument = {
  id: 'rules.md',
  filename: 'rules.md',
  title: 'Assistant Rules',
  description: 'Standing rules and behavior guidelines Me2 must always follow.',
  updatedAt: 'Ready',
  content: '# Assistant Rules\n\n## Core Behavior\n',
};

export const ProfilePreferencesCard: React.FC = () => {
  const { vaultDocs, updateVaultDoc } = useWorkspace();
  const prefersReducedMotion = useReducedMotion();
  const docs = vaultDocs.length > 0 ? vaultDocs : [FALLBACK_RULES_DOC];
  const categorized = useMemo(() => categorizeVaultDocs(docs), [docs]);
  const primaryDocs = useMemo(
    () => categorized.filter((c) => c.isPrimaryCategory),
    [categorized]
  );
  const secondaryFolderBuckets = useMemo(
    () => groupCategorizedDocsByFolder(categorized.filter((c) => !c.isPrimaryCategory)),
    [categorized]
  );

  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<'all' | 'current'>('all');
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});

  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryKind, setNewCategoryKind] = useState<NewCategoryKind>('rules');

  const [isAdding, setIsAdding] = useState(false);
  const [addSection, setAddSection] = useState('Core Behavior');
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');

  const [editingLine, setEditingLine] = useState<number | null>(null);
  const [editKey, setEditKey] = useState('');
  const [editValue, setEditValue] = useState('');

  const activeEntry = useMemo(
    () =>
      categorized.find((c) => c.doc.id === selectedDocId) ??
      primaryDocs[0] ??
      categorized[0],
    [categorized, primaryDocs, selectedDocId]
  );

  const activeDoc = activeEntry?.doc;
  const parsed = useMemo(
    () => parseVaultDocumentItems(activeDoc?.content ?? '', activeDoc?.filename ?? ''),
    [activeDoc?.content, activeDoc?.filename]
  );

  useEffect(() => {
    setEditingLine(null);
    setIsAdding(false);
    setAddSection(parsed.sections[0] ?? 'General');

    const shouldCollapseExtra = parsed.items.length > 14;
    const nextCollapsed: Record<string, boolean> = {};
    parsed.sections.forEach((sec, idx) => {
      nextCollapsed[sec] = shouldCollapseExtra && idx > 0;
    });
    setCollapsedSections(nextCollapsed);
  }, [activeDoc?.id, parsed.sections.length]);

  const isGlobalSearchActive = searchScope === 'all' && searchQuery.trim().length > 0;
  const globalHits = useMemo(
    () => (isGlobalSearchActive ? searchAllVaultItems(categorized, searchQuery) : []),
    [categorized, isGlobalSearchActive, searchQuery]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || isGlobalSearchActive) return parsed.items;
    return parsed.items.filter(
      (item) =>
        item.key.toLowerCase().includes(q) ||
        item.value.toLowerCase().includes(q) ||
        item.section.toLowerCase().includes(q)
    );
  }, [isGlobalSearchActive, parsed.items, searchQuery]);

  const groupedBySection = useMemo(() => {
    const map = new Map<string, VaultItem[]>();
    for (const item of filteredItems) {
      const list = map.get(item.section) ?? [];
      list.push(item);
      map.set(item.section, list);
    }
    return Array.from(map.entries());
  }, [filteredItems]);

  const handleSelectDoc = (docId: string) => {
    setSelectedDocId(docId);
    setSearchQuery('');
  };

  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const filename = buildNewCategoryFilename(newCategoryName, newCategoryKind);
    if (!filename) return;
    if (!docs.some((d) => d.filename.toLowerCase() === filename)) {
      const starter = buildStarterCategoryContent(newCategoryName, newCategoryKind);
      updateVaultDoc(filename, starter);
    }
    setSelectedDocId(filename);
    setNewCategoryName('');
    setIsCreatingCategory(false);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDoc || activeEntry?.isReadOnly || !newValue.trim()) return;
    const nextContent = addVaultDocumentItem(activeDoc.content, addSection, newKey, newValue);
    updateVaultDoc(activeDoc.id, nextContent);
    setNewKey('');
    setNewValue('');
    setIsAdding(false);
    setCollapsedSections((prev) => ({ ...prev, [addSection]: false }));
  };

  const startEdit = (item: VaultItem) => {
    setEditingLine(item.lineIndex);
    setEditKey(item.key);
    setEditValue(item.value);
  };

  const saveEdit = (lineIndex: number) => {
    if (!activeDoc || activeEntry?.isReadOnly || !editValue.trim()) return;
    const nextContent = updateVaultDocumentItem(activeDoc.content, lineIndex, editKey, editValue);
    updateVaultDoc(activeDoc.id, nextContent);
    setEditingLine(null);
  };

  const handleRemove = (lineIndex: number) => {
    if (!activeDoc || activeEntry?.isReadOnly) return;
    const nextContent = removeVaultDocumentItem(activeDoc.content, lineIndex);
    updateVaultDoc(activeDoc.id, nextContent);
    if (editingLine === lineIndex) setEditingLine(null);
  };

  const secondaryCount = secondaryFolderBuckets.reduce(
    (sum, bucket) => sum + bucket.entries.length,
    0
  );
  const isSecondarySelected = Boolean(activeEntry && !activeEntry.isPrimaryCategory);

  return (
    <Card className="bg-surface">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">
            Personal Preferences &amp; Rules
          </h2>
          <p className="mt-1 text-xs text-ink-secondary">
            Choose a category or search across all Memory files. New <span className="font-mono text-ink">*_rules.md</span> and <span className="font-mono text-ink">*_preferences.md</span> files appear automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setIsCreatingCategory((prev) => !prev)}
          >
            <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
            New category
          </Button>
          {activeEntry && !activeEntry.isReadOnly && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setIsAdding((prev) => !prev)}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add {activeEntry.fileLabel.includes('rule') ? 'rule' : 'entry'}
            </Button>
          )}
        </div>
      </div>

      {isCreatingCategory && (
        <form
          onSubmit={handleCreateCategory}
          className="mt-4 grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface-card p-3 sm:grid-cols-[1fr_160px_auto]"
        >
          <input
            type="text"
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            placeholder="Category name (e.g. Work Email, Study)"
            aria-label="New category name"
            required
            className="h-9 rounded-lg border border-line bg-surface px-3 text-xs text-ink placeholder:text-ink-muted focus:border-line-focus focus:outline-none"
          />
          <select
            value={newCategoryKind}
            onChange={(e) => setNewCategoryKind(e.target.value as NewCategoryKind)}
            aria-label="New category type"
            className="h-9 rounded-lg border border-line bg-surface px-2.5 text-xs text-ink focus:border-line-focus focus:outline-none"
          >
            <option value="rules">Rules (*_rules.md)</option>
            <option value="preferences">Preferences (*_preferences.md)</option>
            <option value="workflows">Workflows (*_workflows.md)</option>
          </select>
          <div className="flex items-center gap-1.5">
            <Button type="submit" variant="primary" size="sm">
              Create
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsCreatingCategory(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-3">
        <div className="flex flex-wrap gap-1.5">
          {primaryDocs.map((entry) => {
            const selected = activeDoc?.id === entry.doc.id;
            return (
              <button
                key={entry.doc.id}
                type="button"
                aria-pressed={selected}
                onClick={() => handleSelectDoc(entry.doc.id)}
                className={`me2-pressable-soft relative isolate rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  selected
                    ? 'border-transparent text-white'
                    : 'border-line bg-surface-card text-ink-secondary hover:border-line-strong hover:text-ink'
                }`}
              >
                {selected && (
                  <motion.span
                    layoutId="me2-profile-doc-pill"
                    aria-hidden="true"
                    className="absolute inset-0 -z-10 rounded-lg bg-[var(--route-accent)]"
                    transition={springOrInstant(prefersReducedMotion, SPRING_LAYOUT)}
                  />
                )}
                <span className="relative z-10">{entry.categoryLabel}</span>
              </button>
            );
          })}
        </div>

        {secondaryCount > 0 && (
          <select
            aria-label="Other memory files and folders"
            value={isSecondarySelected ? activeDoc?.id ?? '' : ''}
            onChange={(e) => {
              if (e.target.value) handleSelectDoc(e.target.value);
            }}
            className="h-8 rounded-lg border border-line bg-surface-card px-2.5 text-xs text-ink-secondary focus:border-line-focus focus:outline-none"
          >
            <option value="">More files ({secondaryCount})…</option>
            {secondaryFolderBuckets.map((bucket) => (
              <optgroup key={bucket.folderLabel} label={bucket.folderLabel}>
                {bucket.entries.map((entry) => (
                  <option key={entry.doc.id} value={entry.doc.id}>
                    {entry.categoryLabel} ({entry.fileLabel})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        {activeEntry && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-line-subtle bg-surface-card px-2 py-0.5 font-mono text-[11px] text-ink-secondary">
              <FolderOpen className="h-3 w-3 text-ink-muted" aria-hidden="true" />
              {activeEntry.folderLabel} / {activeEntry.fileLabel}
            </span>
            {activeEntry.isReadOnly && (
              <Badge tone="amber">Subfolder · edit in Memory Vault</Badge>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                searchScope === 'all'
                  ? 'Search all rules & files…'
                  : `Filter ${activeEntry?.categoryLabel.toLowerCase() ?? 'file'}…`
              }
              aria-label="Search rules and preferences"
              className="h-8 w-52 rounded-lg border border-line bg-surface-card pl-8 pr-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-line-focus focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              setSearchScope((prev) => (prev === 'all' ? 'current' : 'all'))
            }
            className={`me2-pressable h-8 rounded-lg border px-2.5 text-xs font-medium cursor-pointer ${
              searchScope === 'all'
                ? 'border-[var(--route-accent)] bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)]'
                : 'border-line bg-surface-card text-ink-muted hover:text-ink'
            }`}
          >
            {searchScope === 'all' ? 'All files' : 'This file'}
          </button>
        </div>
      </div>

      {isAdding && activeEntry && !activeEntry.isReadOnly && (
        <form
          onSubmit={handleAdd}
          className="mt-4 grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface-card p-3 sm:grid-cols-2"
        >
          <input
            type="text"
            list="me2-vault-sections"
            value={addSection}
            onChange={(e) => setAddSection(e.target.value)}
            placeholder="Section (e.g. Core Behavior)"
            aria-label="Section heading"
            className="h-9 rounded-lg border border-line bg-surface px-3 text-xs text-ink placeholder:text-ink-muted focus:border-line-focus focus:outline-none"
          />
          <datalist id="me2-vault-sections">
            {parsed.sections.map((sec) => (
              <option key={sec} value={sec} />
            ))}
          </datalist>
          <input
            type="text"
            value={newKey}
            onChange={(e) => setNewKey(e.target.value)}
            placeholder="Short label (optional, e.g. Email Policy)"
            aria-label="Entry label"
            className="h-9 rounded-lg border border-line bg-surface px-3 text-xs text-ink placeholder:text-ink-muted focus:border-line-focus focus:outline-none"
          />
          <input
            type="text"
            value={newValue}
            onChange={(e) => setNewValue(e.target.value)}
            placeholder="Write the rule or preference in plain English…"
            aria-label="Entry detail"
            required
            className="h-9 rounded-lg border border-line bg-surface px-3 text-xs text-ink placeholder:text-ink-muted focus:border-line-focus focus:outline-none sm:col-span-2"
          />
          <div className="flex items-center gap-1.5 sm:col-span-2">
            <Button type="submit" variant="primary" size="sm">
              Save
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setIsAdding(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      <div className="mt-4 space-y-3">
        {isGlobalSearchActive ? (
          <VaultGlobalSearchResults hits={globalHits} onOpenDoc={handleSelectDoc} />
        ) : (
          <>
            {groupedBySection.length === 0 && (
              <p className="py-2 text-xs text-ink-muted">
                {searchQuery.trim()
                  ? 'No matching entries found in this file.'
                  : `No entries saved in ${activeEntry?.fileLabel ?? 'this file'} yet.`}
              </p>
            )}

            {groupedBySection.map(([sectionTitle, sectionItems]) => {
              const isCollapsed =
                !searchQuery.trim() && Boolean(collapsedSections[sectionTitle]);
              return (
                <div
                  key={sectionTitle}
                  className="rounded-xl border border-line-subtle bg-surface-card"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedSections((prev) => ({
                        ...prev,
                        [sectionTitle]: !prev[sectionTitle],
                      }))
                    }
                    className="me2-pressable-soft flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left cursor-pointer hover:bg-surface"
                    aria-expanded={!isCollapsed}
                  >
                    <div className="flex items-center gap-1.5">
                      <motion.span
                        aria-hidden="true"
                        className="inline-flex text-ink-muted"
                        animate={{ rotate: isCollapsed ? -90 : 0 }}
                        transition={springOrInstant(prefersReducedMotion, SPRING_SMOOTH)}
                      >
                        <ChevronDown className="h-3.5 w-3.5" />
                      </motion.span>
                      <h3 className="text-xs font-semibold text-ink">
                        {sectionTitle}
                      </h3>
                    </div>
                    <span className="text-xs tabular-nums text-ink-muted">
                      {sectionItems.length}
                    </span>
                  </button>

                  {!isCollapsed && (
                    <div className="divide-y divide-line-subtle border-t border-line-subtle px-3">
                      {sectionItems.map((item) => (
                        <div key={item.id} className="py-2.5">
                          {editingLine === item.lineIndex ? (
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[160px_1fr_auto]">
                              <input
                                type="text"
                                value={editKey}
                                onChange={(e) => setEditKey(e.target.value)}
                                placeholder="Label (optional)"
                                aria-label="Edit entry label"
                                className="h-8 rounded-lg border border-line bg-surface px-2.5 text-xs text-ink focus:border-line-focus focus:outline-none"
                              />
                              <input
                                type="text"
                                value={editValue}
                                onChange={(e) => setEditValue(e.target.value)}
                                aria-label="Edit entry detail"
                                className="h-8 rounded-lg border border-line bg-surface px-2.5 text-xs text-ink focus:border-line-focus focus:outline-none"
                              />
                              <div className="flex items-center gap-1">
                                <Button
                                  variant="primary"
                                  size="sm"
                                  onClick={() => saveEdit(item.lineIndex)}
                                  aria-label="Save entry"
                                >
                                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setEditingLine(null)}
                                  aria-label="Cancel edit"
                                >
                                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 text-xs leading-relaxed text-ink">
                                {item.key && (
                                  <span className="mr-1.5 font-semibold text-ink">
                                    {item.key}:
                                  </span>
                                )}
                                <span className="text-ink-secondary">{item.value}</span>
                              </div>
                              {!activeEntry?.isReadOnly && (
                                <div className="flex shrink-0 items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => startEdit(item)}
                                    className="me2-pressable rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
                                    aria-label={`Edit ${item.key || item.value}`}
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRemove(item.lineIndex)}
                                    className="me2-pressable rounded-lg p-1.5 text-ink-muted hover:bg-rose-soft hover:text-rose-ink cursor-pointer"
                                    aria-label={`Remove ${item.key || item.value}`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>
    </Card>
  );
};
