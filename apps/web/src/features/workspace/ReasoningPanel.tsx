import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronRight } from 'lucide-react';
import { TypingDots } from '../../components/ui/TypingDots';
import { TypewriterText } from '../../components/ui/TypewriterText';
import { springOrInstant, SPRING_SMOOTH } from '../../lib/motion';
import type { PlanStep } from '../../types/chat';
import { PlanStepList } from './PlanStepList';

interface ReasoningPanelProps {
  thoughts?: string;
  statusNote?: string;
  planSteps?: PlanStep[];
  showActivity: boolean;
  elapsedLabel: string;
  prefersReducedMotion: boolean;
}

export const ReasoningPanel: React.FC<ReasoningPanelProps> = ({
  thoughts,
  statusNote,
  planSteps,
  showActivity,
  elapsedLabel,
  prefersReducedMotion,
}) => {
  const detailsRef = useRef<HTMLDetailsElement | null>(null);
  const hasSteps = Boolean(planSteps && planSteps.length > 0);
  const hasReasoning = Boolean(
    (thoughts && thoughts.trim()) || (statusNote && statusNote.trim()) || hasSteps || showActivity
  );

  useEffect(() => {
    if (showActivity && detailsRef.current) {
      detailsRef.current.open = true;
    }
  }, [showActivity]);

  if (!hasReasoning) return null;

  return (
    <details ref={detailsRef} className="me2-chat-reasoning mt-2">
      <summary className="me2-chat-reasoning__summary">
        <span className="me2-chat-reasoning__label">
          <ChevronRight className="me2-chat-reasoning__chevron h-3.5 w-3.5" aria-hidden="true" />
          Reasoning
        </span>
        {showActivity && (
          <span className="me2-chat-reasoning__live" role="status" aria-live="polite">
            <TypingDots className="text-[var(--chat-focus)]" label="Me2 is working" />
            <span className="relative inline-flex h-[1.2em] items-center overflow-hidden">
              <AnimatePresence initial={false} mode="popLayout">
                <motion.span
                  key={elapsedLabel ? 'elapsed' : 'working'}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={springOrInstant(prefersReducedMotion, SPRING_SMOOTH)}
                  className="inline-block tabular-nums"
                >
                  {elapsedLabel ? `Still working… ${elapsedLabel}` : 'Working…'}
                </motion.span>
              </AnimatePresence>
            </span>
          </span>
        )}
      </summary>

      <div className="me2-chat-reasoning__body">
        {statusNote && (
          <div className="me2-chat-reasoning__status">
            <TypewriterText text={statusNote} />
          </div>
        )}
        {thoughts && (
          <div className="me2-chat-reasoning__thoughts whitespace-pre-line">{thoughts}</div>
        )}
        {hasSteps && <PlanStepList steps={planSteps!} embedded />}
      </div>
    </details>
  );
};
