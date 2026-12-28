export type ScheduleBoxId =
  | 'calendar'
  | 'selectedDay'
  | 'upcoming'
  | 'tasks'
  | 'classroom';

export type ScheduleSplitDirection = 'horizontal' | 'vertical';
export type ScheduleDropZone = 'left' | 'right' | 'top' | 'bottom' | 'center';
export type ScheduleEdgeSide = 'left' | 'right' | 'top' | 'bottom';

export interface ScheduleBoxNode {
  kind: 'box';
  id: ScheduleBoxId;
}

export interface ScheduleSplitNode {
  kind: 'split';
  direction: ScheduleSplitDirection;
  children: ScheduleTilingNode[];
  weights: number[];
}

export type ScheduleTilingNode = ScheduleBoxNode | ScheduleSplitNode;

export interface ScheduleSplitEdge {
  splitPath: number[];
  boundaryIndex: number;
}

export const ALL_SCHEDULE_BOX_IDS: readonly ScheduleBoxId[] = [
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

export const SPLITTER_SIZE_PX = 12;
export const MIN_SPLIT_WEIGHT = 0.05;
export const MAX_SPLIT_WEIGHT = 20;

export function clampSplitWeight(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_SPLIT_WEIGHT, Math.max(MIN_SPLIT_WEIGHT, value));
}

export function createBoxNode(id: ScheduleBoxId): ScheduleBoxNode {
  return { kind: 'box', id };
}

export function createDefaultScheduleTree(): ScheduleTilingNode {
  return {
    kind: 'split',
    direction: 'horizontal',
    children: [
      {
        kind: 'split',
        direction: 'vertical',
        children: [createBoxNode('calendar'), createBoxNode('selectedDay')],
        weights: [1.05, 1.0],
      },
      {
        kind: 'split',
        direction: 'vertical',
        children: [
          createBoxNode('upcoming'),
          {
            kind: 'split',
            direction: 'horizontal',
            children: [createBoxNode('tasks'), createBoxNode('classroom')],
            weights: [1.15, 1.15],
          },
        ],
        weights: [0.92, 1.15],
      },
    ],
    weights: [0.285, 0.715],
  };
}

export function isScheduleBoxId(value: unknown): value is ScheduleBoxId {
  return (
    typeof value === 'string' &&
    (ALL_SCHEDULE_BOX_IDS as readonly string[]).includes(value)
  );
}

export function treeContainsBox(
  node: ScheduleTilingNode,
  boxId: ScheduleBoxId
): boolean {
  if (node.kind === 'box') return node.id === boxId;
  return node.children.some((child) => treeContainsBox(child, boxId));
}

function normalizeSplit(split: ScheduleSplitNode): ScheduleTilingNode {
  const children: ScheduleTilingNode[] = [];
  const weights: number[] = [];

  split.children.forEach((child, index) => {
    const weight = clampSplitWeight(split.weights[index] ?? 1);
    if (child.kind === 'split' && child.direction === split.direction) {
      const childTotal = child.weights.reduce((sum, w) => sum + w, 0) || 1;
      child.children.forEach((grandChild, grandIndex) => {
        children.push(grandChild);
        weights.push(
          clampSplitWeight(
            weight * ((child.weights[grandIndex] ?? 1) / childTotal)
          )
        );
      });
      return;
    }
    children.push(child);
    weights.push(weight);
  });

  if (children.length === 1) return children[0];
  return {
    kind: 'split',
    direction: split.direction,
    children,
    weights,
  };
}

