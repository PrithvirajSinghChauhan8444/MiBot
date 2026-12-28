import type { QuickWidgetRoute } from './SidebarQuickWidget';

export type FlyoutKind = 'recents' | 'more' | 'account' | QuickWidgetRoute;

export const RAIL_FLYOUT_ORDER: readonly FlyoutKind[] = [
  'recents',
  'schedule',
  'artifacts',
  'approvals',
  'daemons',
  'more',
  'account',
];

export interface FlyoutSpec {
  width: number;
  radius: number;
  align: 'center' | 'recents' | 'account';
}

export const FLYOUT_SPECS: Record<FlyoutKind, FlyoutSpec> = {
  recents: { width: 312, radius: 24, align: 'recents' },
  schedule: { width: 300, radius: 20, align: 'center' },
  artifacts: { width: 300, radius: 20, align: 'center' },
  approvals: { width: 300, radius: 20, align: 'center' },
  daemons: { width: 300, radius: 20, align: 'center' },
  more: { width: 220, radius: 20, align: 'center' },
  account: { width: 224, radius: 20, align: 'account' },
};

export interface RectMetrics {
  top: number;
  bottom: number;
  height: number;
}

export interface FlyoutMorphGeometry {
  shellY: number;
  shellWidth: number;
  shellHeight: number;
  borderRadius: number;
}

const SIDEBAR_EDGE_PADDING = 46;

export function getFlyoutDirection(
  from: FlyoutKind | null,
  to: FlyoutKind
): -1 | 0 | 1 {
  if (!from || from === to) return 0;
  const fromIdx = RAIL_FLYOUT_ORDER.indexOf(from);
  const toIdx = RAIL_FLYOUT_ORDER.indexOf(to);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return 0;
  return toIdx > fromIdx ? 1 : -1;
}

export function computeFlyoutMorphGeometry(params: {
  kind: FlyoutKind;
  asideTop: number;
  asideHeight: number;
  anchorRect: RectMetrics;
  contentHeight: number;
}): FlyoutMorphGeometry {
  const { kind, asideTop, asideHeight, anchorRect, contentHeight } = params;
  const spec = FLYOUT_SPECS[kind];
  const maxSubmenuHeight = Math.max(120, Math.round(asideHeight - SIDEBAR_EDGE_PADDING * 2));
  const safeHeight = Math.min(maxSubmenuHeight, Math.max(48, Math.round(contentHeight)));

  const anchorCenterY = anchorRect.top - asideTop + anchorRect.height / 2;

  let idealTop: number;
  if (spec.align === 'account') {
    idealTop = anchorRect.bottom - asideTop + 12 - safeHeight;
  } else if (spec.align === 'recents') {
    idealTop = anchorRect.top - asideTop - 56;
  } else {
    idealTop = anchorCenterY - safeHeight / 2;
  }

  const minTop = SIDEBAR_EDGE_PADDING;
  const maxTop = Math.max(
    minTop,
    Math.round(asideHeight - SIDEBAR_EDGE_PADDING - safeHeight)
  );
  const shellY = Math.round(Math.max(minTop, Math.min(idealTop, maxTop)));

  return {
    shellY,
    shellWidth: spec.width,
    shellHeight: safeHeight,
    borderRadius: spec.radius,
  };
}
