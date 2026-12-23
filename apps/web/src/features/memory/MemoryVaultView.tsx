import React, { useEffect, useState } from 'react';
import { Check, FileCode2, Plus, Save } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { SearchInput } from '../../components/ui/SearchInput';
import { MascotCharacter } from '../../components/mascot/MascotCharacter';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { MemoryTier } from '../../types/memory';
import type { MemoryTab } from '../../types/navigation';
import { MemoryItemRow } from './MemoryItemRow';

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

  const [newTier, setNewTier] = useState<MemoryTier>('preference');
  const [newTitle, setNewTitle] = useState('');
  const [newDetail, setNewDetail] = useState('');

  const [activeDocId, setActiveDocId] = useState(vaultDocs[0]?.id ?? '');
  const activeDoc = vaultDocs.find((d) => d.id === activeDocId) ?? vaultDocs[0];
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
    const found = vaultDocs.find((d) => d.id === id);
    setDocDraft(found?.content ?? '');
  };

  const visible = memories.filter((item) => {
    const matchesTier = tierFilter === 'all' || item.tier === tierFilter;
    const matchesSearch =
      !search.trim() ||
      item.title.toLowerCase().includes(search.toLowerCase()) ||
      item.detail.toLowerCase().includes(search.toLowerCase());
    return matchesTier && matchesSearch;
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDetail.trim()) return;
    addMemory(newTier, newTitle, newDetail);
    setNewTitle('');
    setNewDetail('');
    setShowAddForm(false);
  };

  return (
    <section className="me2-scroll flex-1 overflow-y-auto bg-[#161616] px-3 py-3 sm:px-4 lg:px-4 lg:py-4">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#F5F5F5] sm:text-2xl">
              Memory & Knowledge Vault
            </h1>
            <p className="mt-1 text-sm text-[#C4C4C4]">
              Preferences, Markdown vault notes, and quick Curiosity questions Me2 uses to stay helpful.
            </p>
          </div>
 {memoryTab === 'entries' && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setShowAddForm((prev) => !prev)}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add rule or fact
            </Button>
          )}
        </header>

        <nav
          aria-label="Memory vault sections"
          className="mt-5 flex flex-wrap gap-1.5 border-b border-[#333333] pb-3"
        >
 {MEMORY_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMemoryTab(tab.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                memoryTab === tab.id
                  ? 'bg-[var(--route-accent)] text-white'
                  : 'border border-[#333333] bg-[#181818] text-[#C4C4C4] hover:text-[#F5F5F5]'
              }`}
            >
 {tab.label}
            </button>
          ))}
        </nav>

 {memoryTab === 'entries' && (
          <>
 {showAddForm && (
              <Card className="mt-5 bg-[#181818]">
                <form onSubmit={handleSave} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-[#F5F5F5]">
                      Teach Me2 something new
                    </h2>
                    <select
                      aria-label="Memory category"
                      value={newTier}
                      onChange={(e) => setNewTier(e.target.value as MemoryTier)}
                      className="h-8 rounded-xl border border-[#333333] bg-[#161616] px-2.5 text-xs font-medium text-[#F5F5F5]"
                    >
                      <option value="preference">Preference & Rule</option>
                      <option value="account">Account & Path</option>
                      <option value="fact">Saved Fact</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Short rule or fact (e.g., Always format meeting summaries as 3 bullet points)"
                    className="h-9 w-full rounded-xl border border-[#333333] bg-[#161616] px-3 text-sm text-[#F5F5F5] placeholder-[#A2A2A2] focus:border-[#555555] focus:bg-[#181818] focus:outline-none"
                  />
                  <textarea
                    rows={2}
                    value={newDetail}
                    onChange={(e) => setNewDetail(e.target.value)}
                    placeholder="Extra context for when Me2 should apply this..."
                    className="w-full rounded-xl border border-[#333333] bg-[#161616] p-3 text-sm text-[#F5F5F5] placeholder-[#A2A2A2] focus:border-[#555555] focus:bg-[#181818] focus:outline-none"
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowAddForm(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={!newTitle.trim() || !newDetail.trim()}
                    >
                      Save to Memory
                    </Button>
                  </div>
                </form>
              </Card>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
 {TIER_FILTERS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTierFilter(tab.id)}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      tierFilter === tab.id
                        ? 'bg-[var(--route-accent)] text-white'
                        : 'border border-[#333333] bg-[#181818] text-[#C4C4C4] hover:text-[#F5F5F5]'
                    }`}
                  >
 {tab.label}
                  </button>
                ))}
              </div>

              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder="Filter memories..."
                className="w-full sm:w-64"
                ariaLabel="Filter memories"
              />
            </div>

            <div className="mt-4 space-y-2.5">
 {visible.length === 0 ? (
                <Card className="text-center text-sm text-[#C4C4C4]">
                  No matching memories found. Add a preference or clear your search filter.
                </Card>
              ) : (
                visible.map((entry) => (
                  <MemoryItemRow
                    key={entry.id}
                    entry={entry}
                    onDelete={deleteMemory}
                  />
                ))
              )}
            </div>
          </>
        )}

 {memoryTab === 'vault' && (
          <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="space-y-2">
 {vaultDocs.map((doc) => {
                const selected = doc.id === activeDoc?.id;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => handleSelectDoc(doc.id)}
                    className={`w-full rounded-2xl border p-3.5 text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-[var(--route-accent)] bg-[#181818] shadow-sm'
                        : 'border-[#333333] bg-[#1D1D1D] hover:bg-[#181818]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F5F5F5]">
                        <FileCode2 className="h-3.5 w-3.5 text-[#C4C4C4]" aria-hidden="true" />
 {doc.title}
                      </span>
                      <span className="font-mono text-[14px] text-[#A2A2A2]">
 {doc.filename}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#C4C4C4]">{doc.description}</p>
                  </button>
                );
              })}
            </div>

 {activeDoc && (
              <Card className="lg:col-span-2 bg-[#181818]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-[#F5F5F5]">
 {activeDoc.title}
                    </h2>
                    <span className="font-mono text-[14px] text-[#A2A2A2]">
                      Memory/{activeDoc.filename} · {activeDoc.updatedAt}
                    </span>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => updateVaultDoc(activeDoc.id, docDraft)}
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    Save note
                  </Button>
                </div>

                <textarea
                  rows={11}
                  value={docDraft}
                  onChange={(e) => setDocDraft(e.target.value)}
                  aria-label={`Edit ${activeDoc.filename}`}
                  className="mt-3 w-full rounded-xl border border-[#333333] bg-[#161616] p-3.5 font-mono text-xs leading-relaxed text-[#F5F5F5] focus:border-[#555555] focus:bg-[#181818] focus:outline-none"
                />
              </Card>
            )}
          </div>
        )}

 {memoryTab === 'curiosity' && (
          <div className="mt-5 space-y-3.5">
 {curiosityQuestions.map((item) => (
              <Card key={item.id} className="bg-[#181818]">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1C1C1C]">
                    <MascotCharacter variant="circle" color="#83B51A" className="h-6 w-6" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold text-[#F5F5F5]">
 {item.question}
                      </h2>
 {item.answeredValue && (
                        <Badge tone="emerald">
                          <Check className="h-3 w-3" aria-hidden="true" />
                          Saved: {item.answeredValue}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#C4C4C4]">{item.context}</p>

                    <div className="mt-3 flex flex-wrap gap-2">
 {item.suggestions.map((option) => (
                        <button
                          key={option}
                          type="button"
                          onClick={() => answerCuriosityQuestion(item.id, option)}
                          className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                            item.answeredValue === option
                              ? 'border-[var(--route-accent)] bg-[var(--route-accent)] text-white'
                              : 'border-[#333333] bg-[#161616] text-[#F5F5F5] hover:border-[#4A4A4A] hover:bg-[#181818]'
                          }`}
                        >
 {option}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