function parseTree(
  raw: unknown,
  seen: Set<ScheduleBoxId>
): ScheduleTilingNode | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;

  if (candidate.kind === 'box') {
    if (!isScheduleBoxId(candidate.id) || seen.has(candidate.id)) return null;
    seen.add(candidate.id);
    return createBoxNode(candidate.id);
  }

  if (
    candidate.kind !== 'split' ||
    (candidate.direction !== 'horizontal' &&
      candidate.direction !== 'vertical') ||
    !Array.isArray(candidate.children) ||
    candidate.children.length < 2
  ) {
    return null;
  }

  const rawWeights = Array.isArray(candidate.weights) ? candidate.weights : [];
  const children: ScheduleTilingNode[] = [];
  const weights: number[] = [];

  for (let index = 0; index < candidate.children.length; index += 1) {
    const parsedChild = parseTree(candidate.children[index], seen);
    if (!parsedChild) return null;
    children.push(parsedChild);
    const rawWeight = rawWeights[index];
    weights.push(
      clampSplitWeight(
        typeof rawWeight === 'number' && Number.isFinite(rawWeight)
          ? rawWeight
          : 1
      )
    );
  }

  return normalizeSplit({
    kind: 'split',
    direction: candidate.direction,
    children,
    weights,
  });
}

export function sanitizeScheduleTree(raw: unknown): ScheduleTilingNode {
  const seen = new Set<ScheduleBoxId>();
  const parsed = parseTree(raw, seen);
  if (!parsed || seen.size !== ALL_SCHEDULE_BOX_IDS.length) {
    return createDefaultScheduleTree();
  }
  return parsed;
}

export function transposeScheduleTree(
  node: ScheduleTilingNode
): ScheduleTilingNode {
  if (node.kind === 'box') return node;
  return {
    ...node,
    direction: node.direction === 'horizontal' ? 'vertical' : 'horizontal',
    children: node.children.map(transposeScheduleTree),
  };
}

export function getNodeAtPath(
  root: ScheduleTilingNode,
  path: number[]
): ScheduleTilingNode | null {
  let current: ScheduleTilingNode = root;
  for (const index of path) {
    if (current.kind !== 'split') return null;
    const next = current.children[index];
    if (!next) return null;
    current = next;
  }
  return current;
}

function replaceNodeAtPath(
  node: ScheduleTilingNode,
  path: number[],
  replacement: ScheduleTilingNode
): ScheduleTilingNode {
  if (path.length === 0) return replacement;
  if (node.kind !== 'split') return node;
  const [index, ...rest] = path;
  const target = node.children[index];
  if (!target) return node;
  const children = [...node.children];
  children[index] = replaceNodeAtPath(target, rest, replacement);
  return { ...node, children };
}

export function minSizeForNode(
  node: ScheduleTilingNode,
  axis: ScheduleSplitDirection
): number {
  if (node.kind === 'box') {
    const size = BOX_MIN_SIZES[node.id];
    return axis === 'horizontal' ? size.minWidthPx : size.minHeightPx;
  }

  const childSizes = node.children.map((child) =>
    minSizeForNode(child, axis)
  );
  if (node.direction === axis) {
    return (
      childSizes.reduce((sum, size) => sum + size, 0) +
      SPLITTER_SIZE_PX * Math.max(0, node.children.length - 1)
    );
  }
  return Math.max(...childSizes);
}

export function updateScheduleSplitWeights(
  root: ScheduleTilingNode,
  path: number[],
  updater: (weights: number[]) => number[]
): ScheduleTilingNode {
  const node = getNodeAtPath(root, path);
  if (!node || node.kind !== 'split') return root;
  const nextWeights = updater([...node.weights]).map(clampSplitWeight);
  const unchanged =
    nextWeights.length === node.weights.length &&
    nextWeights.every((weight, index) => weight === node.weights[index]);
  if (unchanged) return root;
  return replaceNodeAtPath(root, path, { ...node, weights: nextWeights });
}

function removeBoxFromTree(
  node: ScheduleTilingNode,
  boxId: ScheduleBoxId
): ScheduleTilingNode | null {
  if (node.kind === 'box') return node.id === boxId ? null : node;

  const children: ScheduleTilingNode[] = [];
  const weights: number[] = [];
  node.children.forEach((child, index) => {
    if (!treeContainsBox(child, boxId)) {
      children.push(child);
      weights.push(node.weights[index] ?? 1);
      return;
    }
    const nextChild = removeBoxFromTree(child, boxId);
    if (!nextChild) return;
    children.push(nextChild);
    weights.push(node.weights[index] ?? 1);
  });

  if (children.length === 0) return null;
  if (children.length === 1) return children[0];
  return { ...node, children, weights };
}

