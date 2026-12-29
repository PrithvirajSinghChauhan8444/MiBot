import type { Transition } from 'framer-motion';

/**
 * Apple-inspired spring presets (damping ratio + response, expressed as
 * stiffness/damping/mass for Framer Motion and mirrored by the CSS
 * `--me2-spring*` tokens in `styles/index.css`).
 *
 * - smooth: critically damped, no overshoot. Default for surfaces and text.
 * - snappy: near-critical, quick settle. Toggles, tabs, and buttons.
 * - bouncy: under-damped, small overshoot. Only after a gesture carried momentum.
 * - layout: shared layout transitions (sliding tab pills).
 */
export const SPRING_SMOOTH: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 38,
  mass: 0.8,
};

export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 560,
  damping: 34,
  mass: 0.7,
};

export const SPRING_BOUNCY: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 24,
  mass: 0.75,
};

export const SPRING_LAYOUT: Transition = {
  type: 'spring',
  stiffness: 560,
  damping: 42,
  mass: 0.8,
};

/** Instant transition for users who prefer reduced motion. */
export const REDUCED_TRANSITION: Transition = { duration: 0.01 };

export function springOrInstant(
  prefersReducedMotion: boolean | null | undefined,
  spring: Transition = SPRING_SMOOTH
): Transition {
  return prefersReducedMotion ? REDUCED_TRANSITION : spring;
}
