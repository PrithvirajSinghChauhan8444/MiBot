import React from "react";
import {
  AbsoluteFill,
  Img,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Stage } from "../components/Backdrop";
import { BrowserWindow } from "../components/BrowserWindow";
import { GlassPanel, Kicker, zoomTransform } from "../components/ui";
import { Icon, type IconName } from "../components/Icons";
import { theme } from "../theme";
import { clamp01, easeBetween, easeKeys, spr } from "../lib/motion";

const ZOOM_KEYS = [
  { f: 0, z: 1.14, cx: 800, cy: 452 },
  { f: 46, z: 1.2, cx: 800, cy: 452 },
  { f: 96, z: 0.97, cx: 800, cy: 452 },
  { f: 180, z: 1.01, cx: 800, cy: 452 },
];

const TYPES = [
  { label: "Reports", n: 1, tint: theme.colors.primary },
  { label: "Documents", n: 1, tint: theme.colors.tabby },
  { label: "Diagrams", n: 1, tint: theme.colors.purple },
  { label: "Transcripts", n: 1, tint: theme.colors.greenDeep },
];

const FILES: {
  name: string;
  kind: string;
  tint: string;
  icon: IconName;
  x: number;
  y: number;
  delay: number;
  rot: number;
  z: number;
}[] = [
  {
    name: "weekend_trip_summary.md",
    kind: "Markdown report",
    tint: theme.colors.primary,
    icon: "artifact",
    x: 526,
    y: 244,
    delay: 46,
    rot: -1.6,
    z: 170,
  },
  {
    name: "monthly_budget_flow.excalidraw",
    kind: "Excalidraw diagram",
    tint: theme.colors.purple,
    icon: "layers",
    x: 1168,
    y: 290,
    delay: 52,
    rot: 1.6,
    z: 210,
  },
  {
    name: "november_utility_parsed.pdf",
    kind: "Parsed PDF document",
    tint: theme.colors.tabby,
    icon: "file",
    x: 560,
    y: 612,
    delay: 58,
    rot: 1.2,
    z: 190,
  },
  {
    name: "demo_sync_notes_whisper.txt",
    kind: "Whisper transcript",
    tint: theme.colors.greenDeep,
    icon: "voice",
    x: 1190,
    y: 646,
    delay: 64,
    rot: -1.4,
    z: 150,
  },
];

