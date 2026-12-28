import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { MascotCharacter } from '../../components/mascot/MascotCharacter';
import { resolveAgentMascotDesign } from '../../components/mascot/mascotPresets';
import { HELPER_MAP } from '../../data/helpers';
import { WELCOME_STARTERS, type StarterActionConfig } from '../../data/mockRoutines';
import { resolveUserFirstName } from '../../lib/userName';
import { useWorkspace } from '../../state/WorkspaceContext';
import { getBotAccent } from './composerBots';
import { StarterCard } from './StarterCard';

export const WelcomeStage: React.FC = () => {
  const { config, helpers, selectedHelper, submitPrompt } = useWorkspace();
  const prefersReducedMotion = useReducedMotion();

  const firstName = resolveUserFirstName(config.userName);
  const activeHelper =
    helpers.find((h) => h.id === selectedHelper) ??
    HELPER_MAP[selectedHelper] ??
    HELPER_MAP.auto;
  const activeStageDesign = resolveAgentMascotDesign(
    config.agentAppearance,
    selectedHelper === 'auto' ? 'manager' : selectedHelper,
    getBotAccent(selectedHelper)
  );
  const mascotKey = `${selectedHelper}:${activeStageDesign.shape}:${activeStageDesign.color}:${activeStageDesign.eyes}`;

  const handleSelectStarter = (item: StarterActionConfig) => {
    submitPrompt(item.prompt, item.helper);
  };

  return (
    <div
      style={{ '--stage-accent': activeStageDesign.color } as React.CSSProperties}
      className="me2-scroll relative flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-8 sm:py-6"
    >
      {/* Centered Home hero & 3-column starter grid */}
      <div className="mx-auto my-auto w-full max-w-[840px] py-2 text-center">
        <div className="relative mb-2 flex justify-center sm:mb-3">
          <a
            href="/mascot-lab"
            title={`${activeHelper.name} · Customize mascots in Mascot Lab`}
            className="relative block rounded-3xl transition-transform duration-200 hover:scale-[1.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)]"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-4 rounded-full blur-2xl transition-[background] duration-300 ease-out"
              style={{
                background: `radial-gradient(circle, color-mix(in srgb, ${activeStageDesign.color} 26%, transparent) 0%, transparent 72%)`,
              }}
            />
            <div className="relative h-[clamp(6.25rem,10vw,8.25rem)] w-[clamp(6.25rem,10vw,8.25rem)]">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={mascotKey}
                  initial={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, scale: 0.72, y: 12, rotate: 6 }
                  }
                  animate={
                    prefersReducedMotion
                      ? { opacity: 1 }
                      : { opacity: 1, scale: 1, y: 0, rotate: 0 }
                  }
                  exit={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, scale: 0.74, y: -8, rotate: -6 }
                  }
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.12 }
                      : {
                          opacity: { duration: 0.15, ease: 'easeOut' },
                          scale: { type: 'spring', stiffness: 420, damping: 22, mass: 0.75 },
                          y: { type: 'spring', stiffness: 420, damping: 22, mass: 0.75 },
                          rotate: { type: 'spring', stiffness: 400, damping: 22, mass: 0.75 },
                        }
                  }
                  className="h-full w-full"
                >
                  <MascotCharacter
                    variant={activeStageDesign.shape}
                    color={activeStageDesign.color}
                    eyes={activeStageDesign.eyes}
                    alt={`${activeHelper.name} companion`}
                    motionEnabled
                    isActive
                    className="h-full w-full"
                  />
                </motion.div>
              </AnimatePresence>
            </div>
          </a>
        </div>

        <h1 className="font-display relative z-20 text-[clamp(2.25rem,4.6vw,3.35rem)] leading-[1.03] tracking-[-0.04em] text-ink">
          <span className="font-medium text-ink-secondary">Welcome, </span>
          <span className="font-extrabold text-ink">{firstName}</span>
          <span
            className="font-bold transition-colors duration-300"
            style={{ color: 'var(--stage-accent)' }}
          >
            !
          </span>
        </h1>
        <p className="relative z-20 mt-2 text-[clamp(0.95rem,1.35vw,1.125rem)] font-normal leading-relaxed tracking-[-0.01em] text-ink-secondary">
          How can Me2 help with your day?
        </p>

        <div className="relative z-20 mt-6 grid grid-cols-1 items-stretch gap-2.5 sm:mt-8 sm:grid-cols-3 sm:gap-3.5">
          {WELCOME_STARTERS.map((item, idx) => (
            <div
              key={item.id}
              className="me2-animate-stagger"
              style={{ animationDelay: `${idx * 45}ms` }}
            >
              <StarterCard item={item} onSelect={handleSelectStarter} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
