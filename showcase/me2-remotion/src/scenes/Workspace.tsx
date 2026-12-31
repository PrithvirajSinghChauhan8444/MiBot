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
import { Icon, type IconName } from "../components/Icons";
import { theme } from "../theme";
import {
  clamp01,
  easeBetween,
  easeKeys,
  spr,
} from "../lib/motion";

const ZOOM_KEYS: { f: number; z: number; cx: number; cy: number }[] = [
  { f: 0, z: 1.06, cx: 960, cy: 540 },
  { f: 46, z: 1.09, cx: 960, cy: 545 },
  { f: 78, z: 1.38, cx: 930, cy: 515 },
  { f: 145, z: 1.41, cx: 930, cy: 530 },
  { f: 186, z: 1.47, cx: 910, cy: 540 },
  { f: 250, z: 1.42, cx: 880, cy: 520 },
  { f: 268, z: 1.45, cx: 870, cy: 520 },
  { f: 320, z: 1.45, cx: 870, cy: 520 },
  { f: 372, z: 1.05, cx: 960, cy: 540 },
  { f: 465, z: 1.04, cx: 960, cy: 538 },
];

const HEADLINES = [
  { lead: "It", text: "plans.", start: 0, end: 154 },
  { lead: "It", text: "asks.", start: 150, end: 254 },
  { lead: "It's", text: "done.", start: 250, end: 465 },
];

const Headline: React.FC<{ frame: number }> = ({ frame }) => {
  const { fps } = useVideoConfig();
  return (
    <div style={{ position: "absolute", left: 76, top: 76, width: 480, height: 110 }}>
      {HEADLINES.map((h, idx) => {
        if (frame < h.start - 2 || frame > h.end + 2) return null;
        const p = spr(frame, fps, h.start + (h.start === 0 ? 0 : 2), theme.spring.snappy);
        const exit = easeBetween(frame, [h.end - 8, h.end], [0, 1], theme.ease.in);
        return (
          <div
            key={h.text}
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              display: "flex",
              gap: 22,
              alignItems: "baseline",
              fontFamily: theme.fonts.display,
              fontWeight: 800,
              fontSize: 90,
              letterSpacing: "-0.05em",
              lineHeight: 1,
              color: theme.colors.ink,
              whiteSpace: "nowrap",
              opacity: p * (1 - exit),
              transform: `translateY(${38 * (1 - p) - 22 * exit}px) scale(${0.92 + 0.08 * p})`,
              filter: p < 0.99 || exit > 0 ? `blur(${9 * (1 - p) + 8 * exit}px)` : undefined,
            }}
          >
            <span>{h.lead}</span>
            <span style={{ color: theme.colors.primary }}>{h.text}</span>
          </div>
        );
      })}
    </div>
  );
};

type StepState = "idle" | "active" | "waiting" | "done";

