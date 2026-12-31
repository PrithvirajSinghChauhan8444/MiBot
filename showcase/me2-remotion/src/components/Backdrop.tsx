import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { theme } from "../theme";

const Grain: React.FC = () => {
  const frame = useCurrentFrame();
  const noise = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='220' height='220' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E")`;
  return (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        backgroundImage: noise,
        backgroundSize: "220px",
        backgroundPosition: `${(frame * 7) % 220}px ${(frame * 13) % 220}px`,
        opacity: 0.052,
        mixBlendMode: "multiply",
        zIndex: 60,
      }}
    />
  );
};

const Vignette: React.FC = () => (
  <AbsoluteFill
    style={{
      pointerEvents: "none",
      background:
        "radial-gradient(ellipse at 50% 46%, transparent 56%, rgba(15,23,42,0.10) 100%)",
      zIndex: 61,
    }}
  />
);

const Grade: React.FC = () => (
  <AbsoluteFill style={{ pointerEvents: "none", zIndex: 59 }}>
    <AbsoluteFill
      style={{
        backgroundColor: theme.colors.primary,
        mixBlendMode: "soft-light",
        opacity: 0.09,
      }}
    />
    <AbsoluteFill
      style={{
        background:
          "linear-gradient(180deg, rgba(255,255,255,0.35), transparent 24%, transparent 78%, rgba(15,23,42,0.06))",
      }}
    />
  </AbsoluteFill>
);

export const Backdrop: React.FC<{ seed?: number; cool?: number; grid?: boolean }> = ({
  seed = 0,
  cool = 0,
  grid = true,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const d1 = Math.sin(t * 0.32 + seed) * 56;
  const d2 = Math.cos(t * 0.26 + seed * 1.7) * 48;
  const d3 = Math.sin(t * 0.21 + seed * 0.6 + 1.4) * 40;

  return (
    <AbsoluteFill style={{ backgroundColor: theme.colors.bg, overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          background: `linear-gradient(135deg, rgba(255,255,255,0.9) 0%, rgba(245,245,247,0.2) 40%, rgba(232,241,255,${0.45 + cool * 0.2}) 100%)`,
        }}
      />
      {/* Mesh blobs */}
      <div
        style={{
          position: "absolute",
          width: 1280,
          height: 1280,
          borderRadius: "50%",
          top: -540 + d1,
          left: -360 + d1 * 0.6,
          filter: "blur(90px)",
          background: `radial-gradient(circle, ${theme.colors.primary}30, transparent 62%)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 1080,
          height: 1080,
          borderRadius: "50%",
          bottom: -520 + d2,
          right: -280 - d2 * 0.5,
          filter: "blur(100px)",
          background: "radial-gradient(circle, rgba(191,90,242,0.16), transparent 64%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 920,
          height: 920,
          borderRadius: "50%",
          top: 280 + d3,
          right: 340 + d2 * 0.4,
          filter: "blur(110px)",
          background: "radial-gradient(circle, rgba(48,209,88,0.11), transparent 62%)",
        }}
      />
      {/* Blueprint grid */}
      {grid && (
        <AbsoluteFill
          style={{
            backgroundImage: `linear-gradient(90deg, rgba(15,23,42,0.05) 1px, transparent 1px), linear-gradient(0deg, rgba(15,23,42,0.05) 1px, transparent 1px)`,
            backgroundSize: "68px 68px",
            backgroundPosition: `${-((t * 3) % 68)}px ${-((t * 2) % 68)}px`,
            maskImage:
              "radial-gradient(ellipse 78% 72% at 50% 48%, rgba(0,0,0,0.9), rgba(0,0,0,0.15) 100%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 78% 72% at 50% 48%, rgba(0,0,0,0.9), rgba(0,0,0,0.15) 100%)",
          }}
        />
      )}
      {/* Dot matrix */}
      <AbsoluteFill
        style={{
          backgroundImage:
            "radial-gradient(rgba(15,23,42,0.10) 1px, transparent 1.2px)",
          backgroundSize: "24px 24px",
          backgroundPosition: `${(t * 5) % 24}px ${(t * 3) % 24}px`,
          opacity: 0.25,
          maskImage:
            "radial-gradient(ellipse 60% 60% at 50% 45%, transparent 20%, rgba(0,0,0,0.75) 100%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 60% 60% at 50% 45%, transparent 20%, rgba(0,0,0,0.75) 100%)",
        }}
      />
    </AbsoluteFill>
  );
};

export const Stage: React.FC<{
  children: React.ReactNode;
  seed?: number;
  cool?: number;
  grid?: boolean;
}> = ({ children, seed = 0, cool = 0, grid = true }) => (
  <AbsoluteFill style={{ overflow: "hidden" }}>
    <Backdrop seed={seed} cool={cool} grid={grid} />
    <AbsoluteFill style={{ zIndex: 10 }}>{children}</AbsoluteFill>
    <Grade />
    <Grain />
    <Vignette />
  </AbsoluteFill>
);

export { Grain, Vignette, Grade };
