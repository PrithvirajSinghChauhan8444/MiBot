import React from "react";
import {
  AbsoluteFill,
  OffthreadVideo,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Stage } from "../components/Backdrop";
import { BrowserWindow } from "../components/BrowserWindow";
import { GlassPanel, Kicker, zoomTransform } from "../components/ui";
import { Icon } from "../components/Icons";
import { theme } from "../theme";
import { clamp01, easeBetween, easeKeys, spr } from "../lib/motion";

const ZOOM_KEYS = [
  { f: 0, z: 1.02, cx: 960, cy: 520 },
  { f: 26, z: 1.02, cx: 960, cy: 520 },
  { f: 60, z: 1.35, cx: 650, cy: 380 },
  { f: 159, z: 1.38, cx: 640, cy: 372 },
];

const CHIPS = [
  { icon: "mail" as const, label: "2 Gmail accounts" },
  { icon: "chat" as const, label: "Private triage chat" },
  { icon: "shield" as const, label: "Drafts wait for your OK" },
];

const Envelope: React.FC<{ frame: number; delay: number; trayY: number }> = ({ frame, delay, trayY }) => {
  const t = easeBetween(frame, [delay, delay + 34], [0, 1], theme.ease.inOut);
  if (t <= 0 || t >= 1) return null;
  const x = 86 + (296 - 86) * t;
  const baseY = 838 + (trayY - 838) * t;
  const y = baseY - Math.sin(Math.PI * t) * 96;
  const rot = -14 + 22 * t;
  const scale = 1 - 0.55 * t;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: 120,
        height: 82,
        transform: `rotate(${rot}deg) scale(${scale})`,
        opacity: Math.min(1, t * 4) * (1 - Math.max(0, (t - 0.86) / 0.14)),
        zIndex: 30,
      }}
    >
      <GlassPanel
        strong
        radius={22}
        style={{
          width: 120,
          height: 82,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          borderTop: `4px solid ${theme.colors.primary}`,
        }}
      >
        <Icon name="mail" size={38} color={theme.colors.primary} strokeWidth={2} />
      </GlassPanel>
    </div>
  );
};

export const GmailWatcher: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const whiteIn = 1 - easeBetween(frame, [0, 10], [0, 1], theme.ease.out);
  const exit = easeBetween(frame, [148, 159], [0, 1], theme.ease.in);

  const scale = easeKeys(frame, [0, 46, 80, 150, 159], [1.03, 0.982, 0.972, 0.98, 0.982], theme.ease.inOut);
  const ry = easeKeys(frame, [0, 60, 159], [-6, -2.8, -1.6], theme.ease.inOut);
  const rx = easeKeys(frame, [0, 60, 159], [4, 2, 1], theme.ease.inOut);

  const headIn = spr(frame, fps, 0, theme.spring.snappy);

  return (
    <Stage seed={6} cool={0.35}>
      <AbsoluteFill style={{ perspective: 2300, perspectiveOrigin: "49% 48%" }}>
        <div
          style={{
            position: "absolute",
            inset: 0,
            transformStyle: "preserve-3d",
            transformOrigin: "50% 50%",
            transform: `translateX(${-180 * exit}px) rotateX(${rx}deg) rotateY(${ry}deg) scale(${scale})`,
            filter: exit > 0 ? `blur(${10 * exit}px)` : undefined,
            opacity: 1 - exit * 0.8,
          }}
        >
          <div style={{ position: "absolute", left: 56, top: 60, transform: "translateZ(60px)" }}>
            <Kicker>05 — Always watching</Kicker>
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 168,
              width: 440,
              fontFamily: theme.fonts.display,
              fontWeight: 800,
              fontSize: 86,
              lineHeight: 0.97,
              letterSpacing: "-0.05em",
              color: theme.colors.ink,
              opacity: headIn,
              transform: `translateY(${34 * (1 - headIn)}px) translateZ(80px)`,
              filter: headIn < 0.99 ? `blur(${8 * (1 - headIn)}px)` : undefined,
            }}
          >
            It watches
            <br />
            your <span style={{ color: theme.colors.primary }}>inbox.</span>
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 396,
              width: 430,
              fontFamily: theme.fonts.body,
              fontWeight: 500,
              fontSize: 32,
              lineHeight: 1.32,
              color: theme.colors.inkDim,
              opacity: spr(frame, fps, 4, theme.spring.smooth),
              transform: "translateZ(80px)",
            }}
          >
            Quietly triages new mail in the background.
          </div>

          {/* chips */}
          <div
            style={{
              position: "absolute",
              left: 56,
              top: 500,
              display: "flex",
              flexDirection: "column",
              gap: 12,
              transform: "translateZ(110px)",
            }}
          >
            {CHIPS.map((c, i) => {
              const p = spr(frame, fps, 24 + i * 5, theme.spring.snappy);
              return (
                <GlassPanel
                  key={c.label}
                  strong
                  radius={22}
                  style={{
                    width: 430,
                    padding: "14px 20px",
                    display: "flex",
                    alignItems: "center",
                    gap: 14,
                    opacity: p,
                    transform: `translateY(${18 * (1 - p)}px)`,
                  }}
                >
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 14,
                      background: theme.colors.primarySoft,
                      color: theme.colors.primary,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name={c.icon} size={24} color={theme.colors.primary} />
                  </div>
                  <span
                    style={{
                      fontFamily: theme.fonts.display,
                      fontWeight: 650,
                      fontSize: 29,
                      letterSpacing: "-0.02em",
                      color: theme.colors.ink,
                    }}
                  >
                    {c.label}
                  </span>
                </GlassPanel>
              );
            })}
          </div>

          {/* tray + envelopes */}
          <div style={{ transform: "translateZ(160px)" }}>
            <div
              style={{
                position: "absolute",
                left: 276,
                top: 786,
                width: 138,
                height: 138,
                borderRadius: "50%",
                background: "rgba(255,255,255,0.78)",
                border: "1px solid rgba(255,255,255,0.95)",
                boxShadow: `${theme.shadow.soft}, 0 0 0 ${10 + 6 * Math.sin(frame / 7)}px rgba(10,132,255,0.08)`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: theme.colors.primary,
                zIndex: 20,
              }}
            >
              <Icon name="mail" size={56} color={theme.colors.primary} strokeWidth={1.8} />
            </div>
            <Envelope frame={frame} delay={66} trayY={846} />
            <Envelope frame={frame} delay={84} trayY={846} />
            <Envelope frame={frame} delay={102} trayY={846} />
            <Envelope frame={frame} delay={120} trayY={846} />
          </div>

          {/* browser window */}
          <BrowserWindow
            width={1320}
            height={794}
            url="me2.workspace — gmail watcher"
            style={{ position: "absolute", left: 540, top: 150 }}
          >
            <div style={{ position: "absolute", left: 0, top: 0, width: 1320, height: 742, overflow: "hidden" }}>
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  width: 1920,
                  height: 1080,
                  transformOrigin: "0 0",
                  transform: zoomTransform(frame, ZOOM_KEYS, 1320, 742, 1920, 1080),
                }}
              >
                <OffthreadVideo
                  src={staticFile("clips/gmail-flow.mp4")}
                  trimBefore={108}
                  muted
                  style={{ width: 1920, height: 1080, display: "block" }}
                />
              </div>
            </div>
          </BrowserWindow>
        </div>
      </AbsoluteFill>
    </Stage>
  );
};