const StepIcon: React.FC<{
  state: StepState;
  frame: number;
  delay: number;
  icon: IconName;
  seed: number;
}> = ({ state, frame, delay, icon, seed }) => {
  const { fps } = useVideoConfig();
  const doneP = spr(frame, fps, delay, theme.spring.bouncy);
  if (state === "done") {
    return (
      <div
        style={{
          width: 46,
          height: 46,
          borderRadius: 23,
          background: theme.colors.primary,
          color: "#FFFFFF",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flex: "none",
          transform: `scale(${0.6 + 0.4 * doneP})`,
          boxShadow: `0 8px 18px -8px ${theme.colors.primary}aa`,
        }}
      >
        <Icon name="check" size={26} strokeWidth={2.6} />
      </div>
    );
  }
  if (state === "active") {
    return (
      <div
        style={{
          width: 46,
          height: 46,
          borderRadius: 23,
          background: "rgba(255,255,255,0.9)",
          border: `2px solid ${theme.colors.primary}`,
          position: "relative",
          flex: "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: theme.colors.primary,
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: -2,
            borderRadius: "50%",
            border: "2px solid transparent",
            borderTopColor: theme.colors.primary,
            transform: `rotate(${(frame * 11 + seed * 40) % 360}deg)`,
          }}
        />
        <Icon name={icon} size={22} strokeWidth={2} />
      </div>
    );
  }
  if (state === "waiting") {
    return (
      <div
        style={{
          width: 46,
          height: 46,
          borderRadius: 23,
          background: theme.colors.primarySoft,
          border: `2px solid ${theme.colors.primary}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: theme.colors.primary,
          flex: "none",
          transform: `scale(${1 + Math.sin(frame / 7) * 0.045})`,
          boxShadow: `0 0 0 6px rgba(10,132,255,${0.1 + 0.06 * Math.sin(frame / 7)})`,
        }}
      >
        <Icon name="lock" size={24} strokeWidth={2.1} />
      </div>
    );
  }
  return (
    <div
      style={{
        width: 46,
        height: 46,
        borderRadius: 23,
        background: "rgba(255,255,255,0.7)",
        border: "2px solid rgba(15,23,42,0.12)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: theme.colors.inkFaint,
        flex: "none",
      }}
    >
      <Icon name={icon} size={22} strokeWidth={2} />
    </div>
  );
};

const PlanRail: React.FC<{ frame: number }> = ({ frame }) => {
  const { fps } = useVideoConfig();
  const steps: {
    label: string;
    icon: IconName;
    activeAt: number;
    doneAt?: number;
    waitingAt?: number;
    approveAt?: number;
    enter: number;
  }[] = [
    { label: "Read Gmail", icon: "mail", activeAt: 72, doneAt: 104, enter: 62 },
    { label: "Check calendar", icon: "calendar", activeAt: 108, doneAt: 148, enter: 66 },
    {
      label: "Stage reminder",
      icon: "clock",
      activeAt: 152,
      waitingAt: 160,
      approveAt: 262,
      enter: 70,
    },
  ];

  const stateOf = (s: (typeof steps)[number]): StepState => {
    if (s.doneAt && frame >= s.doneAt) return "done";
    if (s.approveAt && frame >= s.approveAt) return "done";
    if (s.waitingAt && frame >= s.waitingAt) return "waiting";
    if (frame >= s.activeAt) return "active";
    return "idle";
  };

  const pending = frame >= 160 && frame < 262;
  const approved = frame >= 262;
  const statusP = spr(frame, fps, approved ? 262 : pending ? 160 : 72, theme.spring.snappy);

  return (
    <GlassPanel
      strong
      radius={36}
      style={{
        position: "absolute",
        left: 76,
        top: 252,
        width: 332,
        padding: "28px 26px 24px",
      }}
    >
      <div
        style={{
          fontFamily: theme.fonts.display,
          fontWeight: 750,
          fontSize: 34,
          letterSpacing: "-0.035em",
          color: theme.colors.ink,
        }}
      >
        Task plan
      </div>
      <div
        style={{
          marginTop: 4,
          fontFamily: theme.fonts.body,
          fontSize: 22,
          fontWeight: 500,
          color: theme.colors.inkDim,
          lineHeight: 1.3,
        }}
      >
        Triage inbox &amp; schedule
      </div>
      <div style={{ height: 1, background: theme.colors.line, margin: "20px 0 18px" }} />

      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        {steps.map((s, i) => {
          const enterP = spr(frame, fps, s.enter, theme.spring.snappy);
          const state = stateOf(s);
          return (
            <div
              key={s.label}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
                opacity: enterP,
                transform: `translateY(${16 * (1 - enterP)}px)`,
              }}
            >
              <StepIcon
                state={state}
                frame={frame}
                delay={state === "done" ? (s.doneAt ?? s.approveAt ?? 0) : 0}
                icon={s.icon}
                seed={i}
              />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontFamily: theme.fonts.display,
                    fontWeight: 650,
                    fontSize: 25,
                    letterSpacing: "-0.02em",
                    lineHeight: 1.15,
                    color: theme.colors.ink,
                  }}
                >
                  {s.label}
                </div>
                {i === 2 && (
                  <div
                    style={{
                      marginTop: 4,
                      fontFamily: theme.fonts.body,
                      fontWeight: 600,
                      fontSize: 19,
                      color:
                        state === "waiting"
                          ? theme.colors.primary
                          : state === "done"
                          ? theme.colors.greenDeep
                          : theme.colors.inkFaint,
                    }}
                  >
                    {state === "waiting"
                      ? "Needs your OK"
                      : state === "done"
                      ? "Approved & done"
                      : "Will ask first"}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ height: 1, background: theme.colors.line, margin: "22px 0 18px" }} />

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "14px 16px",
          borderRadius: 20,
          background: approved
            ? "rgba(48,209,88,0.12)"
            : pending
            ? "rgba(10,132,255,0.10)"
            : "rgba(15,23,42,0.045)",
          border: `1px solid ${
            approved
              ? "rgba(48,209,88,0.32)"
              : pending
              ? "rgba(10,132,255,0.28)"
              : "rgba(15,23,42,0.08)"
          }`,
          transform: `scale(${0.97 + 0.03 * statusP})`,
          opacity: 0.65 + 0.35 * statusP,
        }}
      >
        <Icon
          name={approved ? "check" : pending ? "shield" : frame > 70 ? "spark" : "lock"}
          size={26}
          color={
            approved
              ? theme.colors.greenDeep
              : pending || frame > 70
              ? theme.colors.primary
              : theme.colors.inkFaint
          }
          strokeWidth={2.2}
        />
        <span
          style={{
            fontFamily: theme.fonts.display,
            fontWeight: 650,
            fontSize: 23,
            letterSpacing: "-0.015em",
            color: approved
              ? theme.colors.greenDeep
              : pending
              ? theme.colors.primaryDeep
              : theme.colors.inkDim,
          }}
        >
          {approved
            ? "Completed safely"
            : pending
            ? "Waiting for OK"
            : frame > 70
            ? "In progress"
            : "Ready"}
        </span>
      </div>
    </GlassPanel>
  );
};

const PaneChip: React.FC<{
  frame: number;
  delay: number;
  x: number;
  icon: IconName;
  title: string;
  sub: string;
  tint: string;
}> = ({ frame, delay, x, icon, title, sub, tint }) => {
  const { fps } = useVideoConfig();
  const p = spr(frame, fps, delay, theme.spring.snappy);
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: 44,
        width: 228,
        opacity: p,
        transform: `translateY(${-30 * (1 - p)}px) translateZ(140px) scale(${0.9 + 0.1 * p})`,
      }}
    >
      <GlassPanel
        strong
        radius={26}
        style={{
          padding: "16px 18px",
          display: "flex",
          alignItems: "center",
          gap: 14,
        }}
      >
        <div
          style={{
            width: 46,
            height: 46,
            borderRadius: 15,
            background: `${tint}22`,
            color: tint,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flex: "none",
          }}
        >
          <Icon name={icon} size={28} color={tint} />
        </div>
        <div>
          <div
            style={{
              fontFamily: theme.fonts.display,
              fontWeight: 700,
              fontSize: 26,
              letterSpacing: "-0.025em",
              color: theme.colors.ink,
              lineHeight: 1.1,
            }}
          >
            {title}
          </div>
          <div
            style={{
              marginTop: 3,
              fontFamily: theme.fonts.body,
              fontWeight: 500,
              fontSize: 18,
              color: theme.colors.inkDim,
              lineHeight: 1.15,
            }}
          >
            {sub}
          </div>
        </div>
      </GlassPanel>
    </div>
  );
};

export const Workspace: React.FC = () => {
  const frame = useCurrentFrame();

  // Camera
  const scale = easeKeys(
    frame,
    [0, 44, 150, 256, 310, 372, 465],
    [1.055, 0.975, 0.985, 1.012, 1.0, 0.942, 0.95],
    theme.ease.inOut
  );
  const rx = easeKeys(frame, [0, 44, 150, 260, 372, 465], [5, 3, 3.2, 3, 1, 0.6], theme.ease.inOut);
  const ry = easeKeys(frame, [0, 44, 150, 260, 372, 465], [-7.5, -4.6, -4.2, -4.6, -1.2, -0.5], theme.ease.inOut);

  const whiteIn = 1 - easeBetween(frame, [0, 12], [0, 1], theme.ease.out);
  const whiteOut = easeBetween(frame, [450, 465], [0, 1], theme.ease.in);

  const pending = frame >= 156 && frame < 262;
  const approvedFlash =
    frame >= 262 && frame < 304 ? 1 - easeBetween(frame, [262, 304], [0, 1], theme.ease.out) : 0;
  const ring = pending ? 0.34 + 0.16 * Math.sin(frame / 6) : 0;

  const winStyle: React.CSSProperties = {
    position: "absolute",
    left: 440,
    top: 180,
    boxShadow: `${theme.shadow.glass}, 0 0 0 ${pending ? 5 : 0}px rgba(10,132,255,${ring}), 0 0 0 ${
      approvedFlash > 0 ? 8 * approvedFlash : 0
    }px rgba(48,209,88,${approvedFlash * 0.8})`,
  };

  return (
    <Stage seed={2} cool={0.5}>
      <AbsoluteFill style={{ perspective: 2300, perspectiveOrigin: "50% 46%" }}>
        <div
          style={{
            position: "absolute",
            inset: 0,
            transformStyle: "preserve-3d",
            transformOrigin: "50% 48%",
            transform: `rotateX(${rx}deg) rotateY(${ry}deg) scale(${scale})`,
          }}
        >
          {/* Depth ghost panes */}
          <GlassPanel
            style={{
              position: "absolute",
              left: 1500,
              top: 760,
              width: 360,
              height: 220,
              opacity: 0.55,
              transform: "translateZ(-260px) rotate(4deg)",
            }}
          />
          <GlassPanel
            style={{
              position: "absolute",
              left: 170,
              top: 760,
              width: 280,
              height: 200,
              opacity: 0.5,
              transform: "translateZ(-320px) rotate(-5deg)",
            }}
          />

          {/* Kicker + headline */}
          <div style={{ position: "absolute", left: 76, top: 34, transform: "translateZ(60px)" }}>
            <Kicker>01 — Workspace</Kicker>
          </div>
          <div style={{ transform: "translateZ(70px)" }}>
            <Headline frame={frame} />
          </div>

          {/* Plan rail */}
          <div style={{ transform: "translateZ(120px)" }}>
            <PlanRail frame={frame} />
          </div>

          {/* Workspace chips on zoom-out */}
          <PaneChip frame={frame} delay={344} x={1088} icon="calendar" title="Schedule" sub="Week + tasks" tint={theme.colors.primary} />
          <PaneChip frame={frame} delay={350} x={1330} icon="artifact" title="Artifacts" sub="Reports + files" tint={theme.colors.greenDeep} />
          <PaneChip frame={frame} delay={356} x={1572} icon="grid" title="Agents" sub="12 specialists" tint={theme.colors.tweak} />

          {/* Browser window hero */}
          <div style={{ position: "absolute", left: 0, top: 0, transform: "translateZ(0px)" }}>
            <BrowserWindow
              width={1400}
              height={840}
              url="me2.workspace"
              style={winStyle}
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
                    src={staticFile("clips/web-flow.mp4")}
                    trimBefore={105}
                    muted
                    style={{ width: 1920, height: 1080, display: "block" }}
                  />
                </div>
              </div>
              {/* subtle screen gloss */}
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  background:
                    "linear-gradient(115deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0) 28%, rgba(255,255,255,0) 78%, rgba(255,255,255,0.08) 100%)",
                  pointerEvents: "none",
                  zIndex: 4,
                }}
              />
            </BrowserWindow>
          </div>
        </div>
      </AbsoluteFill>

      <AbsoluteFill style={{ background: "#FFFFFF", opacity: clamp01(whiteIn), pointerEvents: "none" }} />
    </Stage>
  );
};
