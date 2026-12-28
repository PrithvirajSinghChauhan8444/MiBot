import React, { useId } from 'react';

const NOTCH_WIDTH = 62;
const CURVE_SPAN = 46;

interface SidebarNotchSurfaceProps {
  height: number;
}

export const SidebarNotchSurface: React.FC<SidebarNotchSurfaceProps> = ({
  height,
}) => {
  const uid = useId().replace(/:/g, '');
  const sheenGradId = `me2-notch-sheen-${uid}`;

  const safeHeight = Math.max(height || 500, 140);
  const span = Math.min(CURVE_SPAN, Math.floor((safeHeight - 20) / 2));

  const fillPath = [
    `M 0 0`,
    `C 0 20 ${NOTCH_WIDTH} 22 ${NOTCH_WIDTH} ${span}`,
    `L ${NOTCH_WIDTH} ${safeHeight - span}`,
    `C ${NOTCH_WIDTH} ${safeHeight - 22} 0 ${safeHeight - 20} 0 ${safeHeight}`,
    `Z`,
  ].join(' ');

  const strokePath = [
    `M 0.5 0`,
    `C 0.5 20 ${NOTCH_WIDTH - 0.5} 22 ${NOTCH_WIDTH - 0.5} ${span}`,
    `L ${NOTCH_WIDTH - 0.5} ${safeHeight - span}`,
    `C ${NOTCH_WIDTH - 0.5} ${safeHeight - 22} 0.5 ${safeHeight - 20} 0.5 ${safeHeight}`,
  ].join(' ');

  const backdropPath = [
    `M 0 0`,
    `L 2 0`,
    `C 2 20 ${NOTCH_WIDTH + 2} 22 ${NOTCH_WIDTH + 2} ${span}`,
    `L ${NOTCH_WIDTH + 2} ${safeHeight - span}`,
    `C ${NOTCH_WIDTH + 2} ${safeHeight - 22} 2 ${safeHeight - 20} 2 ${safeHeight}`,
    `L 0 ${safeHeight}`,
    `Z`,
  ].join(' ');

  return (
    <div className="me2-sidebar__surface" aria-hidden="true">
      <div
        className="me2-sidebar__notch-backdrop"
        style={{ clipPath: `path('${backdropPath}')` }}
      />
      <svg
        className="me2-sidebar__notch-svg"
        viewBox={`0 0 ${NOTCH_WIDTH} ${safeHeight}`}
        width={NOTCH_WIDTH}
        height={safeHeight}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id={sheenGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(255, 255, 255, 0.12)" />
            <stop offset="28%" stopColor="rgba(255, 255, 255, 0.02)" />
            <stop offset="72%" stopColor="rgba(255, 255, 255, 0.01)" />
            <stop offset="100%" stopColor="rgba(255, 255, 255, 0.06)" />
          </linearGradient>
        </defs>
        <path d={fillPath} fill="var(--me2-notch-svg-fill, var(--me2-notch-fill))" />
        <path d={fillPath} fill={`url(#${sheenGradId})`} />
        <path
          d={strokePath}
          stroke="var(--me2-notch-stroke)"
          strokeWidth="1"
        />
      </svg>
    </div>
  );
};

interface SubmenuDropBridgeProps {
  state?: 'open' | 'closing';
  embedded?: boolean;
}

export const SubmenuDropBridge: React.FC<SubmenuDropBridgeProps> = ({
  state = 'open',
  embedded = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const fillGradId = `me2-bridge-fill-${uid}`;
  const strokeGradId = `me2-bridge-stroke-${uid}`;

  const svg = (
    <svg
      viewBox="0 0 17 64"
      width="17"
      height="64"
      preserveAspectRatio="none"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient
          id={fillGradId}
          gradientUnits="userSpaceOnUse"
          x1="1"
          y1="0"
          x2="16"
          y2="0"
        >
          <stop offset="0%" stopColor="var(--me2-notch-fill)" />
          <stop offset="100%" stopColor="var(--me2-sidebar-rail-fill)" />
        </linearGradient>
        <linearGradient
          id={strokeGradId}
          gradientUnits="userSpaceOnUse"
          x1="1"
          y1="0"
          x2="16"
          y2="0"
        >
          <stop offset="0%" stopColor="var(--me2-notch-stroke)" />
          <stop offset="100%" stopColor="var(--me2-sidebar-rail-stroke)" />
        </linearGradient>
      </defs>
      <path
        d="M0 0 L1 0 C1 10 16 10 16 0 L17 0 L17 64 L16 64 C16 54 1 54 1 64 L0 64 Z"
        fill={`url(#${fillGradId})`}
      />
      <path
        d="M1 0 C1 10 16 10 16 0"
        stroke={`url(#${strokeGradId})`}
        strokeWidth="1"
      />
      <path
        d="M1 64 C1 54 16 54 16 64"
        stroke={`url(#${strokeGradId})`}
        strokeWidth="1"
      />
    </svg>
  );

  if (embedded) {
    return (
      <span
        className="me2-sidebar__submenu-bridge-inner"
        data-state={state}
      >
        {svg}
      </span>
    );
  }

  return (
    <span
      className="me2-sidebar__submenu-bridge"
      data-state={state}
      aria-hidden="true"
    >
      {svg}
    </span>
  );
};
