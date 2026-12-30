interface ThemeRevealPoint {
  x: number;
  y: number;
}

export type ThemeTransitionOrigin = Element | null | undefined;

const REVEAL_X_PROPERTY = '--me2-theme-reveal-x';
const REVEAL_Y_PROPERTY = '--me2-theme-reveal-y';
const REVEAL_RADIUS_PROPERTY = '--me2-theme-reveal-radius';

const INTERACTIVE_SELECTOR =
  'button, a[href], input, select, textarea, summary, label, [role="button"], [role="tab"], [role="radio"], [role="option"], [role="switch"]';

let activeTransition: {
  transition: ViewTransition;
  detach: () => void;
} | null = null;

function findInteractiveTarget(
  clientX: number,
  clientY: number
): HTMLElement | null {
  // During a View Transition the top-layer pseudo element is listed first by
  // elementsFromPoint but cannot be queried by closest(); walk past it.
  for (const element of document.elementsFromPoint(clientX, clientY)) {
    const candidate = element.closest<HTMLElement>(INTERACTIVE_SELECTOR);
    if (candidate) return candidate;
  }
  return null;
}

function activateInteractiveTarget(target: HTMLElement): void {
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  ) {
    target.focus();
    if (
      target instanceof HTMLInputElement &&
      (target.type === 'checkbox' || target.type === 'radio')
    ) {
      target.click();
    }
    return;
  }
  target.click();
}

/**
 * The View Transitions top layer swallows pointer events while the reveal is
 * playing. Skip the reveal on the first press and replay the interaction on
 * the button beneath so controls never feel dead mid-animation.
 */
function attachInteractionPassthrough(transition: ViewTransition): () => void {
  let cancelPendingReplay: (() => void) | null = null;

  const clearPendingReplay = () => {
    cancelPendingReplay?.();
    cancelPendingReplay = null;
  };

  const handlePointerDown = (event: PointerEvent) => {
    if (activeTransition?.transition !== transition) return;
    clearPendingReplay();
    const pressX = event.clientX;
    const pressY = event.clientY;
    try {
      transition.skipTransition();
    } catch {
      // Older implementations may not expose skipTransition.
    }

    const replayOnTarget = (upX: number, upY: number, attempt = 0) => {
      const target = findInteractiveTarget(upX, upY);
      if (target) {
        activateInteractiveTarget(target);
        return;
      }
      if (attempt < 4) {
        requestAnimationFrame(() => replayOnTarget(upX, upY, attempt + 1));
      }
    };

    const handlePointerUp = (upEvent: PointerEvent) => {
      clearPendingReplay();
      if (Math.hypot(upEvent.clientX - pressX, upEvent.clientY - pressY) > 8) {
        return;
      }
      const upX = upEvent.clientX;
      const upY = upEvent.clientY;
      requestAnimationFrame(() => replayOnTarget(upX, upY));
    };
    const handleCancel = () => clearPendingReplay();
    const handleBlur = () => clearPendingReplay();

    // Kept separate from the transition lifetime: skipTransition() resolves
    // finished before the pointerup event is dispatched.
    cancelPendingReplay = () => {
      document.removeEventListener('pointerup', handlePointerUp, true);
      document.removeEventListener('pointercancel', handleCancel, true);
      window.removeEventListener('blur', handleBlur);
    };
    document.addEventListener('pointerup', handlePointerUp, true);
    document.addEventListener('pointercancel', handleCancel, true);
    window.addEventListener('blur', handleBlur);
  };

  document.addEventListener('pointerdown', handlePointerDown, true);
  return () => {
    document.removeEventListener('pointerdown', handlePointerDown, true);
  };
}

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
    activeTransition?.detach();
    activeTransition = null;
    if (root.dataset.themeTransition !== token) return;
    delete root.dataset.themeTransition;
    root.style.removeProperty(REVEAL_X_PROPERTY);
    root.style.removeProperty(REVEAL_Y_PROPERTY);
    root.style.removeProperty(REVEAL_RADIUS_PROPERTY);
  };

  try {
    const transition = document.startViewTransition(update);
    activeTransition?.detach();
    activeTransition = {
      transition,
      detach: attachInteractionPassthrough(transition),
    };
    transition.finished.then(cleanup, cleanup);
  } catch (error) {
    cleanup();
    update();
    console.error('Theme switch reveal failed; applied theme without animation.', error);
  }
}
