export type ScheduleBoxId =
  | 'calendar'
  | 'selectedDay'
  | 'upcoming'
  | 'tasks'
  | 'classroom';

export type ScheduleLayoutOrientation = 'horizontal' | 'vertical';

export interface ScheduleLayoutState {
  orientation: ScheduleLayoutOrientation;
  leftOrder: ScheduleBoxId[];
  rightOrder: ScheduleBoxId[];
  /** Tiling split ratio for the left column in compact horizontal mode (0..1). */
  leftWidthRatio: number;
  /** Tiling split ratio for the top row in compact vertical mode (0..1). */
  topHeightRatio: number;
  /** Tiling split ratio for the right rail in expanded calendar mode (0..1). */
  expandedRightWidthRatio: number;
  /** Tiling split ratio between adjacent Tasks & Classroom panes (0..1). */
  pairSplitRatio: number;
  /** Relative flex-grow weights for tiled panes. */
  boxWeights: Record<ScheduleBoxId, number>;
}

const STORAGE_KEY = 'me2.schedule.overview.layout.v2';

const ALL_BOX_IDS: readonly ScheduleBoxId[] = [
  'calendar',
  'selectedDay',
  'upcoming',
  'tasks',
  'classroom',
];

/**
 * Content-aware minimum dimensions for each box so headers, controls,
 * and primary content remain legible and never clip.
 */
export const BOX_MIN_SIZES: Record<
  ScheduleBoxId,
  { minHeightPx: number; minWidthPx: number }
> = {
  calendar: { minHeightPx: 268, minWidthPx: 276 },
  selectedDay: { minHeightPx: 175, minWidthPx: 256 },
  upcoming: { minHeightPx: 190, minWidthPx: 280 },
  tasks: { minHeightPx: 200, minWidthPx: 256 },
  classroom: { minHeightPx: 200, minWidthPx: 256 },
};

export const MIN_LEFT_RATIO = 0.22;
export const MAX_LEFT_RATIO = 0.62;
export const MIN_TOP_RATIO = 0.26;
export const MAX_TOP_RATIO = 0.72;
export const MIN_EXPANDED_RIGHT_RATIO = 0.22;
export const MAX_EXPANDED_RIGHT_RATIO = 0.48;
export const MIN_PAIR_SPLIT_RATIO = 0.34;
export const MAX_PAIR_SPLIT_RATIO = 0.66;
export const MIN_BOX_WEIGHT = 0.35;
export const MAX_BOX_WEIGHT = 4.0;

export const DEFAULT_SCHEDULE_LAYOUT: ScheduleLayoutState = {
  orientation: 'horizontal',
  leftOrder: ['calendar', 'selectedDay'],
  rightOrder: ['upcoming', 'tasks', 'classroom'],
  leftWidthRatio: 0.285,
  topHeightRatio: 0.44,
  expandedRightWidthRatio: 0.295,
  pairSplitRatio: 0.5,
  boxWeights: {
    calendar: 1.05,
    selectedDay: 1.0,
    upcoming: 0.92,
    tasks: 1.15,
    classroom: 1.15,
  },
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isBoxId(value: unknown): value is ScheduleBoxId {
  return (
    typeof value === 'string' &&
    (ALL_BOX_IDS as readonly string[]).includes(value)
  );
}

function sanitizeOrders(
  rawLeft: unknown,
  rawRight: unknown
): { leftOrder: ScheduleBoxId[]; rightOrder: ScheduleBoxId[] } {
  const seen = new Set<ScheduleBoxId>();
  const leftOrder: ScheduleBoxId[] = [];
  const rightOrder: ScheduleBoxId[] = [];

  if (Array.isArray(rawLeft)) {
    for (const id of rawLeft) {
      if (isBoxId(id) && !seen.has(id)) {
        seen.add(id);
        leftOrder.push(id);
      }
    }
  }

  if (Array.isArray(rawRight)) {
    for (const id of rawRight) {
      if (isBoxId(id) && !seen.has(id)) {
        seen.add(id);
        rightOrder.push(id);
      }
    }
  }

  for (const id of DEFAULT_SCHEDULE_LAYOUT.leftOrder) {
    if (!seen.has(id)) {
      seen.add(id);
      leftOrder.push(id);
    }
  }
  for (const id of DEFAULT_SCHEDULE_LAYOUT.rightOrder) {
    if (!seen.has(id)) {
      seen.add(id);
      rightOrder.push(id);
    }
  }

  return { leftOrder, rightOrder };
}

function sanitizeWeights(rawWeights: unknown): Record<ScheduleBoxId, number> {
  const result = { ...DEFAULT_SCHEDULE_LAYOUT.boxWeights };
  if (!rawWeights || typeof rawWeights !== 'object') return result;
  for (const id of ALL_BOX_IDS) {
    const val = (rawWeights as Record<string, unknown>)[id];
    if (typeof val === 'number' && Number.isFinite(val)) {
      result[id] = clamp(val, MIN_BOX_WEIGHT, MAX_BOX_WEIGHT);
    }
  }
  return result;
}

export function loadScheduleLayout(): ScheduleLayoutState {
  if (typeof window === 'undefined') return DEFAULT_SCHEDULE_LAYOUT;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SCHEDULE_LAYOUT;
    const parsed = JSON.parse(raw) as Partial<ScheduleLayoutState>;
    const { leftOrder, rightOrder } = sanitizeOrders(
      parsed.leftOrder,
      parsed.rightOrder
    );
    const orientation: ScheduleLayoutOrientation =
      parsed.orientation === 'vertical' ? 'vertical' : 'horizontal';
    const leftWidthRatio =
      typeof parsed.leftWidthRatio === 'number' &&
      Number.isFinite(parsed.leftWidthRatio)
        ? clamp(parsed.leftWidthRatio, MIN_LEFT_RATIO, MAX_LEFT_RATIO)
        : DEFAULT_SCHEDULE_LAYOUT.leftWidthRatio;
    const topHeightRatio =
      typeof parsed.topHeightRatio === 'number' &&
      Number.isFinite(parsed.topHeightRatio)
        ? clamp(parsed.topHeightRatio, MIN_TOP_RATIO, MAX_TOP_RATIO)
        : DEFAULT_SCHEDULE_LAYOUT.topHeightRatio;
    const expandedRightWidthRatio =
      typeof parsed.expandedRightWidthRatio === 'number' &&
      Number.isFinite(parsed.expandedRightWidthRatio)
        ? clamp(
            parsed.expandedRightWidthRatio,
            MIN_EXPANDED_RIGHT_RATIO,
            MAX_EXPANDED_RIGHT_RATIO
          )
        : DEFAULT_SCHEDULE_LAYOUT.expandedRightWidthRatio;
    const pairSplitRatio =
      typeof parsed.pairSplitRatio === 'number' &&
      Number.isFinite(parsed.pairSplitRatio)
        ? clamp(
            parsed.pairSplitRatio,
            MIN_PAIR_SPLIT_RATIO,
            MAX_PAIR_SPLIT_RATIO
          )
        : DEFAULT_SCHEDULE_LAYOUT.pairSplitRatio;

    return {
      orientation,
      leftOrder,
      rightOrder,
      leftWidthRatio,
      topHeightRatio,
      expandedRightWidthRatio,
      pairSplitRatio,
      boxWeights: sanitizeWeights(parsed.boxWeights),
    };
  } catch {
    return DEFAULT_SCHEDULE_LAYOUT;
  }
}

