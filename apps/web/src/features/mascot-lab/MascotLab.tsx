import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check, Moon, Save, Sun, Users } from 'lucide-react';
import { fetchHelpersCatalog } from '../../api/helpers';
import { fetchMascotsConfig, saveMascotsConfig } from '../../api/mascots';
import {
  buildAgentCustomDesignId,
  findKnownFrontendHelperId,
  findMatchingStarterPreset,
  pickRandomMascotTraits,
  resolveAgentMascotDesign,
  resolveDefaultAgentLook,
} from '../../components/mascot/mascotPresets';
import { Button } from '../../components/ui/Button';
import { Me2Emblem } from '../../components/ui/Me2Emblem';
import { HELPER_MAP, SPECIALIST_HELPERS } from '../../data/helpers';
import { INITIAL_APP_CONFIG } from '../../data/mockConfig';
import { springOrInstant, SPRING_SMOOTH, SPRING_SNAPPY } from '../../lib/motion';
import { ROUTE_THEMES, routeThemeStyle } from '../../lib/routeThemes';
import {
  loadStoredAgentAppearance,
  saveStoredAgentAppearance,
} from '../../state/appearance/appearanceStorage';
import { useThemeMode } from '../../state/appearance/ThemeContext';
import type {
  MascotBodyShape,
  MascotDesign,
  MascotEyeStyle,
} from '../../types/agent';
import {
  AgentSelectionPanel,
  type BackendAgentRow,
} from './AgentSelectionPanel';
import { MascotDesignerPanel } from './MascotDesignerPanel';
import { MascotReviewPanel } from './MascotReviewPanel';

type LabStep = 1 | 2 | 3;

interface AgentLookDraft {
  shape: MascotBodyShape;
  color: string;
  eyes: MascotEyeStyle;
}

const STEPS: { id: LabStep; code: string; label: string }[] = [
  { id: 1, code: '01', label: 'Agent' },
  { id: 2, code: '02', label: 'Customize' },
  { id: 3, code: '03', label: 'Finish' },
];

function formatAgentRow(
  identifier: string,
  displayName: string,
  enabled: boolean
): BackendAgentRow {
  const cleanId = identifier.toLowerCase();
  const knownHelper = findKnownFrontendHelperId(cleanId);
  const helper = knownHelper ? HELPER_MAP[knownHelper] : undefined;

  return {
    identifier: cleanId,
    displayName: displayName.trim() || (helper ? helper.name : cleanId),
    handle: cleanId === 'manager' ? '@me2' : `@${cleanId}`,
    enabled,
  };
}

function fallbackAgentRows(): BackendAgentRow[] {
  return SPECIALIST_HELPERS.map((h) => ({
    identifier: h.id === 'auto' ? 'manager' : h.id,
    displayName: h.name,
    handle: h.handle,
    enabled: h.enabled,
  }));
}

function sortBackendAgents(rows: BackendAgentRow[]): BackendAgentRow[] {
  return [...rows].sort((a, b) => {
    if (a.identifier === 'manager') return -1;
    if (b.identifier === 'manager') return 1;
    return a.identifier.localeCompare(b.identifier);
  });
}

function isAgentDefaultLook(agentId: string, draft: AgentLookDraft): boolean {
  const defaults = resolveDefaultAgentLook(agentId);
  return (
    draft.shape === defaults.shape &&
    draft.color.toUpperCase() === defaults.color.toUpperCase() &&
    draft.eyes === defaults.eyes
  );
}

