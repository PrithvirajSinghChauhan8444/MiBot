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
  { f: 0, z: 1.18, cx: 980, cy: 470 },
  { f: 60, z: 1.22, cx: 1000, cy: 450 },
  { f: 82, z: 1.18, cx: 1000, cy: 450 },
  { f: 124, z: 1.02, cx: 960, cy: 520 },
  { f: 176, z: 1.06, cx: 1010, cy: 500 },
  { f: 210, z: 1.08, cx: 1010, cy: 500 },
];

const STATS = [
  { n: 4, label: "upcoming", icon: "calendar" as const, tint: theme.colors.primary },
  { n: 3, label: "tasks", icon: "check" as const, tint: theme.colors.ink },
  { n: 2, label: "classes", icon: "grid" as const, tint: theme.colors.ink },
];

const EventCard: React.FC<{
  frame: number;
  delay: number;
  x: number;
  y: number;
  rotate: number;
  tint: string;
  title: string;
  sub: string;
  time: string;
  z: number;
}> = ({ frame, delay, x, y, rotate, tint, title, sub, time, z }) => {
  const { fps } = useVideoConfig();
  const p = spr(frame, fps, delay, theme.spring.bouncy);
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        opacity: p,
        transform: `translateY(${36 * (1 - p)}px) translateZ(${z}px) rotate(${rotate * (0.6 + 0.4 * p)}deg) scale(${0.86 + 0.14 * p})`,
        transformOrigin: "50% 50%",
      }}
    >
      <GlassPanel
        strong
        radius={28}
        style={{
          width: 420,
          padding: "20px 22px",
          display: "flex",
          gap: 16,
          alignItems: "center",
          borderLeft: `6px solid ${tint}`,
        }}
      >
        <div
          style={{
            width: 54,
            height: 54,
            borderRadius: 18,
            background: `${tint}18`,
            color: tint,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flex: "none",
          }}
        >
          <Icon name="calendar" size={30} color={tint} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontFamily: theme.fonts.display,
              fontWeight: 700,
              fontSize: 28,
              letterSpacing: "-0.025em",
              color: theme.colors.ink,
              lineHeight: 1.1,
            }}
          >
            {title}
          </div>
          <div
            style={{
              marginTop: 4,
              fontFamily: theme.fonts.body,
              fontWeight: 500,
              fontSize: 21,
              color: theme.colors.inkDim,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {time} · {sub}
          </div>
        </div>
      </GlassPanel>
    </div>
  );
};

export const Schedule: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const whiteIn = 1 - easeBetween(frame, [0, 12], [0, 1], theme.ease.out);
  const whiteOut = easeBetween(frame, [198, 210], [0, 1], theme.ease.in);

  const scale = easeKeys(frame, [0, 48, 130, 210], [1.035, 0.985, 0.975, 0.985], theme.ease.inOut);
  const ry = easeKeys(frame, [0, 60, 130, 210], [-6, -3, -2.2, -1], theme.ease.inOut);
  const rx = easeKeys(frame, [0, 60, 130, 210], [4.2, 2.2, 1.8, 0.8], theme.ease.inOut);

  const headlineIn = spr(frame, fps, 0, theme.spring.snappy);

  return (
    <Stage seed={4} cool={0.15}>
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
            <Kicker>03 — Schedule</Kicker>
          </div>

          {/* headline */}
          <div
            style={{
              position: "absolute",
              left: 60,
              top: 172,
              width: 370,
              fontFamily: theme.fonts.display,
              fontWeight: 800,
              fontSize: 78,
              lineHeight: 0.96,
              letterSpacing: "-0.05em",
              color: theme.colors.ink,
              opacity: headlineIn,
              transform: `translateY(${34 * (1 - headlineIn)}px) translateZ(80px)`,
              filter: headlineIn < 0.99 ? `blur(${8 * (1 - headlineIn)}px)` : undefined,
            }}
          >
            Your week,
            <br />
            already
            <br />
            <span style={{ color: theme.colors.primary }}>planned.</span>
          </div>

          {/* stats */}
          <div
            style={{
              position: "absolute",
              left: 60,
              top: 502,
              display: "flex",
              flexDirection: "column",
              gap: 14,
              transform: "translateZ(110px)",
            }}
          >
            {STATS.map((s, i) => {
              const p = spr(frame, fps, 18 + i * 5, theme.spring.snappy);
              const val = Math.round(
                easeBetween(frame, [18 + i * 5, 18 + i * 5 + 20], [0, s.n], theme.ease.out)
              );
              return (
                <GlassPanel
                  key={s.label}
                  strong
                  radius={24}
                  style={{
                    width: 320,
                    padding: "14px 20px",
                    display: "flex",
                    alignItems: "center",
                    gap: 16,
                    opacity: p,
                    transform: `translateX(${-28 * (1 - p)}px)`,
                  }}
                >
                  <div
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: 16,
                      background:
                        s.tint === theme.colors.primary
                          ? theme.colors.primarySoft
                          : "rgba(15,23,42,0.06)",
                      color: s.tint,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name={s.icon} size={26} color={s.tint} />
                  </div>
                  <div
                    style={{
                      fontFamily: theme.fonts.display,
                      fontWeight: 800,
                      fontSize: 46,
                      lineHeight: 1,
                      letterSpacing: "-0.04em",
                      color: s.tint,
                      fontVariantNumeric: "tabular-nums",
                      width: 46,
                    }}
                  >
                    {val}
                  </div>
                  <div
                    style={{
                      fontFamily: theme.fonts.display,
                      fontWeight: 600,
                      fontSize: 30,
                      letterSpacing: "-0.02em",
                      color: theme.colors.inkDim,
                    }}
                  >
                    {s.label}
                  </div>
                </GlassPanel>
              );
            })}
          </div>

          {/* browser window */}
          <BrowserWindow
            width={1400}
            height={840}
            url="me2.workspace — schedule"
            style={{ position: "absolute", left: 460, top: 155 }}
          >
            <div style={{ position: "absolute", left: 0, top: 0, width: 1400, height: 788, overflow: "hidden" }}>
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  width: 1920,
                  height: 1080,
                  transformOrigin: "0 0",
                  transform: zoomTransform(frame, ZOOM_KEYS, 1400, 788, 1920, 1080),
                }}
              >
                <OffthreadVideo
                  src={staticFile("clips/schedule-flow.mp4")}
                  trimBefore={108}
                  muted
                  style={{ width: 1920, height: 1080, display: "block" }}
                />
              </div>
            </div>
          </BrowserWindow>

          {/* floating event cards at depth */}
          <EventCard
            frame={frame}
            delay={104}
            x={380}
            y={800}
            rotate={-2.4}
            tint={theme.colors.primary}
            title="Morning Focus Block"
            sub="Protected by Memory Rule"
            time="09:00 – 11:30"
            z={190}
          />
          <EventCard
            frame={frame}
            delay={114}
            x={1420}
            y={70}
            rotate={2.2}
            tint={theme.colors.purple}
            title="Project Demo Sync"
            sub="Google Meet"
            time="02:00 PM"
            z={170}
          />
          <EventCard
            frame={frame}
            delay={124}
            x={1416}
            y={884}
            rotate={1.8}
            tint={theme.colors.greenDeep}
            title="Dentist Checkup"
            sub="Downtown Dental"
            time="Tue 5 Jan · 4:15 PM"
            z={150}
          />
        </div>
      </AbsoluteFill>
    </Stage>
  );
};