export function saveScheduleLayout(layout: ScheduleLayoutState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

export function resetScheduleLayout(): ScheduleLayoutState {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
  return {
    orientation: DEFAULT_SCHEDULE_LAYOUT.orientation,
    leftOrder: [...DEFAULT_SCHEDULE_LAYOUT.leftOrder],
    rightOrder: [...DEFAULT_SCHEDULE_LAYOUT.rightOrder],
    leftWidthRatio: DEFAULT_SCHEDULE_LAYOUT.leftWidthRatio,
    topHeightRatio: DEFAULT_SCHEDULE_LAYOUT.topHeightRatio,
    expandedRightWidthRatio: DEFAULT_SCHEDULE_LAYOUT.expandedRightWidthRatio,
    pairSplitRatio: DEFAULT_SCHEDULE_LAYOUT.pairSplitRatio,
    boxWeights: { ...DEFAULT_SCHEDULE_LAYOUT.boxWeights },
  };
}

export function isDefaultScheduleLayout(layout: ScheduleLayoutState): boolean {
  if (layout.orientation !== DEFAULT_SCHEDULE_LAYOUT.orientation) {
    return false;
  }
  if (
    Math.abs(layout.leftWidthRatio - DEFAULT_SCHEDULE_LAYOUT.leftWidthRatio) >
    0.002
  ) {
    return false;
  }
  if (
    Math.abs(layout.topHeightRatio - DEFAULT_SCHEDULE_LAYOUT.topHeightRatio) >
    0.002
  ) {
    return false;
  }
  if (
    Math.abs(
      layout.expandedRightWidthRatio -
        DEFAULT_SCHEDULE_LAYOUT.expandedRightWidthRatio
    ) > 0.002
  ) {
    return false;
  }
  if (
    Math.abs(layout.pairSplitRatio - DEFAULT_SCHEDULE_LAYOUT.pairSplitRatio) >
    0.002
  ) {
    return false;
  }
  for (const id of ALL_BOX_IDS) {
    if (
      Math.abs(
        layout.boxWeights[id] - DEFAULT_SCHEDULE_LAYOUT.boxWeights[id]
      ) > 0.01
    ) {
      return false;
    }
  }
  if (
    layout.leftOrder.length !== DEFAULT_SCHEDULE_LAYOUT.leftOrder.length ||
    layout.leftOrder.some(
      (id, idx) => id !== DEFAULT_SCHEDULE_LAYOUT.leftOrder[idx]
    )
  ) {
    return false;
  }
  if (
    layout.rightOrder.length !== DEFAULT_SCHEDULE_LAYOUT.rightOrder.length ||
    layout.rightOrder.some(
      (id, idx) => id !== DEFAULT_SCHEDULE_LAYOUT.rightOrder[idx]
    )
  ) {
    return false;
  }
  return true;
}

export function moveScheduleBox(
  layout: ScheduleLayoutState,
  draggedId: ScheduleBoxId,
  targetColumn: 'left' | 'right',
  targetIndex?: number
): ScheduleLayoutState {
  const nextLeft = layout.leftOrder.filter((id) => id !== draggedId);
  const nextRight = layout.rightOrder.filter((id) => id !== draggedId);
  const dest = targetColumn === 'left' ? nextLeft : nextRight;
  const insertAt =
    typeof targetIndex === 'number'
      ? Math.max(0, Math.min(dest.length, targetIndex))
      : dest.length;
  dest.splice(insertAt, 0, draggedId);

  return {
    ...layout,
    leftOrder: nextLeft,
    rightOrder: nextRight,
  };
}
