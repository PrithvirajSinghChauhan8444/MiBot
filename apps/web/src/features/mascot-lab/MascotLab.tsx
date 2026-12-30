import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check, Moon, Save, Sun, Users } from 'lucide-react';
import { fetchHelpersCatalog, renameAgent } from '../../api/helpers';
import { fetchMascotsConfig, saveMascotsConfig } from '../../api/mascots';
import {
  buildAgentCustomDesignId,
  findKnownFrontendHelperId,
  findMatchingStarterPreset,
  pickRandomMascotTraits,
  resolveAgentMascotDesign,
  resolveDefaultAgentLook,
} from '../../components/mascot/mascotPresets';
import { Me2Emblem } from '../../components/ui/Me2Emblem';
import { HELPER_MAP, SPECIALIST_HELPERS } from '../../data/helpers';
import { INITIAL_APP_CONFIG } from '../../data/mockConfig';
import {
  springOrInstant,
  SPRING_LAYOUT,
  SPRING_SMOOTH,
  SPRING_SNAPPY,
} from '../../lib/motion';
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
import './mascotLabTheme.css';

type LabStep = 1 | 2 | 3;

interface AgentLookDraft {
  shape: MascotBodyShape;
  color: string;
  eyes: MascotEyeStyle;
}

const STEPS: { id: LabStep; code: string; label: string }[] = [
  { id: 1, code: '1', label: 'Agents' },
  { id: 2, code: '2', label: 'Customize' },
  { id: 3, code: '3', label: 'Lineup' },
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

  const goToStep = (nextStep: LabStep) => {
    if (nextStep === step) return;
    setStepDirection(nextStep > step ? 'forward' : 'back');
    setStep(nextStep);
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

  const handleRenameAgent = async (
    agentId: string,
    nextName: string
  ): Promise<boolean> => {
    const trimmed = nextName.trim();
    if (!trimmed) {
      setErrorMessage('Agent name cannot be empty.');
      return false;
    }
    try {
      const saved = await renameAgent(agentId, trimmed);
      setAgents((prev) =>
        sortBackendAgents(
          prev.map((agent) =>
            agent.identifier === agentId
              ? { ...agent, displayName: saved.display_name || trimmed }
              : agent
          )
        )
      );
      setErrorMessage(null);
      return true;
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? `Could not rename agent: ${err.message}`
          : 'Could not rename agent.'
      );
      return false;
    }
  };

  const { resolvedTheme, setThemePreference } = useThemeMode();
  const prefersReducedMotion = useReducedMotion();

  const handleRandomize = () => {
    const picked = pickRandomMascotTraits(currentDraft);
    updateCurrentDraft({
      shape: picked.shape,
      color: picked.color,
      eyes: picked.eyes,
    });
    setRandomPulseKey((k) => k + 1);
  };

  const customizedCount = Object.keys(assignments).length;
  const activeCount = agents.filter((agent) => agent.enabled).length;
  const stepDirectionNumber = stepDirection === 'forward' ? 1 : -1;
  const stepTransition = prefersReducedMotion
    ? { duration: 0.12, ease: 'easeOut' as const }
    : SPRING_SMOOTH;
  const stepMotionVariants = prefersReducedMotion
    ? {
        enter: { opacity: 0 },
        center: { opacity: 1, transition: stepTransition },
        exit: { opacity: 0, transition: stepTransition },
      }
    : {
        enter: (direction: number) => ({
          opacity: 0,
          x: direction * 26,
          scale: 0.972,
          filter: 'blur(10px)',
        }),
        center: {
          opacity: 1,
          x: 0,
          scale: 1,
          filter: 'blur(0px)',
          transition: stepTransition,
        },
        exit: (direction: number) => ({
          opacity: 0,
          x: direction * -18,
          scale: 1.012,
          filter: 'blur(8px)',
          transition: stepTransition,
        }),
      };

  const handleAdvanceStep = () => {
    if (step === 1) {
      goToStep(2);
      return;
    }
    if (step === 2) {
      void saveAgentLook(3);
    }
  };

  return (
    <div className="me2-mascot-lab me2-scroll flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden">
      <header className="me2-lab-header shrink-0">
        <div className="me2-lab-topbar flex w-full flex-wrap items-center gap-3">
          <a href="/" className="me2-lab-brand">
            <span className="me2-lab-mark" aria-hidden="true">
              <Me2Emblem variant="mark" className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="me2-lab-brand__title block truncate">
                Mascot Lab
              </span>
              <span className="me2-lab-brand__sub block truncate">
                Agent appearance studio
              </span>
            </span>
          </a>

          <nav className="me2-lab-steps mx-auto" aria-label="Mascot studio steps">
            <div className="me2-lab-steps__track">
              {STEPS.map((item) => {
                const isActive = step === item.id;
                const isDone = step > item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => goToStep(item.id)}
                    aria-current={isActive ? 'step' : undefined}
                    className="me2-lab-step"
                    data-active={isActive ? 'true' : 'false'}
                    data-done={isDone ? 'true' : 'false'}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="mascot-lab-step-pill"
                        className="me2-lab-step__pill"
                        transition={springOrInstant(prefersReducedMotion, SPRING_LAYOUT)}
                      />
                    )}
                    <span className="me2-lab-step__code">
                      {isDone ? (
                        <Check className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        item.code
                      )}
                    </span>
                    <span className="me2-lab-step__label">{item.label}</span>
                  </button>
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
              className="me2-lab-icon-btn"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={resolvedTheme}
                  initial={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, scale: 0.5, rotate: -90, filter: 'blur(8px)' }
                  }
                  animate={{ opacity: 1, scale: 1, rotate: 0, filter: 'blur(0px)' }}
                  exit={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, scale: 0.5, rotate: 90, filter: 'blur(8px)' }
                  }
                  transition={springOrInstant(prefersReducedMotion, SPRING_SMOOTH)}
                  className="inline-flex"
                >
                  {resolvedTheme === 'light' ? (
                    <Moon className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Sun className="h-4 w-4" aria-hidden="true" />
                  )}
                </motion.span>
              </AnimatePresence>
            </motion.button>

            <a href="/" className="me2-lab-btn me2-lab-btn--secondary me2-lab-btn--sm">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Workspace
            </a>
          </div>
        </div>
      </header>

      <main className="me2-lab-main flex min-h-0 w-full flex-1 flex-col px-4 pb-4 pt-3 sm:px-6 sm:pb-5 sm:pt-4">
        {errorMessage && (
          <div role="alert" className="me2-lab-alert mb-4 shrink-0">
            {errorMessage}
          </div>
        )}

        <section className="me2-lab-shell flex min-h-0 flex-1 flex-col">
          <div className="relative flex min-h-0 flex-1 flex-col">
            <AnimatePresence mode="popLayout" initial={false} custom={stepDirectionNumber}>
              <motion.div
                key={step}
                custom={stepDirectionNumber}
                variants={stepMotionVariants}
                initial="enter"
                animate="center"
                exit="exit"
                className="me2-lab-step-body flex min-h-0 flex-1 flex-col"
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
                    onRenameAgent={handleRenameAgent}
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
                    onRenameAgent={handleRenameAgent}
                  />
                )}

                {step === 3 && (
                  <MascotReviewPanel
                    agents={agents}
                    customDesigns={customDesigns}
                    assignments={assignments}
                    activeCount={activeCount}
                    customizedCount={customizedCount}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          <footer className="me2-lab-footer flex shrink-0 flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              {step > 1 ? (
                <button
                  type="button"
                  className="me2-lab-btn me2-lab-btn--ghost me2-lab-btn--sm"
                  disabled={isSaving}
                  onClick={() => goToStep((step - 1) as LabStep)}
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Back
                </button>
              ) : (
                <span className="me2-lab-footer__context">
                  Selected: {selectedAgent.displayName}
                  <span className="me2-lab-footer__handle">
                    {selectedAgent.handle}
                  </span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="me2-lab-step-count">
                Step {step} of 3
              </span>

              {step === 2 && isDirty && (
                <button
                  type="button"
                  className="me2-lab-btn me2-lab-btn--secondary"
                  disabled={isSaving}
                  onClick={() => void saveAgentLook()}
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  {isSaving ? 'Saving…' : 'Save'}
                </button>
              )}

              {step < 3 && (
                <button
                  type="button"
                  className="me2-lab-next-btn"
                  disabled={isSaving}
                  onClick={handleAdvanceStep}
                  aria-label={
                    step === 1
                      ? 'Move to Customize step'
                      : 'Move to Lineup step'
                  }
                  title={
                    step === 1
                      ? 'Next: Customize'
                      : isDirty
                        ? 'Save & review lineup'
                        : 'Next: Lineup'
                  }
                >
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )}

              {step === 3 && (
                <button
                  type="button"
                  className="me2-lab-btn me2-lab-btn--secondary"
                  onClick={() => goToStep(1)}
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  Update another agent
                </button>
              )}
            </div>
          </footer>
        </section>
      </main>
    </div>
  );
}
