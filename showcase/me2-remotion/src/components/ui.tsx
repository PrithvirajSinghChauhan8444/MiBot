import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { theme } from "../theme";
import { easeBetween, spr } from "../lib/motion";

export const GlassPanel: React.FC<{
  children?: React.ReactNode;
  style?: React.CSSProperties;
  strong?: boolean;
  radius?: number;
  className?: string;
}> = ({ children, style, strong = false, radius = 32, className }) => (
  <div
    className={className}
    style={{
      background: strong
        ? "linear-gradient(180deg, rgba(255,255,255,0.94), rgba(255,255,255,0.82))"
        : theme.colors.panel,
      backdropFilter: "blur(26px) saturate(1.35)",
      WebkitBackdropFilter: "blur(26px) saturate(1.35)",
      border: "1px solid rgba(255,255,255,0.95)",
      boxShadow: `${theme.shadow.glass}, inset 0 1px 0 rgba(255,255,255,0.95)`,
      borderRadius: radius,
      ...style,
    }}
  >
    {children}
  </div>
);

export const Chip: React.FC<{
  children: React.ReactNode;
  color?: string;
  filled?: boolean;
  size?: number;
  icon?: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ children, color = theme.colors.primary, filled = false, size = 28, icon, style }) => (
  <div
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 10,
      padding: size > 28 ? "12px 22px" : "9px 18px",
      borderRadius: 999,
      fontFamily: theme.fonts.display,
      fontWeight: 650,
      fontSize: size,
      letterSpacing: "-0.015em",
      color: filled ? "#FFFFFF" : color,
      background: filled ? color : "rgba(255,255,255,0.78)",
      border: filled ? "1px solid rgba(255,255,255,0.2)" : `1px solid ${color}26`,
      boxShadow: filled
        ? `0 10px 24px -10px ${color}99, inset 0 1px 0 rgba(255,255,255,0.35)`
        : "0 8px 22px -14px rgba(20,40,90,0.35), inset 0 1px 0 rgba(255,255,255,0.9)",
      whiteSpace: "nowrap",
      ...style,
    }}
  >
    {icon}
    {children}
  </div>
);

export const Kicker: React.FC<{
  children: React.ReactNode;
  color?: string;
  style?: React.CSSProperties;
}> = ({ children, color = theme.colors.primary, style }) => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      gap: 14,
      fontFamily: theme.fonts.display,
      fontWeight: 700,
      fontSize: 30,
      letterSpacing: "0.14em",
      textTransform: "uppercase",
      color,
      ...style,
    }}
  >
    <span
      style={{
        width: 34,
        height: 4,
        borderRadius: 2,
        background: color,
        display: "inline-block",
      }}
    />
    {children}
  </div>
);

export const WordReveal: React.FC<{
  text: string;
  delay?: number;
  per?: number;
  style?: React.CSSProperties;
  wordStyle?: (index: number, word: string) => React.CSSProperties;
  accentWords?: Record<string, string>;
}> = ({ text, delay = 0, per = 3, style, wordStyle, accentWords }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        columnGap: 0.24 * parseFloat(String(style?.fontSize ?? 100)) || 20,
        rowGap: 4,
        ...style,
      }}
    >
      {text.split(" ").map((word, i) => {
        const p = spr(frame, fps, delay + i * per, theme.spring.snappy);
        const clean = word.replace(/[.,!?]/g, "");
        const accent = accentWords?.[clean];
        return (
          <span
            key={`${word}-${i}`}
            style={{
              display: "inline-block",
              opacity: p,
              transform: `translateY(${30 * (1 - p)}px) scale(${0.94 + 0.06 * p})`,
              filter: p < 0.99 ? `blur(${7 * (1 - p)}px)` : undefined,
              color: accent ?? undefined,
              ...(wordStyle ? wordStyle(i, word) : {}),
            }}
          >
            {word}
          </span>
        );
      })}
    </div>
  );
};

export const CursorArrow: React.FC<{
  x: number;
  y: number;
  size?: number;
  opacity?: number;
  scale?: number;
  click?: number; // 0..1 pulse
  tint?: string;
}> = ({ x, y, size = 56, opacity = 1, scale = 1, click = 0, tint = theme.colors.primary }) => {
  const ringScale = 0.4 + click * 1.4;
  const ringOpacity = click > 0 && click < 1 ? (1 - click) * 0.85 : 0;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: size,
        height: size,
        opacity,
        transform: `scale(${scale})`,
        transformOrigin: "top left",
        pointerEvents: "none",
        filter: "drop-shadow(0 6px 10px rgba(8,14,30,0.3))",
        zIndex: 40,
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 6,
          top: 4,
          width: size * 0.72,
          height: size * 0.72,
          borderRadius: "50%",
          border: `4px solid ${tint}`,
          opacity: ringOpacity,
          transform: `scale(${ringScale})`,
        }}
      />
      <svg viewBox="0 0 56 56" width={size} height={size}>
        <path
          d="M10 6 L10 44 L20.5 34.5 L28 51 L35.5 47.5 L28 31.5 L42 30.5 Z"
          fill="#FFFFFF"
          stroke="#0B1220"
          strokeWidth="3.2"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};

/** CSS helper for skeleton-free image zoom inside a clipped window. */
export const zoomTransform = (
  frame: number,
  keys: { f: number; z: number; cx: number; cy: number }[],
  contentW: number,
  contentH: number,
  sourceW = 1920,
  sourceH = 1080
) => {
  const f = keys[0].f;
  let z = keys[0].z;
  let cx = keys[0].cx;
  let cy = keys[0].cy;
  if (frame >= keys[keys.length - 1].f) {
    const k = keys[keys.length - 1];
    z = k.z;
    cx = k.cx;
    cy = k.cy;
  } else {
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i];
      const b = keys[i + 1];
      if (frame >= a.f && frame <= b.f) {
        const t = (frame - a.f) / (b.f - a.f);
        const eased = theme.ease.inOut(t);
        z = a.z + (b.z - a.z) * eased;
        cx = a.cx + (b.cx - a.cx) * eased;
        cy = a.cy + (b.cy - a.cy) * eased;
        break;
      }
    }
  }
  const base = contentW / sourceW;
  const tx = contentW / 2 - cx * base * z;
  const ty = contentH / 2 - cy * base * z;
  return `translate(${tx}px, ${ty}px) scale(${base * z})`;
};

export const useSpringStyle = (delay: number, opts?: Parameters<typeof spr>[3]) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spr(frame, fps, delay, opts);
  return p;
};
