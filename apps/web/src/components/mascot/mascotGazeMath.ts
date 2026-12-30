export interface GazePoint {
  x: number;
  y: number;
}

export interface GazeRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

// Eyes can roll toward the outer corners left/right/up; downward travel is
// limited so they stop just above the mouth instead of covering it.
const MAX_GAZE_X = 26;
const MAX_GAZE_Y_UP = 20;
const MAX_GAZE_Y_DOWN = 10.5;
const MIN_LOOK_RADIUS = 150;
const FACE_VERTICAL_ANCHOR = 0.44;

/**
 * Converts a pointer position into a clamped gaze offset for the mascot's
 * spherical eyes. Strength ramps up with distance so near-cursor glances stay
 * subtle while far pointer positions use the full look range.
 */
export function computeCursorGaze(
  rect: GazeRect,
  pointerX: number,
  pointerY: number,
): GazePoint | null {
  if (rect.width <= 0 || rect.height <= 0) return null;

  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height * FACE_VERTICAL_ANCHOR;
  const dx = pointerX - centerX;
  const dy = pointerY - centerY;
  const distance = Math.hypot(dx, dy);
  if (distance < 0.001) return { x: 0, y: 0 };

  const lookRadius = Math.max(rect.width * 1.35, MIN_LOOK_RADIUS);
  const strength = Math.min(1, distance / lookRadius);
  const maxGazeY = dy >= 0 ? MAX_GAZE_Y_DOWN : MAX_GAZE_Y_UP;
  return {
    x: (dx / distance) * strength * MAX_GAZE_X,
    y: (dy / distance) * strength * maxGazeY,
  };
}