function swapBoxesInTree(
  node: ScheduleTilingNode,
  firstId: ScheduleBoxId,
  secondId: ScheduleBoxId
): ScheduleTilingNode {
  if (node.kind === 'box') {
    if (node.id === firstId) return createBoxNode(secondId);
    if (node.id === secondId) return createBoxNode(firstId);
    return node;
  }
  return {
    ...node,
    children: node.children.map((child) =>
      swapBoxesInTree(child, firstId, secondId)
    ),
  };
}

function insertBoxRelativeToTarget(
  node: ScheduleTilingNode,
  targetId: ScheduleBoxId,
  newBoxId: ScheduleBoxId,
  axis: ScheduleSplitDirection,
  before: boolean
): ScheduleTilingNode | null {
  if (node.kind === 'box') {
    if (node.id !== targetId) return null;
    const targetLeaf = createBoxNode(targetId);
    const newLeaf = createBoxNode(newBoxId);
    return {
      kind: 'split',
      direction: axis,
      children: before ? [newLeaf, targetLeaf] : [targetLeaf, newLeaf],
      weights: [1, 1],
    };
  }

  let changed = false;
  const nextChildren = node.children.map((child) => {
    if (!treeContainsBox(child, targetId)) return child;
    const inserted = insertBoxRelativeToTarget(
      child,
      targetId,
      newBoxId,
      axis,
      before
    );
    if (!inserted) return child;
    changed = true;
    return inserted;
  });

  if (!changed) return null;
  return normalizeSplit({
    ...node,
    children: nextChildren,
    weights: [...node.weights],
  });
}

function findParentSplitPath(
  node: ScheduleTilingNode,
  boxId: ScheduleBoxId,
  currentPath: number[]
): number[] | null {
  if (node.kind === 'box') return null;
  const isDirectChild = node.children.some(
    (child) => child.kind === 'box' && child.id === boxId
  );
  if (isDirectChild) return currentPath;

  for (let index = 0; index < node.children.length; index += 1) {
    const child = node.children[index];
    if (child.kind !== 'split' || !treeContainsBox(child, boxId)) continue;
    const found = findParentSplitPath(child, boxId, [...currentPath, index]);
    if (found) return found;
  }
  return null;
}

function samePath(first: number[], second: number[]): boolean {
  return (
    first.length === second.length &&
    first.every((value, index) => value === second[index])
  );
}

function reorderDirectSiblings(
  tree: ScheduleTilingNode,
  parentPath: number[],
  sourceId: ScheduleBoxId,
  targetId: ScheduleBoxId,
  before: boolean
): ScheduleTilingNode | null {
  const parent = getNodeAtPath(tree, parentPath);
  if (!parent || parent.kind !== 'split') return null;
  const sourceIndex = parent.children.findIndex(
    (child) => child.kind === 'box' && child.id === sourceId
  );
  const targetIndex = parent.children.findIndex(
    (child) => child.kind === 'box' && child.id === targetId
  );
  if (sourceIndex < 0 || targetIndex < 0) return null;

  const children = [...parent.children];
  const weights = [...parent.weights];
  const [sourceNode] = children.splice(sourceIndex, 1);
  const [sourceWeight] = weights.splice(sourceIndex, 1);

  const nextTargetIndex = children.findIndex(
    (child) => child.kind === 'box' && child.id === targetId
  );
  const insertIndex = before ? nextTargetIndex : nextTargetIndex + 1;
  children.splice(insertIndex, 0, sourceNode);
  weights.splice(insertIndex, 0, sourceWeight);

  const unchanged =
    children.length === parent.children.length &&
    children.every((child, index) => child === parent.children[index]);
  if (unchanged) return tree;

  return replaceNodeAtPath(tree, parentPath, {
    ...parent,
    children,
    weights,
  });
}

