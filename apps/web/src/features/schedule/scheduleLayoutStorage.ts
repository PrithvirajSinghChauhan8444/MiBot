import {
  ALL_SCHEDULE_BOX_IDS,
  type ScheduleBoxId,
  type ScheduleSplitDirection,
  type ScheduleTilingNode,
  createBoxNode,
  createDefaultScheduleTree,
  sanitizeScheduleTree,
  transposeScheduleTree,
} from './scheduleTilingTree';

export { BOX_MIN_SIZES } from './scheduleTilingTree';
export type {
  ScheduleBoxId,
  ScheduleSplitDirection,
  ScheduleTilingNode,
} from './scheduleTilingTree';

export interface ScheduleLayoutState {
  orientation: ScheduleSplitDirection;
  root: ScheduleTilingNode;
  /** Tiling split ratio for the right rail in expanded calendar mode (0..1). */
  expandedRightWidthRatio: number;
}

const STORAGE_KEY = 'me2.schedule.overview.layout.v3';
const LEGACY_V2_STORAGE_KEY = 'me2.schedule.overview.layout.v2';

export const MIN_EXPANDED_RIGHT_RATIO = 0.22;
export const MAX_EXPANDED_RIGHT_RATIO = 0.48;

const LEGACY_DEFAULT_LEFT_ORDER: readonly ScheduleBoxId[] = [
  'calendar',
  'selectedDay',
];
const LEGACY_DEFAULT_RIGHT_ORDER: readonly ScheduleBoxId[] = [
  'upcoming',
  'tasks',
  'classroom',
];
const LEGACY_DEFAULT_WEIGHTS: Record<ScheduleBoxId, number> = {
  calendar: 1.05,
  selectedDay: 1.0,
  upcoming: 0.92,
  tasks: 1.15,
  classroom: 1.15,
};

export const DEFAULT_SCHEDULE_LAYOUT: ScheduleLayoutState = {
  orientation: 'horizontal',
  root: createDefaultScheduleTree(),
  expandedRightWidthRatio: 0.295,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function cloneTree(node: ScheduleTilingNode): ScheduleTilingNode {
  return sanitizeScheduleTree(node);
}

function clampExpandedRatio(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return clamp(
      raw,
      MIN_EXPANDED_RIGHT_RATIO,
      MAX_EXPANDED_RIGHT_RATIO
    );
  }
  return DEFAULT_SCHEDULE_LAYOUT.expandedRightWidthRatio;
}

function sanitizeLegacyOrders(
  rawLeft: unknown,
  rawRight: unknown
): { leftOrder: ScheduleBoxId[]; rightOrder: ScheduleBoxId[] } {
  const seen = new Set<ScheduleBoxId>();
  const leftOrder: ScheduleBoxId[] = [];
  const rightOrder: ScheduleBoxId[] = [];

  const collect = (raw: unknown, target: ScheduleBoxId[]) => {
    if (!Array.isArray(raw)) return;
    for (const id of raw) {
      if (
        typeof id === 'string' &&
        (ALL_SCHEDULE_BOX_IDS as readonly string[]).includes(id) &&
        !seen.has(id as ScheduleBoxId)
      ) {
        seen.add(id as ScheduleBoxId);
        target.push(id as ScheduleBoxId);
      }
    }
  };

  collect(rawLeft, leftOrder);
  collect(rawRight, rightOrder);
  for (const id of LEGACY_DEFAULT_LEFT_ORDER) {
    if (!seen.has(id)) {
      seen.add(id);
      leftOrder.push(id);
    }
  }
  for (const id of LEGACY_DEFAULT_RIGHT_ORDER) {
    if (!seen.has(id)) {
      seen.add(id);
      rightOrder.push(id);
    }
  }
  return { leftOrder, rightOrder };
}

function sanitizeLegacyWeights(raw: unknown): Record<ScheduleBoxId, number> {
  const weights = { ...LEGACY_DEFAULT_WEIGHTS };
  if (!raw || typeof raw !== 'object') return weights;
  for (const id of ALL_SCHEDULE_BOX_IDS) {
    const value = (raw as Record<string, unknown>)[id];
    if (typeof value === 'number' && Number.isFinite(value)) {
      weights[id] = clamp(value, 0.25, 8);
    }
  }
  return weights;
}

function splitOrLeaf(
  direction: ScheduleSplitDirection,
  items: { node: ScheduleTilingNode; weight: number }[]
): ScheduleTilingNode {
  if (items.length === 1) return items[0].node;
  return {
    kind: 'split',
    direction,
    children: items.map((item) => item.node),
    weights: items.map((item) => item.weight),
  };
}

