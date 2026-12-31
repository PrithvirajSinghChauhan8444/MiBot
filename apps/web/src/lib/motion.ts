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

/** Origin-Morph hover preview spring (opaque peek card + widget scale). */
export const SPRING_PEEK: Transition = {
  type: 'spring',
  bounce: 0.08,
  duration: 0.56,
};

/** Origin-Morph live page expansion spring (no wobble, real CSS dimensions). */
export const SPRING_MORPH: Transition = {
  type: 'spring',
  bounce: 0,
  duration: 0.68,
};

/** Brisk retract back into the anchor icon when a hover preview closes. */
export const MORPH_CLOSE_TRANSITION: Transition = {
  duration: 0.18,
  ease: [0.4, 0, 1, 1],
};

/** Flowing dock lens glide (velocity-preserving lens & active anchor). */
export const DOCK_FLOW_SPRING: Transition = {
  type: 'spring',
  stiffness: 360,
  damping: 30,
  mass: 0.78,
};

/** Crisp lift/reveal for dock icons and micro labels. */
export const DOCK_GLYPH_SPRING: Transition = {
  type: 'spring',
  stiffness: 400,
  damping: 30,
  mass: 0.72,
};

/** Reduced-motion replacement for dock spring glides. */
export const INSTANT_TRANSITION: Transition = {
  duration: 0.12,
  ease: 'easeOut',
};

/** Prevents flicker on fast pointer sweeps across the rail. */
export const NAV_HOVER_OPEN_DELAY_MS = 95;

/** Pointer-bridge grace period so the cursor can travel onto the peek card. */
export const NAV_HOVER_CLOSE_DELAY_MS = 140;

/** Guarantees the route morph frame always clears even if a spring stalls. */
export const MORPH_SAFETY_RELEASE_MS = 850;

/** Floating hover preview card width and rail offset. */
export const PEEK_WIDTH = 280;
export const PEEK_GAP = 12;

export interface MorphRect {
  left: number;
  top: number;
  width: number;
  height: number;
  borderRadius: number;
}

/**
 * Captures an element's live viewport rect for origin-morph transitions.
 * Dimensions are raw CSS pixels so the morph frame animates real layout
 * width/height (responsive reflow) instead of a visual scale().
 */
export function captureMorphRect(
  element: Element,
  borderRadius: number
): MorphRect {
  const rect = element.getBoundingClientRect();
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    borderRadius,
  };
}

/** Instant transition for users who prefer reduced motion. */
export const REDUCED_TRANSITION: Transition = { duration: 0.01 };

export function springOrInstant(
  prefersReducedMotion: boolean | null | undefined,
  spring: Transition = SPRING_SMOOTH
): Transition {
  return prefersReducedMotion ? REDUCED_TRANSITION : spring;
}
