import React, { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Brain, Plus } from 'lucide-react';
import { springOrInstant, SPRING_LAYOUT } from '../../lib/motion';
import { SearchInput } from '../../components/ui/SearchInput';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { MemoryTier } from '../../types/memory';
import type { MemoryTab } from '../../types/navigation';
import '../../styles/workspaceToolsTheme.css';
import './memoryTheme.css';
import { MemoryCuriosityPanel } from './MemoryCuriosityPanel';
import { MemoryItemRow } from './MemoryItemRow';
import { MemoryVaultEditor } from './MemoryVaultEditor';

const TIER_FILTERS: { id: 'all' | MemoryTier; label: string }[] = [
  { id: 'all', label: 'All memories' },
  { id: 'preference', label: 'Preferences & Rules' },
  { id: 'account', label: 'Accounts & Paths' },
  { id: 'fact', label: 'Saved Facts' },
];

const MEMORY_TABS: { id: MemoryTab; label: string }[] = [
  { id: 'entries', label: 'Preferences & Facts' },
  { id: 'vault', label: 'Knowledge Vault (.md)' },
  { id: 'curiosity', label: 'Curiosity Q&A' },
];

export const MemoryVaultView: React.FC = () => {
  const {
    memories,
    addMemory,
    deleteMemory,
    memoryTab,
    setMemoryTab,
    vaultDocs,
    updateVaultDoc,
    curiosityQuestions,
    answerCuriosityQuestion,
  } = useWorkspace();

  const [tierFilter, setTierFilter] = useState<'all' | MemoryTier>('all');
  const [search, setSearch] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  const [newTier, setNewTier] = useState<MemoryTier>('preference');
  const [newTitle, setNewTitle] = useState('');
  const [newDetail, setNewDetail] = useState('');

  const visible = memories.filter((item) => {
    const matchesTier = tierFilter === 'all' || item.tier === tierFilter;
    const matchesSearch =
      !search.trim() ||
      item.title.toLowerCase().includes(search.toLowerCase()) ||
      item.detail.toLowerCase().includes(search.toLowerCase());
    return matchesTier && matchesSearch;
  });

  const tabCounts: Record<MemoryTab, number> = {
    entries: memories.length,
    vault: vaultDocs.length,
    curiosity: curiosityQuestions.length,
  };

  const tierCount = (id: 'all' | MemoryTier) =>
    id === 'all'
      ? memories.length
      : memories.filter((item) => item.tier === id).length;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDetail.trim()) return;
    addMemory(newTier, newTitle, newDetail);
    setNewTitle('');
    setNewDetail('');
    setShowAddForm(false);
  };

  return (
    <section className="me2-tools-page me2-memory-page me2-scroll flex h-full min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="me2-tools-page__inner">
        <header className="me2-tools-header me2-animate-stagger">
          <div className="me2-tools-header__lead">
            <span className="me2-tools-mark" aria-hidden="true">
              <Brain className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="me2-tools-title">Memory Vault</h1>
              <p className="me2-tools-subtitle">
                Preferences, Markdown notes, and quick answers Me2 remembers so
                you never repeat yourself.
              </p>
            </div>
          </div>
          <div className="me2-tools-header__actions">
            <span className="me2-tools-chip me2-tools-chip--neutral">
              {memories.length} memories
            </span>
            {memoryTab === 'entries' && (
              <button
                type="button"
                className="me2-tools-btn me2-tools-btn--primary"
                aria-expanded={showAddForm}
                onClick={() => setShowAddForm((prev) => !prev)}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add rule or fact
              </button>
            )}
          </div>
        </header>

        <nav
          aria-label="Memory vault sections"
          className="me2-tools-tabs"
        >
          {MEMORY_TABS.map((tab) => {
            const active = memoryTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-active={active}
                aria-pressed={active}
                onClick={() => setMemoryTab(tab.id)}
                className="me2-tools-tab"
              >
                {active && (
                  <motion.span
                    layoutId="me2-memory-tab-pill"
                    aria-hidden="true"
                    className="me2-tools-tab__pill"
                    transition={springOrInstant(
                      prefersReducedMotion,
                      SPRING_LAYOUT
                    )}
                  />
                )}
                <span className="me2-tools-tab__label">
                  {tab.label}
                  <span className="me2-tools-tab__count">
                    {tabCounts[tab.id]}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>

        {memoryTab === 'entries' && (
          <>
            {showAddForm && (
              <form
                onSubmit={handleSave}
                className="me2-tools-panel me2-memory-form me2-animate-stagger"
              >
                <div className="me2-memory-form__head">
                  <div>
                    <h2 className="me2-tools-panel__title">
                      Teach Me2 something new
                    </h2>
                    <p className="me2-tools-panel__desc">
                      Saved rules and facts apply in every future chat.
                    </p>
                  </div>
                  <select
                    aria-label="Memory category"
                    value={newTier}
                    onChange={(e) => setNewTier(e.target.value as MemoryTier)}
                    className="me2-tools-select me2-memory-form__tier"
                  >
                    <option value="preference">Preference &amp; Rule</option>
                    <option value="account">Account &amp; Path</option>
                    <option value="fact">Saved Fact</option>
                  </select>
                </div>
                <div className="me2-memory-form__fields">
                  <div>
                    <label htmlFor="memory-title" className="me2-tools-label">
                      Rule or fact
                    </label>
                    <input
                      id="memory-title"
                      type="text"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="e.g., Always format meeting summaries as 3 bullet points"
                      className="me2-tools-input"
                    />
                  </div>
                  <div>
                    <label htmlFor="memory-detail" className="me2-tools-label">
                      Extra context
                    </label>
                    <textarea
                      id="memory-detail"
                      rows={2}
                      value={newDetail}
                      onChange={(e) => setNewDetail(e.target.value)}
                      placeholder="When should Me2 apply this, and how?"
                      className="me2-tools-textarea"
                    />
                  </div>
                </div>
                <div className="me2-memory-form__actions">
                  <button
                    type="button"
                    className="me2-tools-btn me2-tools-btn--ghost me2-tools-btn--sm"
                    onClick={() => setShowAddForm(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
                    disabled={!newTitle.trim() || !newDetail.trim()}
                  >
                    Save to memory
                  </button>
                </div>
              </form>
            )}

            <div className="me2-memory-toolbar">
              <div
                className="me2-tools-tabs"
                role="group"
                aria-label="Filter memories by category"
              >
                {TIER_FILTERS.map((tab) => {
                  const active = tierFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      data-active={active}
                      aria-pressed={active}
                      onClick={() => setTierFilter(tab.id)}
                      className="me2-tools-tab"
                    >
                      {active && (
                        <motion.span
                          layoutId="me2-memory-filter-pill"
                          aria-hidden="true"
                          className="me2-tools-tab__pill"
                          transition={springOrInstant(
                            prefersReducedMotion,
                            SPRING_LAYOUT
                          )}
                        />
                      )}
                      <span className="me2-tools-tab__label">
                        {tab.label}
                        <span className="me2-tools-tab__count">
                          {tierCount(tab.id)}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder="Filter memories..."
                className="me2-tools-search me2-memory-toolbar__search"
                ariaLabel="Filter memories"
              />
            </div>

            <div className="me2-memory-list-meta" aria-live="polite">
              Showing {visible.length} of {memories.length} memories
            </div>

            {visible.length === 0 ? (
              <div className="me2-tools-empty">
                <span className="me2-tools-empty__icon" aria-hidden="true">
                  <Brain className="h-4 w-4" />
                </span>
                <p className="me2-tools-empty__title">
                  No matching memories
                </p>
                <p className="me2-tools-empty__desc">
                  Try a different filter or clear the search to see everything
                  Me2 remembers.
                </p>
              </div>
            ) : (
              <div className="me2-memory-list">
                {visible.map((entry) => (
                  <MemoryItemRow
                    key={entry.id}
                    entry={entry}
                    onDelete={deleteMemory}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {memoryTab === 'vault' && (
          <MemoryVaultEditor
            vaultDocs={vaultDocs}
            onSaveDoc={updateVaultDoc}
          />
        )}

        {memoryTab === 'curiosity' && (
          <MemoryCuriosityPanel
            questions={curiosityQuestions}
            onAnswer={answerCuriosityQuestion}
          />
        )}
      </div>
    </section>
  );
};
