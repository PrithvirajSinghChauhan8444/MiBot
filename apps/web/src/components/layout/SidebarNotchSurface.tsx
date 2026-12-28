import React, { useId } from 'react';

interface SidebarNotchSurfaceProps {
  height: number;
}

export const SidebarNotchSurface: React.FC<SidebarNotchSurfaceProps> = () => (
  <div className="me2-sidebar__surface me2-sidebar__dock-surface" aria-hidden="true" />
);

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