function legacyHorizontalTree(
  leftOrder: ScheduleBoxId[],
  rightOrder: ScheduleBoxId[],
  weights: Record<ScheduleBoxId, number>,
  leftWidthRatio: number
): ScheduleTilingNode {
  const leftNode = splitOrLeaf(
    'vertical',
    leftOrder.map((id) => ({ node: createBoxNode(id), weight: weights[id] }))
  );

  const rightItems: { node: ScheduleTilingNode; weight: number }[] = [];
  for (let index = 0; index < rightOrder.length; index += 1) {
    const current = rightOrder[index];
    const next = rightOrder[index + 1];
    const isPair =
      (current === 'tasks' && next === 'classroom') ||
      (current === 'classroom' && next === 'tasks');
    if (isPair && next) {
      rightItems.push({
        node: {
          kind: 'split',
          direction: 'horizontal',
          children: [createBoxNode(current), createBoxNode(next)],
          weights: [weights[current], weights[next]],
        },
        weight: (weights[current] + weights[next]) / 2,
      });
      index += 1;
      continue;
    }
    rightItems.push({ node: createBoxNode(current), weight: weights[current] });
  }
  const rightNode = splitOrLeaf('vertical', rightItems);

  return {
    kind: 'split',
    direction: 'horizontal',
    children: [leftNode, rightNode],
    weights: [leftWidthRatio, 1 - leftWidthRatio],
  };
}

function legacyVerticalTree(
  leftOrder: ScheduleBoxId[],
  rightOrder: ScheduleBoxId[],
  weights: Record<ScheduleBoxId, number>,
  topHeightRatio: number
): ScheduleTilingNode {
  const topNode = splitOrLeaf(
    'horizontal',
    leftOrder.map((id) => ({ node: createBoxNode(id), weight: weights[id] }))
  );
  const bottomNode = splitOrLeaf(
    'horizontal',
    rightOrder.map((id) => ({ node: createBoxNode(id), weight: weights[id] }))
  );
  return {
    kind: 'split',
    direction: 'vertical',
    children: [topNode, bottomNode],
    weights: [topHeightRatio, 1 - topHeightRatio],
  };
}

function migrateLegacyV2Layout(raw: string): ScheduleLayoutState | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const { leftOrder, rightOrder } = sanitizeLegacyOrders(
      parsed.leftOrder,
      parsed.rightOrder
    );
    const weights = sanitizeLegacyWeights(parsed.boxWeights);
    const orientation: ScheduleSplitDirection =
      parsed.orientation === 'vertical' ? 'vertical' : 'horizontal';
    const leftWidthRatio =
      typeof parsed.leftWidthRatio === 'number' &&
      Number.isFinite(parsed.leftWidthRatio)
        ? clamp(parsed.leftWidthRatio, 0.22, 0.62)
        : 0.285;
    const topHeightRatio =
      typeof parsed.topHeightRatio === 'number' &&
      Number.isFinite(parsed.topHeightRatio)
        ? clamp(parsed.topHeightRatio, 0.26, 0.72)
        : 0.44;

    const root =
      orientation === 'vertical'
        ? legacyVerticalTree(leftOrder, rightOrder, weights, topHeightRatio)
        : legacyHorizontalTree(leftOrder, rightOrder, weights, leftWidthRatio);

    return {
      orientation,
      root: sanitizeScheduleTree(root),
      expandedRightWidthRatio: clampExpandedRatio(
        parsed.expandedRightWidthRatio
      ),
    };
  } catch {
    return null;
  }
}

export function loadScheduleLayout(): ScheduleLayoutState {
  if (typeof window === 'undefined') {
    return {
      ...DEFAULT_SCHEDULE_LAYOUT,
      root: cloneTree(DEFAULT_SCHEDULE_LAYOUT.root),
    };
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const orientation: ScheduleSplitDirection =
        parsed.orientation === 'vertical' ? 'vertical' : 'horizontal';
      return {
        orientation,
        root: sanitizeScheduleTree(parsed.root),
        expandedRightWidthRatio: clampExpandedRatio(
          parsed.expandedRightWidthRatio
        ),
      };
    }

    const legacyRaw = window.localStorage.getItem(LEGACY_V2_STORAGE_KEY);
    if (legacyRaw) {
      const migrated = migrateLegacyV2Layout(legacyRaw);
      if (migrated) return migrated;
    }
  } catch {
    // Corrupt storage falls through to the default layout.
  }

  return {
    ...DEFAULT_SCHEDULE_LAYOUT,
    root: cloneTree(DEFAULT_SCHEDULE_LAYOUT.root),
  };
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
      window.localStorage.removeItem(LEGACY_V2_STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
  return {
    orientation: DEFAULT_SCHEDULE_LAYOUT.orientation,
    root: createDefaultScheduleTree(),
    expandedRightWidthRatio: DEFAULT_SCHEDULE_LAYOUT.expandedRightWidthRatio,
  };
}

export function transposeScheduleLayout(
  layout: ScheduleLayoutState
): ScheduleLayoutState {
  return {
    ...layout,
    orientation:
      layout.orientation === 'horizontal' ? 'vertical' : 'horizontal',
    root: transposeScheduleTree(layout.root),
  };
}

export function isDefaultScheduleLayout(layout: ScheduleLayoutState): boolean {
  if (layout.orientation !== DEFAULT_SCHEDULE_LAYOUT.orientation) {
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
  return (
    JSON.stringify(layout.root) ===
    JSON.stringify(DEFAULT_SCHEDULE_LAYOUT.root)
  );
}
