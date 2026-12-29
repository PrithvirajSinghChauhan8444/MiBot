interface ThemeRevealPoint {
  x: number;
  y: number;
}

export type ThemeTransitionOrigin = Element | null | undefined;

const REVEAL_X_PROPERTY = '--me2-theme-reveal-x';
const REVEAL_Y_PROPERTY = '--me2-theme-reveal-y';
const REVEAL_RADIUS_PROPERTY = '--me2-theme-reveal-radius';

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function resolveThemeRevealPoint(
  origin: ThemeTransitionOrigin,
  viewportWidth: number,
  viewportHeight: number
): ThemeRevealPoint {
  if (origin) {
    const rect = origin.getBoundingClientRect();
    return {
      x: clamp(rect.left + rect.width / 2, 0, viewportWidth),
      y: clamp(rect.top + rect.height / 2, 0, viewportHeight),
    };
  }

  return { x: viewportWidth / 2, y: viewportHeight / 2 };
}

export function computeThemeRevealRadius(
  point: ThemeRevealPoint,
  viewportWidth: number,
  viewportHeight: number
): number {
  const horizontalReach = Math.max(point.x, viewportWidth - point.x);
  const verticalReach = Math.max(point.y, viewportHeight - point.y);
  return Math.ceil(Math.hypot(horizontalReach, verticalReach));
}

/**
 * Reveals the incoming theme with a circular wipe rooted at the center of the
 * theme button that triggered it. Falls back to an immediate swap when View
 * Transitions are unavailable or the user prefers reduced motion.
 */
export function runThemeSwitchReveal(
  origin: ThemeTransitionOrigin,
  update: () => void
): void {
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    typeof document.startViewTransition !== 'function' ||
    prefersReducedMotion()
  ) {
    update();
    return;
  }

  const root = document.documentElement;
  const point = resolveThemeRevealPoint(origin, window.innerWidth, window.innerHeight);
  const radius = computeThemeRevealRadius(point, window.innerWidth, window.innerHeight);
  const token = `reveal-${Date.now()}-${Math.random().toString(36).slice(2)}`;

  root.style.setProperty(REVEAL_X_PROPERTY, `${point.x}px`);
  root.style.setProperty(REVEAL_Y_PROPERTY, `${point.y}px`);
  root.style.setProperty(REVEAL_RADIUS_PROPERTY, `${radius}px`);
  root.dataset.themeTransition = token;

  const cleanup = () => {
    if (root.dataset.themeTransition !== token) return;
    delete root.dataset.themeTransition;
    root.style.removeProperty(REVEAL_X_PROPERTY);
    root.style.removeProperty(REVEAL_Y_PROPERTY);
    root.style.removeProperty(REVEAL_RADIUS_PROPERTY);
  };

  try {
    const transition = document.startViewTransition(update);
    transition.finished.then(cleanup, cleanup);
  } catch (error) {
    cleanup();
    update();
    console.error('Theme switch reveal failed; applied theme without animation.', error);
  }
}
