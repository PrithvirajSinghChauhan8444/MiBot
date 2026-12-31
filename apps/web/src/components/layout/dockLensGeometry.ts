/** Flowing dock geometry for the desktop icon rail. */

export const DOCK_LENS_WIDTH = 66;
export const DOCK_LENS_HEIGHT = 58;
export const DOCK_LENS_RADIUS = 19;
export const DOCK_ANCHOR_SIZE = 40;
export const DOCK_ANCHOR_RADIUS = 13;
export const DOCK_SLOT_SIZE = 40;
export const DOCK_SLOT_GAP = 6;
export const DOCK_PITCH = DOCK_SLOT_SIZE + DOCK_SLOT_GAP;

/**
 * Measures an element's vertical center in the local coordinate space of
 * `container` using offsetTop accumulation. This stays independent of viewport
 * transforms/projection and avoids per-frame getBoundingClientRect churn.
 */
export function measureDockCenterY(
  element: HTMLElement,
  container: HTMLElement
): number {
  let centerY = element.offsetTop + element.offsetHeight / 2;
  let parent = element.offsetParent as HTMLElement | null;
  while (parent && parent !== container) {
    centerY += parent.offsetTop;
    parent = parent.offsetParent as HTMLElement | null;
  }
  return centerY;
}
