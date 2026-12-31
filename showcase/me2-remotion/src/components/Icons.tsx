import React from "react";

type IconName =
  | "mail"
  | "calendar"
  | "folder"
  | "artifact"
  | "mic"
  | "voice"
  | "browser"
  | "phone"
  | "desktop"
  | "shield"
  | "clock"
  | "chat"
  | "spark"
  | "check"
  | "lock"
  | "arrow"
  | "search"
  | "bolt"
  | "layers"
  | "file"
  | "grid";

const paths: Record<IconName, React.ReactNode> = {
  mail: (
    <>
      <rect x="3.5" y="5.5" width="17" height="13" rx="3.5" />
      <path d="M4.5 7.5l7.5 5.5 7.5-5.5" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3.5" />
      <path d="M3.5 10h17M8 3.5v3M16 3.5v3" />
      <circle cx="8.5" cy="14.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="12.5" cy="14.5" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  folder: (
    <>
      <path d="M3.5 7.5a3 3 0 013-3h4l2 2.5h5a3 3 0 013 3v7a3 3 0 01-3 3h-11a3 3 0 01-3-3z" />
    </>
  ),
  artifact: (
    <>
      <path d="M7 3.5h7l4 4V18a2.5 2.5 0 01-2.5 2.5h-8.5A2.5 2.5 0 014.5 18V6A2.5 2.5 0 017 3.5z" />
      <path d="M14 3.5V8h4M8 12.5h8M8 16h5" />
    </>
  ),
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5v3M8.5 20.5h7" />
    </>
  ),
  voice: (
    <>
      <path d="M4 10v4M8 7v10M12 4.5v15M16 8v8M20 10.5v3" strokeLinecap="round" />
    </>
  ),
  browser: (
    <>
      <rect x="3" y="4.5" width="18" height="15" rx="3.5" />
      <path d="M3 9h18M6.5 7h.01M9.5 7h.01" />
    </>
  ),
  phone: (
    <>
      <rect x="6.5" y="2.5" width="11" height="19" rx="3.5" />
      <path d="M10.5 18.5h3" />
    </>
  ),
  desktop: (
    <>
      <rect x="3" y="4" width="18" height="12.5" rx="3" />
      <path d="M9 20h6M12 16.5V20" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3l7 2.8v5.4c0 4.5-2.9 8-7 9.8-4.1-1.8-7-5.3-7-9.8V5.8z" />
      <path d="M8.8 12l2.3 2.3 4.3-4.5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  chat: (
    <>
      <path d="M4 6.5A3.5 3.5 0 017.5 3h9A3.5 3.5 0 0120 6.5v5a3.5 3.5 0 01-3.5 3.5H11l-4.5 3.5v-3.5h-.5A2 2 0 014 12.5z" />
      <path d="M8.5 9.5h7M8.5 12.5h4" />
    </>
  ),
  spark: (
    <>
      <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="3" />
      <path d="M8 10.5V8a4 4 0 018 0v2.5" />
    </>
  ),
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L20 20" />
    </>
  ),
  bolt: <path d="M13 2.5L5.5 13H11l-1 8.5L18 10h-5.5z" />,
  layers: (
    <>
      <path d="M12 3.5l8.5 4.5L12 12.5 3.5 8z" />
      <path d="M3.5 12L12 16.5 20.5 12M3.5 16L12 20.5 20.5 16" />
    </>
  ),
  file: (
    <>
      <path d="M7 3.5h7l4 4V18a2.5 2.5 0 01-2.5 2.5h-8.5A2.5 2.5 0 014.5 18V6A2.5 2.5 0 017 3.5z" />
      <path d="M14 3.5V8h4" />
    </>
  ),
  grid: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="2" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="2" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="2" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2" />
    </>
  ),
};

export const Icon: React.FC<{
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
  style?: React.CSSProperties;
}> = ({ name, size = 36, color = "currentColor", strokeWidth = 1.9, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ flex: "none", ...style }}
  >
    {paths[name]}
  </svg>
);

export type { IconName };
