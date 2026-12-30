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
import {
  springOrInstant,
  SPRING_LAYOUT,
  SPRING_SMOOTH,
} from '../../lib/motion';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { VaultDocument } from '../../types/memory';
import { GlassDropdown, type GlassDropdownOption } from './GlassDropdown';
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

const CATEGORY_KIND_OPTIONS: readonly GlassDropdownOption<NewCategoryKind>[] =
  [
    { value: 'rules', label: 'Rules (*_rules.md)' },
    { value: 'preferences', label: 'Preferences (*_preferences.md)' },
    { value: 'workflows', label: 'Workflows (*_workflows.md)' },
  ];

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
    () =>
      groupCategorizedDocsByFolder(
        categorized.filter((c) => !c.isPrimaryCategory)
      ),
    [categorized]
  );

  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<'all' | 'current'>('all');
  const [collapsedSections, setCollapsedSections] = useState<
    Record<string, boolean>
  >({});

  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryKind, setNewCategoryKind] =
    useState<NewCategoryKind>('rules');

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
    () =>
      parseVaultDocumentItems(
        activeDoc?.content ?? '',
        activeDoc?.filename ?? ''
      ),
    [activeDoc?.content, activeDoc?.filename]
  );

  useEffect(() => {
    setEditingLine(null);
    setIsAdding(false);
    setAddSection(parsed.sections[0] ?? 'General');

    const shouldCollapseExtra = parsed.items.length > 6;
    const nextCollapsed: Record<string, boolean> = {};
    parsed.sections.forEach((sec, idx) => {
      nextCollapsed[sec] = shouldCollapseExtra && idx > 0;
    });
    setCollapsedSections(nextCollapsed);
  }, [activeDoc?.id, parsed.sections.length]);

  const isGlobalSearchActive =
    searchScope === 'all' && searchQuery.trim().length > 0;
  const globalHits = useMemo(
    () =>
      isGlobalSearchActive
        ? searchAllVaultItems(categorized, searchQuery)
        : [],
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
    const filename = buildNewCategoryFilename(
      newCategoryName,
      newCategoryKind
    );
    if (!filename) return;
    if (!docs.some((d) => d.filename.toLowerCase() === filename)) {
      const starter = buildStarterCategoryContent(
        newCategoryName,
        newCategoryKind
      );
      updateVaultDoc(filename, starter);
    }
    setSelectedDocId(filename);
    setNewCategoryName('');
    setIsCreatingCategory(false);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDoc || activeEntry?.isReadOnly || !newValue.trim()) return;
    const nextContent = addVaultDocumentItem(
      activeDoc.content,
      addSection,
      newKey,
      newValue
    );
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
    const nextContent = updateVaultDocumentItem(
      activeDoc.content,
      lineIndex,
      editKey,
      editValue
    );
    updateVaultDoc(activeDoc.id, nextContent);
    setEditingLine(null);
  };

  const handleRemove = (lineIndex: number) => {
    if (!activeDoc || activeEntry?.isReadOnly) return;
    const nextContent = removeVaultDocumentItem(
      activeDoc.content,
      lineIndex
    );
    updateVaultDoc(activeDoc.id, nextContent);
    if (editingLine === lineIndex) setEditingLine(null);
  };

  const secondaryCount = secondaryFolderBuckets.reduce(
    (sum, bucket) => sum + bucket.entries.length,
    0
  );
  const isSecondarySelected = Boolean(
    activeEntry && !activeEntry.isPrimaryCategory
  );
  const moreFileOptions = useMemo<GlassDropdownOption<string>[]>(() => {
    if (secondaryCount === 0) return [];
    return [
      { value: '', label: `More files (${secondaryCount})…` },
      ...secondaryFolderBuckets.flatMap((bucket) =>
        bucket.entries.map((entry) => ({
          value: entry.doc.id,
          label: `${entry.categoryLabel} (${entry.fileLabel})`,
          group: bucket.folderLabel,
        }))
      ),
    ];
  }, [secondaryCount, secondaryFolderBuckets]);

  return (
    <section className="me2-tools-panel me2-config-prefs">
      <div className="me2-config-panel-head">
        <div>
          <h2 className="me2-config-panel-title">
            Preferences &amp; rules
          </h2>
          <p className="me2-config-panel-desc">
            From your Memory files, including{' '}
            <span className="me2-mono">*_rules.md</span> and{' '}
            <span className="me2-mono">*_preferences.md</span>.
          </p>
        </div>

        <div className="me2-config-panel-actions">
          <button
            type="button"
            className="me2-tools-btn me2-tools-btn--secondary me2-tools-btn--sm"
            onClick={() => setIsCreatingCategory((prev) => !prev)}
          >
            <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
            New category
          </button>
          {activeEntry && !activeEntry.isReadOnly && (
            <button
              type="button"
              className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
              onClick={() => setIsAdding((prev) => !prev)}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add {activeEntry.fileLabel.includes('rule') ? 'rule' : 'entry'}
            </button>
          )}
        </div>
      </div>

      {isCreatingCategory && (
        <form
          onSubmit={handleCreateCategory}
          className="me2-config-inline-form me2-config-inline-form--category"
        >
          <input
            type="text"
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            placeholder="Category name (e.g. Work Email, Study)"
            aria-label="New category name"
            required
            className="me2-tools-input"
          />
          <GlassDropdown
            value={newCategoryKind}
            options={CATEGORY_KIND_OPTIONS}
            onChange={(value) => setNewCategoryKind(value)}
            ariaLabel="New category type"
            menuWidth={236}
          />
          <div className="me2-config-inline-form__actions">
            <button
              type="submit"
              className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
            >
              Create
            </button>
            <button
              type="button"
              className="me2-tools-btn me2-tools-btn--ghost me2-tools-btn--sm"
              onClick={() => setIsCreatingCategory(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="me2-config-prefs__toolbar">
        <div className="me2-config-prefs__cats">
          {primaryDocs.map((entry) => {
            const selected = activeDoc?.id === entry.doc.id;
            return (
              <button
                key={entry.doc.id}
                type="button"
                aria-pressed={selected}
                data-active={selected}
                onClick={() => handleSelectDoc(entry.doc.id)}
                className="me2-config-pill"
              >
                {selected && (
                  <motion.span
                    layoutId="me2-profile-doc-pill"
                    aria-hidden="true"
                    className="me2-config-pill__fill"
                    transition={springOrInstant(
                      prefersReducedMotion,
                      SPRING_LAYOUT
                    )}
                  />
                )}
                <span className="me2-config-pill__label">
                  {entry.categoryLabel}
                </span>
              </button>
            );
          })}
        </div>

        {secondaryCount > 0 && (
          <GlassDropdown
            value={isSecondarySelected ? activeDoc?.id ?? '' : ''}
            options={moreFileOptions}
            onChange={(docId) => {
              if (docId) handleSelectDoc(docId);
            }}
            ariaLabel="Other memory files and folders"
            className="me2-config-prefs__more"
            menuWidth={260}
          />
        )}
      </div>

      <div className="me2-config-prefs__subbar">
        {activeEntry && (
          <div className="me2-config-prefs__path">
            <span className="me2-tools-tag me2-tools-tag--neutral">
              <FolderOpen className="h-3 w-3" aria-hidden="true" />
              <span className="me2-mono">
                {activeEntry.folderLabel} / {activeEntry.fileLabel}
              </span>
            </span>
            {activeEntry.isReadOnly && (
              <span className="me2-tools-tag me2-tools-tag--amber">
                Subfolder · edit in Memory Vault
              </span>
            )}
          </div>
        )}

        <div className="me2-config-prefs__search">
          <div className="me2-config-search">
            <Search
              className="me2-config-search__icon"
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
              className="me2-tools-input"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              setSearchScope((prev) => (prev === 'all' ? 'current' : 'all'))
            }
            data-active={searchScope === 'all'}
            className="me2-config-scope-toggle"
          >
            {searchScope === 'all' ? 'All files' : 'This file'}
          </button>
        </div>
      </div>

      {isAdding && activeEntry && !activeEntry.isReadOnly && (
        <form
          onSubmit={handleAdd}
          className="me2-config-inline-form me2-config-inline-form--pref"
        >
          <input
            type="text"
            list="me2-vault-sections"
            value={addSection}
            onChange={(e) => setAddSection(e.target.value)}
            placeholder="Section (e.g. Core Behavior)"
            aria-label="Section heading"
            className="me2-tools-input"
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
            className="me2-tools-input"
          />
          <input
            type="text"
            value={newValue}
            onChange={(e) => setNewValue(e.target.value)}
            placeholder="Write the rule or preference in plain English…"
            aria-label="Entry detail"
            required
            className="me2-tools-input me2-config-inline-form__wide"
          />
          <div className="me2-config-inline-form__actions me2-config-inline-form__wide">
            <button
              type="submit"
              className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
            >
              Save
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

      <div className="me2-config-prefs__list me2-scroll">
        {isGlobalSearchActive ? (
          <VaultGlobalSearchResults
            hits={globalHits}
            onOpenDoc={handleSelectDoc}
          />
        ) : (
          <>
            {groupedBySection.length === 0 && (
              <p className="me2-config-empty-text">
                {searchQuery.trim()
                  ? 'No matching entries found in this file.'
                  : `No entries saved in ${activeEntry?.fileLabel ?? 'this file'} yet.`}
              </p>
            )}

            {groupedBySection.map(([sectionTitle, sectionItems]) => {
              const isCollapsed =
                !searchQuery.trim() && Boolean(collapsedSections[sectionTitle]);
              return (
                <div key={sectionTitle} className="me2-config-section">
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedSections((prev) => ({
                        ...prev,
                        [sectionTitle]: !prev[sectionTitle],
                      }))
                    }
                    className="me2-config-section__head"
                    aria-expanded={!isCollapsed}
                  >
                    <span className="me2-config-section__title">
                      <motion.span
                        aria-hidden="true"
                        className="me2-config-section__chev"
                        animate={{ rotate: isCollapsed ? -90 : 0 }}
                        transition={springOrInstant(
                          prefersReducedMotion,
                          SPRING_SMOOTH
                        )}
                      >
                        <ChevronDown className="h-3.5 w-3.5" />
                      </motion.span>
                      {sectionTitle}
                    </span>
                    <span className="me2-config-section__count tabular-nums">
                      {sectionItems.length}
                    </span>
                  </button>

                  {!isCollapsed && (
                    <div className="me2-config-section__items">
                      {sectionItems.map((item) => (
                        <div key={item.id} className="me2-config-pref-item">
                          {editingLine === item.lineIndex ? (
                            <div className="me2-config-pref-item__edit">
                              <input
                                type="text"
                                value={editKey}
                                onChange={(e) => setEditKey(e.target.value)}
                                placeholder="Label (optional)"
                                aria-label="Edit entry label"
                                className="me2-tools-input"
                              />
                              <input
                                type="text"
                                value={editValue}
                                onChange={(e) => setEditValue(e.target.value)}
                                aria-label="Edit entry detail"
                                className="me2-tools-input"
                              />
                              <div className="me2-config-pref-item__actions">
                                <button
                                  type="button"
                                  className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
                                  onClick={() => saveEdit(item.lineIndex)}
                                  aria-label="Save entry"
                                >
                                  <Check
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                </button>
                                <button
                                  type="button"
                                  className="me2-tools-btn me2-tools-btn--ghost me2-tools-btn--sm"
                                  onClick={() => setEditingLine(null)}
                                  aria-label="Cancel edit"
                                >
                                  <X
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="me2-config-pref-item__row">
                              <div className="me2-config-pref-item__text">
                                {item.key && (
                                  <span className="me2-config-pref-item__key">
                                    {item.key}:
                                  </span>
                                )}
                                {item.value}
                              </div>
                              {!activeEntry?.isReadOnly && (
                                <div className="me2-config-pref-item__actions">
                                  <button
                                    type="button"
                                    onClick={() => startEdit(item)}
                                    className="me2-config-icon-btn"
                                    aria-label={`Edit ${item.key || item.value}`}
                                  >
                                    <Pencil
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleRemove(item.lineIndex)
                                    }
                                    className="me2-config-icon-btn me2-config-icon-btn--danger"
                                    aria-label={`Remove ${item.key || item.value}`}
                                  >
                                    <Trash2
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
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
    </section>
  );
};