export function MascotLab() {
  const [step, setStep] = useState<LabStep>(1);
  const [stepDirection, setStepDirection] = useState<'forward' | 'back'>('forward');
  const [randomPulseKey, setRandomPulseKey] = useState(0);

  const [agents, setAgents] = useState<BackendAgentRow[]>(() =>
    sortBackendAgents(fallbackAgentRows())
  );
  const [isLoadingAgents, setIsLoadingAgents] = useState(true);
  const [selectedAgentId, setSelectedAgentId] = useState<string>('manager');

  const [customDesigns, setCustomDesigns] = useState<MascotDesign[]>(() =>
    loadStoredAgentAppearance(INITIAL_APP_CONFIG.agentAppearance).mascotDesigns
  );
  const [assignments, setAssignments] = useState<Record<string, string>>(() =>
    loadStoredAgentAppearance(INITIAL_APP_CONFIG.agentAppearance).agentAssignments
  );

  // Per-agent drafts preserved when switching between steps or agents
  const [draftsByAgent, setDraftsByAgent] = useState<Record<string, AgentLookDraft>>({});

  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const hasUserMutatedRef = useRef(false);
  const saveLockRef = useRef(false);

  useEffect(() => {
    let active = true;

    const loadCatalogAndMascots = async () => {
      setIsLoadingAgents(true);
      try {
        const catalog = await fetchHelpersCatalog();
        if (!active) return;
        const rows = sortBackendAgents(
          catalog.helpers.map((ag) =>
            formatAgentRow(ag.identifier, ag.display_name, ag.enabled)
          )
        );
        setAgents(rows);
        if (rows.length > 0 && !rows.some((r) => r.identifier === selectedAgentId)) {
          setSelectedAgentId(rows[0].identifier);
        }
      } catch {
        if (!active) return;
        setAgents(sortBackendAgents(fallbackAgentRows()));
      } finally {
        if (active) setIsLoadingAgents(false);
      }

      try {
        const saved = await fetchMascotsConfig();
        if (!active || hasUserMutatedRef.current) return;
        setCustomDesigns(saved.designs);
        setAssignments(saved.assignments);
        const current = loadStoredAgentAppearance(INITIAL_APP_CONFIG.agentAppearance);
        saveStoredAgentAppearance({
          ...current,
          mascotDesigns: saved.designs,
          agentAssignments: saved.assignments,
        });
        setErrorMessage(null);
      } catch {
        // Fallback silently to local browser state when offline.
      }
    };

    void loadCatalogAndMascots();
    return () => {
      active = false;
    };
  }, []);

  const selectedAgent = useMemo(
    () =>
      agents.find((a) => a.identifier === selectedAgentId) ??
      agents[0] ?? {
        identifier: 'manager',
        displayName: 'Boss',
        handle: '@me2',
        enabled: true,
      },
    [agents, selectedAgentId]
  );

  const committedLook = useMemo<AgentLookDraft>(() => {
    const resolved = resolveAgentMascotDesign(
      { mascotDesigns: customDesigns, agentAssignments: assignments },
      selectedAgent.identifier
    );
    return {
      shape: resolved.shape,
      color: resolved.color,
      eyes: resolved.eyes,
    };
  }, [customDesigns, assignments, selectedAgent.identifier]);

  const currentDraft = draftsByAgent[selectedAgent.identifier] ?? committedLook;

  const isDirty =
    currentDraft.shape !== committedLook.shape ||
    currentDraft.color.toUpperCase() !== committedLook.color.toUpperCase() ||
    currentDraft.eyes !== committedLook.eyes;

  const updateCurrentDraft = (patch: Partial<AgentLookDraft>) => {
    setDraftsByAgent((prev) => {
      const base = prev[selectedAgent.identifier] ?? committedLook;
      return {
        ...prev,
        [selectedAgent.identifier]: { ...base, ...patch },
      };
    });
    setErrorMessage(null);
  };

  const clearDraftForAgent = (agentId: string) => {
    setDraftsByAgent((prev) => {
      if (!(agentId in prev)) return prev;
      const next = { ...prev };
      delete next[agentId];
      return next;
    });
  };

  const syncAppearanceCache = (
    nextDesigns: MascotDesign[],
    nextAssignments: Record<string, string>
  ) => {
    const current = loadStoredAgentAppearance(INITIAL_APP_CONFIG.agentAppearance);
    saveStoredAgentAppearance({
      ...current,
      mascotDesigns: nextDesigns,
      agentAssignments: nextAssignments,
    });
  };

  const commitMascotsToBackend = async (
    nextDesigns: MascotDesign[],
    nextAssignments: Record<string, string>
  ): Promise<boolean> => {
    if (saveLockRef.current) return false;
    saveLockRef.current = true;
    hasUserMutatedRef.current = true;
    setIsSaving(true);
    setErrorMessage(null);

    try {
      const saved = await saveMascotsConfig({
        designs: nextDesigns,
        assignments: nextAssignments,
      });
      setCustomDesigns(saved.designs);
      setAssignments(saved.assignments);
      syncAppearanceCache(saved.designs, saved.assignments);
      return true;
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? `Could not save changes: ${err.message}`
          : 'Could not save changes to the server.'
      );
      return false;
    } finally {
      saveLockRef.current = false;
      setIsSaving(false);
    }
  };

  const buildPayloadForAgentLook = (
    agent: BackendAgentRow,
    draft: AgentLookDraft
  ): { designs: MascotDesign[]; assignments: Record<string, string> } => {
    const agentCustomId = buildAgentCustomDesignId(agent.identifier);
    const prevAssignedId = assignments[agent.identifier];

    // Remove this agent's dedicated custom design unless another agent also references it.
    const pruneUnusedAgentDesign = (list: MascotDesign[], nextMap: Record<string, string>) => {
      const referenced = new Set(Object.values(nextMap));
      return list.filter(
        (d) =>
          (d.id !== agentCustomId && d.id !== prevAssignedId) || referenced.has(d.id)
      );
    };

    if (isAgentDefaultLook(agent.identifier, draft)) {
      const nextAssignments = { ...assignments };
      delete nextAssignments[agent.identifier];
      return {
        designs: pruneUnusedAgentDesign(customDesigns, nextAssignments),
        assignments: nextAssignments,
      };
    }

    const matchingStarter = findMatchingStarterPreset(
      draft.shape,
      draft.color,
      draft.eyes
    );
    if (matchingStarter) {
      const nextAssignments = {
        ...assignments,
        [agent.identifier]: matchingStarter.id,
      };
      return {
        designs: pruneUnusedAgentDesign(customDesigns, nextAssignments),
        assignments: nextAssignments,
      };
    }

    const customEntry: MascotDesign = {
      id: agentCustomId,
      name: agent.displayName,
      shape: draft.shape,
      color: draft.color.toUpperCase(),
      eyes: draft.eyes,
    };
    const nextAssignments = {
      ...assignments,
      [agent.identifier]: agentCustomId,
    };
    const filtered = customDesigns.filter((d) => d.id !== agentCustomId);
    const nextDesigns = pruneUnusedAgentDesign([...filtered, customEntry], nextAssignments);

    return {
      designs: nextDesigns,
      assignments: nextAssignments,
    };
  };

  const saveAgentLook = async (advanceToStep?: LabStep) => {
    if (!isDirty) {
      if (advanceToStep) goToStep(advanceToStep);
      return;
    }
    const payload = buildPayloadForAgentLook(selectedAgent, currentDraft);
    const ok = await commitMascotsToBackend(payload.designs, payload.assignments);
    if (ok) {
      clearDraftForAgent(selectedAgent.identifier);
      if (advanceToStep) goToStep(advanceToStep);
    }
  };

  const handleResetAgent = async (agentId: string) => {
    clearDraftForAgent(agentId);
    if (!(agentId in assignments)) return;

    const nextAssignments = { ...assignments };
    const removedId = nextAssignments[agentId];
    delete nextAssignments[agentId];
    const referenced = new Set(Object.values(nextAssignments));
    const agentCustomId = buildAgentCustomDesignId(agentId);
    const nextDesigns = customDesigns.filter(
      (d) => (d.id !== agentCustomId && d.id !== removedId) || referenced.has(d.id)
    );
    await commitMascotsToBackend(nextDesigns, nextAssignments);
  };

  const goToStep = (nextStep: LabStep) => {
    if (nextStep === step) return;
    setStepDirection(nextStep > step ? 'forward' : 'back');
    setStep(nextStep);
  };

  const { resolvedTheme, setThemePreference } = useThemeMode();
  const prefersReducedMotion = useReducedMotion();
  const labThemeStyle = routeThemeStyle(ROUTE_THEMES.home, resolvedTheme);

  const handleRandomize = () => {
    const picked = pickRandomMascotTraits(currentDraft);
    updateCurrentDraft({
      shape: picked.shape,
      color: picked.color,
      eyes: picked.eyes,
    });
    setRandomPulseKey((k) => k + 1);
  };

  return (
    <div
      className="me2-route-root me2-scroll flex min-h-dvh flex-col text-ink lg:h-dvh lg:overflow-hidden"
      style={labThemeStyle}
    >
      <header className="shrink-0 border-b border-line bg-surface-inset backdrop-blur-xl">
        <div className="flex h-14 w-full flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
          <a
            href="/"
            className="flex items-center gap-2 text-sm font-semibold text-ink hover:opacity-90"
          >
            <Me2Emblem variant="mark" className="h-6 w-6" />
            <span>Mascot Lab</span>
          </a>

          {/* Centered Pill Stepper Bar inside Header */}
          <nav
            aria-label="Mascot studio steps"
            className="flex items-center justify-center"
          >
            <div className="me2-inset-highlight inline-flex items-center rounded-full border border-line bg-surface-card p-1">
              {STEPS.map((item, idx) => {
                const isActive = step === item.id;
                const isDone = step > item.id;
                return (
                  <Fragment key={item.id}>
                    {idx > 0 && (
                      <span
                        className={`mx-1 h-px w-4 transition-colors sm:w-8 ${
                          step >= item.id
                            ? 'bg-[var(--route-accent)]/60'
                            : 'bg-line'
                        }`}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => goToStep(item.id)}
                      aria-current={isActive ? 'step' : undefined}
                      className={`me2-pressable inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-xs font-medium cursor-pointer ${
                        isActive
                          ? 'me2-inset-highlight bg-[var(--route-accent)] text-white'
                          : isDone
                            ? 'text-ink-secondary hover:bg-surface-muted'
                            : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
                      }`}
                    >
                      {isDone ? (
                        <Check className="h-3 w-3 text-emerald-ink" aria-hidden="true" />
                      ) : isActive ? (
                        <span className="h-1.5 w-1.5 rounded-full bg-white" />
                      ) : null}
                      <span>
                        {item.code} {item.label}
                      </span>
                    </button>
                  </Fragment>
                );
              })}
            </div>
          </nav>

          <div className="flex items-center gap-2">
            <motion.button
              type="button"
              onClick={(event) =>
                setThemePreference(
                  resolvedTheme === 'light' ? 'dark' : 'light',
                  event.currentTarget
                )
              }
              aria-label={`Switch to ${resolvedTheme === 'light' ? 'dark' : 'light'} mode`}
              title={`Switch to ${resolvedTheme === 'light' ? 'dark' : 'light'} mode`}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
              transition={springOrInstant(prefersReducedMotion, SPRING_SNAPPY)}
              className="me2-inset-highlight relative inline-flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border border-line bg-surface text-ink-secondary hover:border-line-strong hover:bg-surface-muted hover:text-ink cursor-pointer"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={resolvedTheme}
                  initial={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, scale: 0.4, rotate: -90 }
                  }
                  animate={{ opacity: 1, scale: 1, rotate: 0 }}
                  exit={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, scale: 0.4, rotate: 90 }
                  }
                  transition={springOrInstant(prefersReducedMotion, SPRING_SMOOTH)}
                  className="inline-flex"
                >
                  {resolvedTheme === 'light' ? (
                    <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </motion.span>
              </AnimatePresence>
            </motion.button>

            <a
              href="/"
              className="me2-pressable me2-inset-highlight inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink hover:border-line-strong hover:bg-surface-muted"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Workspace
            </a>
          </div>
        </div>
      </header>

      <main className="flex w-full flex-1 min-h-0 flex-col px-4 py-4 sm:px-6">
        {errorMessage && (
          <div
            role="alert"
            className="mb-3 shrink-0 rounded-xl border border-rose-border bg-rose-soft px-3.5 py-2.5 text-xs text-rose-ink"
          >
            {errorMessage}
          </div>
        )}

        {/* Full-Space Modern Wizard Dialog Box */}
        <section className="me2-wizard-dialog flex flex-1 min-h-0 flex-col overflow-hidden rounded-2xl">
          <div
            key={step}
            className={`flex flex-1 min-h-0 flex-col p-5 sm:p-6 ${
              stepDirection === 'forward' ? 'me2-step-forward' : 'me2-step-back'
            }`}
          >
            {step === 1 && (
              <AgentSelectionPanel
                agents={agents}
                selectedAgentId={selectedAgent.identifier}
                customDesigns={customDesigns}
                assignments={assignments}
                isLoadingAgents={isLoadingAgents}
                isSaving={isSaving}
                onSelectAgent={setSelectedAgentId}
                onCustomizeAgent={(agentId) => {
                  setSelectedAgentId(agentId);
                  goToStep(2);
                }}
                onResetAgent={(agentId) => void handleResetAgent(agentId)}
              />
            )}

            {step === 2 && (
              <MascotDesignerPanel
                agent={selectedAgent}
                draftShape={currentDraft.shape}
                draftColor={currentDraft.color}
                draftEyes={currentDraft.eyes}
                isDirty={isDirty}
                isCustomized={selectedAgent.identifier in assignments}
                isSaving={isSaving}
                randomPulseKey={randomPulseKey}
                onRandomize={handleRandomize}
                onApplyStarterPreset={(preset) =>
                  updateCurrentDraft({
                    shape: preset.shape,
                    color: preset.color,
                    eyes: preset.eyes,
                  })
                }
                onChangeShape={(shape) => updateCurrentDraft({ shape })}
                onChangeColor={(color) => updateCurrentDraft({ color })}
                onChangeEyes={(eyes) => updateCurrentDraft({ eyes })}
                onResetToDefault={() => void handleResetAgent(selectedAgent.identifier)}
              />
            )}

            {step === 3 && (
              <MascotReviewPanel
                agents={agents}
                customDesigns={customDesigns}
                assignments={assignments}
              />
            )}
          </div>

          {/* Dialog Footer Bar */}
          <footer className="flex shrink-0 items-center justify-between border-t border-line-subtle bg-surface-inset px-5 py-3.5 sm:px-6">
            <div>
              {step > 1 ? (
                <Button
                  variant="ghost"
                  size="md"
                  disabled={isSaving}
                  onClick={() => goToStep((step - 1) as LabStep)}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Back
                </Button>
              ) : (
                <span className="font-mono text-xs text-ink-faint">
                  {selectedAgent.displayName} ({selectedAgent.handle})
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              <span className="font-mono text-xs text-ink-muted">
                Step {step} of 3
              </span>

              {step === 1 && (
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => goToStep(2)}
                >
                  Customize Look
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}

              {step === 2 && (
                <>
                  {isDirty && (
                    <Button
                      variant="secondary"
                      size="md"
                      disabled={isSaving}
                      onClick={() => void saveAgentLook()}
                    >
                      <Save className="h-4 w-4" aria-hidden="true" />
                      {isSaving ? 'Saving…' : 'Save'}
                    </Button>
                  )}
                  <Button
                    variant="primary"
                    size="md"
                    disabled={isSaving}
                    onClick={() => void saveAgentLook(3)}
                  >
                    {isDirty ? (isSaving ? 'Saving…' : 'Save & Finish') : 'Review Lineup'}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </>
              )}

              {step === 3 && (
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => goToStep(1)}
                >
                  <Users className="h-4 w-4" aria-hidden="true" />
                  Update Another Agent
                </Button>
              )}
            </div>
          </footer>
        </section>
      </main>
    </div>
  );
}
