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
  { f: 60, z: 1.12, cx: 908, cy: 500 },
  { f: 156, z: 1.16, cx: 914, cy: 492 },
];

const CRON = [
  { schedule: "0 9 * * 1-5", name: "Morning standup", meta: "12 runs" },
  { schedule: "0 8 * * *", name: "Overnight inbox digest", meta: "34 runs" },
];

export const Scheduler: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = 1 - easeBetween(frame, [0, 16], [0, 1], theme.ease.out);
  const whiteOut = easeBetween(frame, [144, 156], [0, 1], theme.ease.in);
  const whiteIn = 1 - easeBetween(frame, [0, 8], [0, 1], theme.ease.out);

  const scale = easeKeys(frame, [0, 46, 84, 144, 156], [1.025, 0.982, 0.972, 0.98, 0.985], theme.ease.inOut);
  const ry = easeKeys(frame, [0, 60, 156], [-6, -2.8, -1.5], theme.ease.inOut);
  const rx = easeKeys(frame, [0, 60, 156], [4, 2, 1], theme.ease.inOut);

  const headIn = spr(frame, fps, 0, theme.spring.snappy);
  const statIn = spr(frame, fps, 22, theme.spring.snappy);
  const runs = Math.round(easeBetween(frame, [18, 62], [0, 46], theme.ease.out));

  return (
    <Stage seed={7} cool={0.3}>
      <AbsoluteFill style={{ perspective: 2300, perspectiveOrigin: "49% 48%" }}>
        <div
          style={{
            position: "absolute",
            inset: 0,
            transformStyle: "preserve-3d",
            transformOrigin: "50% 50%",
            transform: `translateX(${170 * enter}px) rotateX(${rx}deg) rotateY(${ry}deg) scale(${scale})`,
            filter: enter > 0.01 ? `blur(${10 * enter}px)` : undefined,
          }}
        >
          <div style={{ position: "absolute", left: 56, top: 60, transform: "translateZ(60px)" }}>
            <Kicker>05 — Always running</Kicker>
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 162,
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
            It keeps
            <br />
            <span style={{ color: theme.colors.primary }}>running.</span>
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 380,
              width: 450,
              fontFamily: theme.fonts.body,
              fontWeight: 500,
              fontSize: 31,
              lineHeight: 1.32,
              color: theme.colors.inkDim,
              opacity: spr(frame, fps, 14, theme.spring.smooth),
              transform: "translateZ(80px)",
            }}
          >
            Alarms, routines, and long-running tasks — supervised in the background.
          </div>

          {/* big counter */}
          <div
            style={{
              position: "absolute",
              left: 56,
              top: 544,
              display: "flex",
              alignItems: "baseline",
              gap: 18,
              opacity: statIn,
              transform: `translateY(${22 * (1 - statIn)}px) translateZ(140px)`,
            }}
          >
            <span
              style={{
                fontFamily: theme.fonts.display,
                fontWeight: 800,
                fontSize: 128,
                lineHeight: 0.9,
                letterSpacing: "-0.06em",
                color: theme.colors.primary,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {runs}
            </span>
            <div>
              <div
                style={{
                  fontFamily: theme.fonts.display,
                  fontWeight: 700,
                  fontSize: 38,
                  letterSpacing: "-0.03em",
                  color: theme.colors.ink,
                  lineHeight: 1,
                }}
              >
                runs
              </div>
              <div
                style={{
                  marginTop: 6,
                  fontFamily: theme.fonts.body,
                  fontWeight: 600,
                  fontSize: 25,
                  color: theme.colors.inkDim,
                }}
              >
                2 scheduled · 2 active
              </div>
            </div>
          </div>

          {/* cron card */}
          <div
            style={{
              position: "absolute",
              left: 56,
              top: 710,
              width: 452,
              transform: "translateZ(130px)",
            }}
          >
            {CRON.map((c, i) => {
              const p = spr(frame, fps, 56 + i * 6, theme.spring.snappy);
              return (
                <GlassPanel
                  key={c.name}
                  strong
                  radius={24}
                  style={{
                    padding: "15px 20px",
                    marginBottom: 12,
                    display: "flex",
                    alignItems: "center",
                    gap: 14,
                    opacity: p,
                    transform: `translateX(${-24 * (1 - p)}px)`,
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
                      flex: "none",
                    }}
                  >
                    <Icon name="clock" size={25} color={theme.colors.primary} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontFamily: theme.fonts.display,
                        fontWeight: 700,
                        fontSize: 25,
                        letterSpacing: "-0.02em",
                        color: theme.colors.ink,
                        lineHeight: 1.1,
                      }}
                    >
                      {c.name}
                    </div>
                    <div
                      style={{
                        marginTop: 3,
                        fontFamily: theme.fonts.body,
                        fontWeight: 500,
                        fontSize: 20,
                        color: theme.colors.inkDim,
                      }}
                    >
                      <span style={{ color: theme.colors.primaryDeep, fontWeight: 700 }}>{c.schedule}</span>
                      {"  ·  "}
                      {c.meta}
                    </div>
                  </div>
                </GlassPanel>
              );
            })}
          </div>

          {/* tmux chip */}
          <div
            style={{
              position: "absolute",
              left: 56,
              top: 902,
              opacity: spr(frame, fps, 86, theme.spring.snappy),
              transform: `translateY(${16 * (1 - spr(frame, fps, 86, theme.spring.snappy))}px) translateZ(150px)`,
            }}
          >
            <GlassPanel
              strong
              radius={24}
              style={{
                width: 452,
                padding: "14px 20px",
                display: "flex",
                alignItems: "center",
                gap: 14,
              }}
            >
              <img
                src={staticFile("icons/tmux.svg")}
                style={{ width: 42, height: 42, objectFit: "contain" }}
              />
              <div>
                <div
                  style={{
                    fontFamily: theme.fonts.display,
                    fontWeight: 700,
                    fontSize: 25,
                    letterSpacing: "-0.02em",
                    color: theme.colors.ink,
                    lineHeight: 1.1,
                  }}
                >
                  tmux session manager
                </div>
                <div
                  style={{
                    marginTop: 3,
                    fontFamily: theme.fonts.body,
                    fontWeight: 500,
                    fontSize: 20,
                    color: theme.colors.inkDim,
                  }}
                >
                  Long-running commands, supervised
                </div>
              </div>
            </GlassPanel>
          </div>

          <BrowserWindow
            width={1320}
            height={794}
            url="me2.workspace — scheduler daemon"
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
                  src={staticFile("clips/scheduler-flow.mp4")}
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
