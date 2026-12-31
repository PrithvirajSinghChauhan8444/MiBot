import React, { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { CheckCircle2, ChevronDown, Clock, ShieldAlert, XCircle } from 'lucide-react';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import { TypingDots } from '../../components/ui/TypingDots';
import { HELPER_MAP } from '../../data/helpers';
import { springOrInstant, SPRING_SMOOTH } from '../../lib/motion';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { PlanStep } from '../../types/chat';

interface PlanStepListProps {
  steps: PlanStep[];
  embedded?: boolean;
}

export const PlanStepList: React.FC<PlanStepListProps> = ({ steps, embedded = false }) => {
  const { helpers } = useWorkspace();
  const prefersReducedMotion = useReducedMotion();
  const [expanded, setExpanded] = useState(true);

  if (steps.length === 0) return null;

  const doneCount = steps.filter((s) => s.status === 'done').length;

  return (
    <div
      className={
        embedded
          ? 'me2-plan-steps me2-plan-steps--embedded'
          : 'me2-surface-card mt-3 rounded-xl border px-3.5 py-2.5'
      }
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="me2-pressable-soft flex w-full items-center justify-between rounded-lg text-left text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
      >
        <span className="flex items-center gap-2">
          <motion.span
            aria-hidden="true"
            animate={{ rotate: expanded ? 0 : -90 }}
            transition={springOrInstant(prefersReducedMotion, SPRING_SMOOTH)}
            className="inline-flex"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </motion.span>
          <span>Me2 task plan</span>
        </span>
        <span className="tabular-nums text-ink-muted">
          {doneCount}/{steps.length} complete
        </span>
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="plan-steps"
            initial={prefersReducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={springOrInstant(prefersReducedMotion, SPRING_SMOOTH)}
            className="overflow-hidden"
          >
            <ul className="mt-2.5 space-y-2 border-t border-line pt-2.5">
              {steps.map((step, idx) => {
                const helper =
                  helpers.find((h) => h.id === step.helper) ??
                  HELPER_MAP[step.helper] ??
                  HELPER_MAP.auto;
                return (
                  <li
                    key={step.id}
                    className="me2-animate-stagger flex items-start gap-2.5 text-xs"
                    style={{ animationDelay: `${idx * 45}ms` }}
                  >
                    <span className="mt-0.5 flex h-4 min-w-4 shrink-0 items-center justify-center">
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.span
                          key={step.status}
                          initial={
                            prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.5 }
                          }
                          animate={{ opacity: 1, scale: 1 }}
                          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
                          transition={springOrInstant(prefersReducedMotion, SPRING_SMOOTH)}
                          className="inline-flex"
                        >
                          {step.status === 'done' && (
                            <CheckCircle2
                              className="me2-check-pop h-4 w-4 text-emerald-ink"
                              aria-hidden="true"
                            />
                          )}
                          {step.status === 'waiting_approval' && (
                            <ShieldAlert className="h-4 w-4 text-amber-ink" aria-hidden="true" />
                          )}
                          {step.status === 'declined' && (
                            <XCircle className="h-4 w-4 text-rose-ink" aria-hidden="true" />
                          )}
                          {step.status === 'pending' && (
                            <Clock
                              className="h-4 w-4 text-[var(--route-accent)]"
                              aria-hidden="true"
                            />
                          )}
                          {step.status === 'running' && (
                            <TypingDots
                              className="text-[var(--route-accent)]"
                              label="Step running"
                            />
                          )}
                        </motion.span>
                      </AnimatePresence>
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-ink">{step.label}</span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[14px] text-ink-secondary border border-line">
                          <HelperAvatar
                            helperId={step.helper}
                            size="xs"
                            motion={
                              step.status === 'running'
                                ? 'active'
                                : step.status === 'waiting_approval'
                                  ? 'alert'
                                  : 'static'
                            }
                          />
                          {helper.shortLabel}
                        </span>
                      </div>
                      {step.detail && (
                        <p className="mt-0.5 text-[15px] text-ink-muted">{step.detail}</p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