/**
 * Drops a tile using tiling-window-manager semantics:
 * - center swaps the two panes,
 * - an edge splits the target pane along that edge's axis,
 * - reordering direct siblings preserves each pane's relative size,
 * - removed source containers collapse so no empty split remains.
 */
export function moveBoxInTree(
  tree: ScheduleTilingNode,
  sourceId: ScheduleBoxId,
  targetId: ScheduleBoxId,
  zone: ScheduleDropZone
): ScheduleTilingNode {
  if (sourceId === targetId) return tree;
  if (!treeContainsBox(tree, sourceId) || !treeContainsBox(tree, targetId)) {
    return tree;
  }

  if (zone === 'center') {
    return swapBoxesInTree(tree, sourceId, targetId);
  }

  const axis: ScheduleSplitDirection =
    zone === 'left' || zone === 'right' ? 'horizontal' : 'vertical';
  const before = zone === 'left' || zone === 'top';

  const sourceParentPath = findParentSplitPath(tree, sourceId, []);
  const targetParentPath = findParentSplitPath(tree, targetId, []);
  if (
    sourceParentPath &&
    targetParentPath &&
    samePath(sourceParentPath, targetParentPath)
  ) {
    const parent = getNodeAtPath(tree, sourceParentPath);
    if (parent && parent.kind === 'split' && parent.direction === axis) {
      const reordered = reorderDirectSiblings(
        tree,
        sourceParentPath,
        sourceId,
        targetId,
        before
      );
      if (reordered) return reordered;
    }
  }

  const withoutSource = removeBoxFromTree(tree, sourceId);
  if (!withoutSource || !treeContainsBox(withoutSource, targetId)) return tree;

  const inserted = insertBoxRelativeToTarget(
    withoutSource,
    targetId,
    sourceId,
    axis,
    before
  );
  return inserted ?? tree;
}

function findEdgeSplitInNode(
  node: ScheduleTilingNode,
  boxId: ScheduleBoxId,
  side: ScheduleEdgeSide,
  path: number[]
): ScheduleSplitEdge | null {
  if (node.kind === 'box') return null;
  const childIndex = node.children.findIndex((child) =>
    treeContainsBox(child, boxId)
  );
  if (childIndex < 0) return null;

  const child = node.children[childIndex];
  if (child.kind === 'split') {
    const deeper = findEdgeSplitInNode(
      child,
      boxId,
      side,
      [...path, childIndex]
    );
    if (deeper) return deeper;
  }

  const isHorizontalSide = side === 'left' || side === 'right';
  if ((node.direction === 'horizontal') !== isHorizontalSide) return null;

  const isStartSide = side === 'left' || side === 'top';
  if (isStartSide) {
    return childIndex > 0
      ? { splitPath: path, boundaryIndex: childIndex - 1 }
      : null;
  }
  return childIndex < node.children.length - 1
    ? { splitPath: path, boundaryIndex: childIndex }
    : null;
}

/**
 * Finds the nearest ancestor split boundary touching the requested edge of a
 * box so corner handles can resize the correct container at any tree depth.
 */
export function findEdgeSplit(
  tree: ScheduleTilingNode,
  boxId: ScheduleBoxId,
  side: ScheduleEdgeSide
): ScheduleSplitEdge | null {
  return findEdgeSplitInNode(tree, boxId, side, []);
}

export function resolveScheduleDropZone(
  pointerX: number,
  pointerY: number,
  bounds: { left: number; top: number; width: number; height: number },
  edgeFraction = 0.26
): ScheduleDropZone {
  const width = Math.max(1, bounds.width);
  const height = Math.max(1, bounds.height);
  const x = Math.min(1, Math.max(0, (pointerX - bounds.left) / width));
  const y = Math.min(1, Math.max(0, (pointerY - bounds.top) / height));
  const edgeX = Math.min(x, 1 - x);
  const edgeY = Math.min(y, 1 - y);

  if (edgeX < edgeFraction || edgeY < edgeFraction) {
    if (edgeX <= edgeY) return x < 0.5 ? 'left' : 'right';
    return y < 0.5 ? 'top' : 'bottom';
  }
  return 'center';
}