export const Artifacts: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const whiteIn = 1 - easeBetween(frame, [0, 12], [0, 1], theme.ease.out);
  const whiteOut = easeBetween(frame, [168, 180], [0, 1], theme.ease.in);
  const lift = easeBetween(frame, [42, 78], [0, 1], theme.ease.inOut);

  const scale = easeKeys(frame, [0, 50, 110, 180], [1.035, 0.985, 0.972, 0.985], theme.ease.inOut);
  const ry = easeKeys(frame, [0, 60, 120, 180], [-6, -3, -2.2, -0.9], theme.ease.inOut);
  const rx = easeKeys(frame, [0, 60, 120, 180], [4, 2, 1.8, 0.7], theme.ease.inOut);

  const headIn = spr(frame, fps, 0, theme.spring.snappy);

  return (
    <Stage seed={5} cool={0.2}>
      <AbsoluteFill style={{ perspective: 2300, perspectiveOrigin: "50% 48%" }}>
        <div
          style={{
            position: "absolute",
            inset: 0,
            transformStyle: "preserve-3d",
            transformOrigin: "50% 50%",
            transform: `rotateX(${rx}deg) rotateY(${ry}deg) scale(${scale})`,
          }}
        >
          <div style={{ position: "absolute", left: 60, top: 60, transform: "translateZ(60px)" }}>
            <Kicker>04 — Artifacts</Kicker>
          </div>

          <div
            style={{
              position: "absolute",
              left: 60,
              top: 168,
              width: 370,
              fontFamily: theme.fonts.display,
              fontWeight: 800,
              fontSize: 82,
              lineHeight: 0.95,
              letterSpacing: "-0.05em",
              color: theme.colors.ink,
              opacity: headIn,
              transform: `translateY(${34 * (1 - headIn)}px) translateZ(80px)`,
              filter: headIn < 0.99 ? `blur(${8 * (1 - headIn)}px)` : undefined,
            }}
          >
            Every
            <br />
            result,
            <br />
            <span style={{ color: theme.colors.primary }}>saved.</span>
          </div>

          {/* type chips */}
          <div
            style={{
              position: "absolute",
              left: 60,
              top: 500,
              width: 340,
              display: "flex",
              flexWrap: "wrap",
              gap: 12,
              transform: "translateZ(110px)",
            }}
          >
            {TYPES.map((t, i) => {
              const p = spr(frame, fps, 20 + i * 4, theme.spring.snappy);
              return (
                <div
                  key={t.label}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "12px 18px",
                    borderRadius: 20,
                    background: "rgba(255,255,255,0.74)",
                    border: "1px solid rgba(255,255,255,0.95)",
                    boxShadow: "0 14px 30px -22px rgba(20,40,90,0.35), inset 0 1px 0 rgba(255,255,255,0.9)",
                    opacity: p,
                    transform: `translateY(${16 * (1 - p)}px) scale(${0.9 + 0.1 * p})`,
                  }}
                >
                  <span style={{ width: 12, height: 12, borderRadius: 6, background: t.tint }} />
                  <span
                    style={{
                      fontFamily: theme.fonts.display,
                      fontWeight: 650,
                      fontSize: 26,
                      letterSpacing: "-0.02em",
                      color: theme.colors.ink,
                    }}
                  >
                    {t.label}
                  </span>
                  <span
                    style={{
                      fontFamily: theme.fonts.display,
                      fontWeight: 700,
                      fontSize: 24,
                      color: theme.colors.inkFaint,
                    }}
                  >
                    {t.n}
                  </span>
                </div>
              );
            })}
          </div>

          {/* real artifacts window pushed back as cards lift out */}
          <BrowserWindow
            width={1400}
            height={840}
            url="me2.workspace — artifacts"
            style={{
              position: "absolute",
              left: 460,
              top: 155,
              opacity: 1 - 0.62 * lift,
              transform: `translateY(${26 * lift}px) scale(${1 - 0.06 * lift})`,
              filter: lift > 0.01 ? `blur(${3.5 * lift}px)` : undefined,
              transformOrigin: "50% 50%",
            }}
          >
            <div style={{ position: "absolute", left: 0, top: 0, width: 1400, height: 788, overflow: "hidden" }}>
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  width: 1600,
                  height: 900,
                  transformOrigin: "0 0",
                  transform: zoomTransform(frame, ZOOM_KEYS, 1400, 788, 1600, 900),
                }}
              >
                <Img
                  src={staticFile("captures/artifacts.png")}
                  style={{ width: 1600, height: 900, display: "block" }}
                />
              </div>
            </div>
          </BrowserWindow>

          {/* lifted artifact cards */}
          {FILES.map((f) => {
            const p = spr(frame, fps, f.delay, theme.spring.bouncy);
            return (
              <div
                key={f.name}
                style={{
                  position: "absolute",
                  left: f.x,
                  top: f.y,
                  width: 604,
                  transformOrigin: "50% 50%",
                  opacity: p,
                  transform: `translate(${120 * (1 - p)}px, ${160 * (1 - p)}px) translateZ(${f.z}px) rotate(${f.rot * p}deg) scale(${0.72 + 0.28 * p})`,
                }}
              >
                <GlassPanel
                  strong
                  radius={34}
                  style={{
                    padding: "26px 28px",
                    display: "flex",
                    alignItems: "center",
                    gap: 22,
                    borderTop: `5px solid ${f.tint}`,
                    boxShadow: `${theme.shadow.glass}, 0 26px 60px -34px ${f.tint}66`,
                  }}
                >
                  <div
                    style={{
                      width: 84,
                      height: 84,
                      borderRadius: 26,
                      background: `${f.tint}1f`,
                      color: f.tint,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flex: "none",
                    }}
                  >
                    <Icon name={f.icon} size={44} color={f.tint} strokeWidth={1.9} />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontFamily: theme.fonts.display,
                        fontWeight: 700,
                        fontSize: 27,
                        letterSpacing: "-0.025em",
                        color: theme.colors.ink,
                        lineHeight: 1.15,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {f.name}
                    </div>
                    <div
                      style={{
                        marginTop: 8,
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        fontFamily: theme.fonts.body,
                        fontWeight: 600,
                        fontSize: 22,
                        color: theme.colors.inkDim,
                      }}
                    >
                      <span style={{ width: 9, height: 9, borderRadius: 5, background: f.tint }} />
                      {f.kind}
                    </div>
                  </div>
                </GlassPanel>
              </div>
            );
          })}

          {/* share chip on first card */}
          <div
            style={{
              position: "absolute",
              left: 980,
              top: 402,
              opacity: spr(frame, fps, 82, theme.spring.snappy),
              transform: `translateY(${16 * (1 - spr(frame, fps, 82, theme.spring.snappy))}px) translateZ(230px)`,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "12px 20px",
                borderRadius: 999,
                background: theme.colors.primary,
                color: "#FFFFFF",
                fontFamily: theme.fonts.display,
                fontWeight: 650,
                fontSize: 25,
                letterSpacing: "-0.015em",
                boxShadow: `0 18px 36px -14px ${theme.colors.primary}aa, inset 0 1px 0 rgba(255,255,255,0.35)`,
              }}
            >
              <Icon name="chat" size={24} color="#FFFFFF" />
              Share to Telegram
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </Stage>
  );
};
