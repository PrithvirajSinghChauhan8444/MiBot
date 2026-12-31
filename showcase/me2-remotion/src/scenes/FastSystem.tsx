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
import { easeBetween, easeKeys, spr } from "../lib/motion";

const ZOOM_KEYS = [
  { f: 0, z: 1.06, cx: 960, cy: 540 },
  { f: 14, z: 1.08, cx: 980, cy: 520 },
  { f: 26, z: 1.38, cx: 930, cy: 515 },
  { f: 100, z: 1.42, cx: 910, cy: 530 },
  { f: 116, z: 1.46, cx: 880, cy: 520 },
  { f: 156, z: 1.48, cx: 870, cy: 525 },
];

const CHIPS = [
  { icon: "folder" as const, label: "Folders & files" },
  { icon: "file" as const, label: "PDFs · Word · Sheets" },
  { icon: "voice" as const, label: "Voice notes → text" },
  { icon: "shield" as const, label: "Shell commands · ask first" },
];

export const FastSystem: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const scale = easeKeys(frame, [0, 44, 156], [1.03, 0.985, 0.978], theme.ease.inOut);
  const rx = easeKeys(frame, [0, 60, 156], [4, 2, 1.2], theme.ease.inOut);
  const ry = easeKeys(frame, [0, 60, 156], [-6, -3, -1.4], theme.ease.inOut);
  const headIn = spr(frame, fps, 0, theme.spring.snappy);
  const subIn = spr(frame, fps, 5, theme.spring.smooth);

  const pending = frame >= 26 && frame < 112;
  const approved = frame >= 112;
  const ring = pending ? 0.32 + 0.14 * Math.sin(frame / 5) : 0;
  const greenFlash = frame >= 112 && frame < 146 ? 1 - easeBetween(frame, [112, 146], [0, 1], theme.ease.out) : 0;

  return (
    <Stage seed={3} cool={0.25}>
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
          <div style={{ position: "absolute", left: 56, top: 56, transform: "translateZ(60px)" }}>
            <Kicker>02 — System handling</Kicker>
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 148,
              width: 450,
              fontFamily: theme.fonts.display,
              fontWeight: 800,
              fontSize: 74,
              lineHeight: 0.98,
              letterSpacing: "-0.05em",
              color: theme.colors.ink,
              opacity: headIn,
              transform: `translateY(${30 * (1 - headIn)}px) translateZ(80px)`,
              filter: headIn < 0.99 ? `blur(${8 * (1 - headIn)}px)` : undefined,
            }}
          >
            Files, docs,
            <br />
            <span style={{ color: theme.colors.primary }}>commands.</span>
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 320,
              width: 440,
              fontFamily: theme.fonts.body,
              fontWeight: 500,
              fontSize: 28,
              lineHeight: 1.34,
              color: theme.colors.inkDim,
              opacity: subIn,
              transform: `translateY(${16 * (1 - subIn)}px) translateZ(80px)`,
            }}
          >
            Sorts local folders, parses PDFs and spreadsheets, transcribes voice notes — and runs system commands only with your OK.
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 500,
              display: "flex",
              flexDirection: "column",
              gap: 10,
              transform: "translateZ(120px)",
            }}
          >
            {CHIPS.map((c, i) => {
              const p = spr(frame, fps, 12 + i * 4, theme.spring.snappy);
              return (
                <GlassPanel
                  key={c.label}
                  strong
                  radius={20}
                  style={{
                    width: 430,
                    padding: "11px 18px",
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    opacity: p,
                    transform: `translateX(${-22 * (1 - p)}px)`,
                  }}
                >
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 12,
                      background: theme.colors.primarySoft,
                      color: theme.colors.primary,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flex: "none",
                    }}
                  >
                    <Icon name={c.icon} size={22} color={theme.colors.primary} />
                  </div>
                  <span
                    style={{
                      fontFamily: theme.fonts.display,
                      fontWeight: 650,
                      fontSize: 26,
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

          {/* tiny terminal snippet */}
          <div
            style={{
              position: "absolute",
              left: 56,
              top: 792,
              width: 430,
              opacity: spr(frame, fps, 30, theme.spring.snappy),
              transform: `translateY(${18 * (1 - spr(frame, fps, 30, theme.spring.snappy))}px) translateZ(140px)`,
            }}
          >
            <GlassPanel strong radius={22} style={{ padding: "14px 18px", background: "rgba(15,23,42,0.9)", border: "1px solid rgba(255,255,255,0.12)", boxShadow: theme.shadow.card }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ color: "#6AB7F5", fontFamily: "ui-monospace, Menlo, monospace", fontSize: 20, fontWeight: 700 }}>›</span>
                <span style={{ color: "#EAF2FF", fontFamily: "ui-monospace, Menlo, monospace", fontSize: 18, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", flex: 1 }}>
                  mv ~/Downloads/*.pdf ~/Documents/
                </span>
              </div>
              <div style={{ marginTop: 9, display: "flex", alignItems: "center", gap: 8, color: "#9CCBF5", fontFamily: theme.fonts.body, fontWeight: 600, fontSize: 18 }}>
                <span style={{ width: 8, height: 8, borderRadius: 4, background: approved ? theme.colors.green : "#6AB7F5" }} />
                {approved ? "Approved — running safely" : "Waiting for your approval"}
              </div>
            </GlassPanel>
          </div>

          {/* browser window with real system flow */}
          <BrowserWindow
            width={1360}
            height={817}
            url="me2.workspace — organize files"
            style={{
              position: "absolute",
              left: 480,
              top: 155,
              boxShadow: `${theme.shadow.glass}, 0 0 0 ${pending ? 5 : 0}px rgba(10,132,255,${ring}), 0 0 0 ${greenFlash > 0 ? 8 * greenFlash : 0}px rgba(48,209,88,${greenFlash * 0.8})`,
            }}
          >
            <div style={{ position: "absolute", left: 0, top: 0, width: 1360, height: 765, overflow: "hidden" }}>
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  width: 1920,
                  height: 1080,
                  transformOrigin: "0 0",
                  transform: zoomTransform(frame, ZOOM_KEYS, 1360, 765, 1920, 1080),
                }}
              >
                <OffthreadVideo
                  src={staticFile("clips/system-flow.mp4")}
                  trimBefore={120}
                  playbackRate={1.2}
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
