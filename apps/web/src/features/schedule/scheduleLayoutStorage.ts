export type ScheduleBoxId =
  | 'calendar'
  | 'selectedDay'
  | 'upcoming'
  | 'tasks'
  | 'classroom';

export interface ScheduleLayoutState {
  leftOrder: ScheduleBoxId[];
  rightOrder: ScheduleBoxId[];
  leftWidthPx: number;
  expandedRightWidthPx: number;
  boxHeights: Partial<Record<ScheduleBoxId, number>>;
}

const STORAGE_KEY = 'me2.schedule.overview.layout.v1';

const ALL_BOX_IDS: readonly ScheduleBoxId[] = [
  'calendar',
  'selectedDay',
  'upcoming',
  'tasks',
  'classroom',
];

export const MIN_LEFT_WIDTH_PX = 260;
export const MAX_LEFT_WIDTH_PX = 620;
export const MIN_EXPANDED_RIGHT_WIDTH_PX = 280;
export const MAX_EXPANDED_RIGHT_WIDTH_PX = 560;
export const MIN_BOX_HEIGHT_PX = 160;
export const MAX_BOX_HEIGHT_PX = 760;

export const DEFAULT_SCHEDULE_LAYOUT: ScheduleLayoutState = {
  leftOrder: ['calendar', 'selectedDay'],
  rightOrder: ['upcoming', 'tasks', 'classroom'],
  leftWidthPx: 336,
  expandedRightWidthPx: 348,
  boxHeights: {},
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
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

  // Ensure any missing default boxes are restored to their default column.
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

function sanitizeHeights(
  rawHeights: unknown
): Partial<Record<ScheduleBoxId, number>> {
  if (!rawHeights || typeof rawHeights !== 'object') return {};
  const result: Partial<Record<ScheduleBoxId, number>> = {};
  for (const id of ALL_BOX_IDS) {
    const val = (rawHeights as Record<string, unknown>)[id];
    if (typeof val === 'number' && Number.isFinite(val)) {
      result[id] = clamp(val, MIN_BOX_HEIGHT_PX, MAX_BOX_HEIGHT_PX);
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
    const leftWidthPx =
      typeof parsed.leftWidthPx === 'number' && Number.isFinite(parsed.leftWidthPx)
        ? clamp(parsed.leftWidthPx, MIN_LEFT_WIDTH_PX, MAX_LEFT_WIDTH_PX)
        : DEFAULT_SCHEDULE_LAYOUT.leftWidthPx;
    const expandedRightWidthPx =
      typeof parsed.expandedRightWidthPx === 'number' &&
      Number.isFinite(parsed.expandedRightWidthPx)
        ? clamp(
            parsed.expandedRightWidthPx,
            MIN_EXPANDED_RIGHT_WIDTH_PX,
            MAX_EXPANDED_RIGHT_WIDTH_PX
          )
        : DEFAULT_SCHEDULE_LAYOUT.expandedRightWidthPx;
    const boxHeights = sanitizeHeights(parsed.boxHeights);

    return {
      leftOrder,
      rightOrder,
      leftWidthPx,
      expandedRightWidthPx,
      boxHeights,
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
    leftOrder: [...DEFAULT_SCHEDULE_LAYOUT.leftOrder],
    rightOrder: [...DEFAULT_SCHEDULE_LAYOUT.rightOrder],
    leftWidthPx: DEFAULT_SCHEDULE_LAYOUT.leftWidthPx,
    expandedRightWidthPx: DEFAULT_SCHEDULE_LAYOUT.expandedRightWidthPx,
    boxHeights: {},
  };
}

export function isDefaultScheduleLayout(layout: ScheduleLayoutState): boolean {
  if (layout.leftWidthPx !== DEFAULT_SCHEDULE_LAYOUT.leftWidthPx) return false;
  if (
    layout.expandedRightWidthPx !== DEFAULT_SCHEDULE_LAYOUT.expandedRightWidthPx
  ) {
    return false;
  }
  if (Object.keys(layout.boxHeights).length > 0) return false;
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
