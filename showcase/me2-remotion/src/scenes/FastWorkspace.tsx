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
import { clamp01, easeBetween, easeKeys, spr } from "../lib/motion";

const ZOOM_KEYS = [
  { f: 0, z: 1.1, cx: 960, cy: 540 },
  { f: 14, z: 1.12, cx: 980, cy: 545 },
  { f: 24, z: 1.38, cx: 930, cy: 515 },
  { f: 86, z: 1.41, cx: 930, cy: 530 },
  { f: 112, z: 1.47, cx: 910, cy: 540 },
  { f: 162, z: 1.42, cx: 880, cy: 520 },
  { f: 178, z: 1.45, cx: 870, cy: 520 },
  { f: 202, z: 1.45, cx: 870, cy: 520 },
  { f: 236, z: 1.03, cx: 960, cy: 540 },
  { f: 260, z: 1.02, cx: 960, cy: 540 },
];

const HEADLINES = [
  { lead: "It", text: "plans.", start: 0, end: 94 },
  { lead: "It", text: "asks.", start: 90, end: 174 },
  { lead: "It's", text: "done.", start: 170, end: 260 },
];

const Headline: React.FC<{ frame: number }> = ({ frame }) => {
  const { fps } = useVideoConfig();
  return (
    <div style={{ position: "absolute", left: 60, top: 74, width: 440, height: 108 }}>
      {HEADLINES.map((h) => {
        if (frame < h.start - 3 || frame > h.end + 3) return null;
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
              gap: 18,
              alignItems: "baseline",
              fontFamily: theme.fonts.display,
              fontWeight: 800,
              fontSize: 86,
              letterSpacing: "-0.05em",
              lineHeight: 1,
              color: theme.colors.ink,
              whiteSpace: "nowrap",
              opacity: p * (1 - exit),
              transform: `translateY(${32 * (1 - p) - 20 * exit}px) scale(${0.93 + 0.07 * p})`,
              filter: p < 0.99 || exit > 0 ? `blur(${8 * (1 - p) + 7 * exit}px)` : undefined,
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

const StepIcon: React.FC<{ state: StepState; frame: number; delay: number; icon: IconName }> = ({
  state,
  frame,
  delay,
  icon,
}) => {
  const { fps } = useVideoConfig();
  const doneP = spr(frame, fps, delay, theme.spring.bouncy);
  if (state === "done") {
    return (
      <div
        style={{
          width: 42,
          height: 42,
          borderRadius: 21,
          background: theme.colors.primary,
          color: "#fff",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flex: "none",
          transform: `scale(${0.6 + 0.4 * doneP})`,
          boxShadow: `0 8px 16px -8px ${theme.colors.primary}aa`,
        }}
      >
        <Icon name="check" size={23} strokeWidth={2.6} />
      </div>
    );
  }
  if (state === "active") {
    return (
      <div
        style={{
          width: 42,
          height: 42,
          borderRadius: 21,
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
            transform: `rotate(${(frame * 13) % 360}deg)`,
          }}
        />
        <Icon name={icon} size={20} strokeWidth={2} />
      </div>
    );
  }
  if (state === "waiting") {
    return (
      <div
        style={{
          width: 42,
          height: 42,
          borderRadius: 21,
          background: theme.colors.primarySoft,
          border: `2px solid ${theme.colors.primary}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: theme.colors.primary,
          flex: "none",
          transform: `scale(${1 + Math.sin(frame / 6) * 0.05})`,
        }}
      >
        <Icon name="lock" size={22} strokeWidth={2.1} />
      </div>
    );
  }
  return (
    <div
      style={{
        width: 42,
        height: 42,
        borderRadius: 21,
        background: "rgba(255,255,255,0.7)",
        border: "2px solid rgba(15,23,42,0.12)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: theme.colors.inkFaint,
        flex: "none",
      }}
    >
      <Icon name={icon} size={20} strokeWidth={2} />
    </div>
  );
};

export const FastWorkspace: React.FC = () => {
  const frame = useCurrentFrame();

  const whiteIn = 1 - easeBetween(frame, [0, 10], [0, 1], theme.ease.out);

  const scale = easeKeys(frame, [0, 40, 170, 236, 260], [1.045, 0.98, 0.992, 0.94, 0.95], theme.ease.inOut);
  const rx = easeKeys(frame, [0, 40, 180, 236, 260], [4.8, 2.6, 2.8, 1, 0.7], theme.ease.inOut);
  const ry = easeKeys(frame, [0, 40, 180, 236, 260], [-7, -4.2, -4.4, -1.2, -0.6], theme.ease.inOut);

  const pending = frame >= 94 && frame < 176;
  const approvedFlash = frame >= 176 && frame < 212 ? 1 - easeBetween(frame, [176, 212], [0, 1], theme.ease.out) : 0;
  const ring = pending ? 0.34 + 0.16 * Math.sin(frame / 5) : 0;

  const steps: { label: string; icon: IconName; activeAt: number; doneAt?: number; waitingAt?: number; approveAt?: number }[] = [
    { label: "Read Gmail", icon: "mail", activeAt: 30, doneAt: 54 },
    { label: "Check calendar", icon: "calendar", activeAt: 56, doneAt: 76 },
    { label: "Stage reminder", icon: "clock", activeAt: 78, waitingAt: 94, approveAt: 178 },
  ];
  const stateOf = (s: (typeof steps)[number]): StepState => {
    if (s.doneAt && frame >= s.doneAt) return "done";
    if (s.approveAt && frame >= s.approveAt) return "done";
    if (s.waitingAt && frame >= s.waitingAt) return "waiting";
    if (frame >= s.activeAt) return "active";
    return "idle";
  };

  const statusP = spr(frame, 30, approvedFlash > 0 || frame >= 178 ? 178 : pending ? 94 : 30, theme.spring.snappy);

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
          <GlassPanel style={{ position: "absolute", left: 1490, top: 770, width: 350, height: 210, opacity: 0.5, transform: "translateZ(-260px) rotate(4deg)" }} />

          <div style={{ position: "absolute", left: 60, top: 36, transform: "translateZ(60px)" }}>
            <Kicker>01 — Workspace</Kicker>
          </div>
          <div style={{ transform: "translateZ(70px)" }}>
            <Headline frame={frame} />
          </div>

          {/* compact task rail */}
          <div style={{ transform: "translateZ(120px)" }}>
            <GlassPanel
              strong
              radius={32}
              style={{ position: "absolute", left: 60, top: 230, width: 318, padding: "24px 22px 20px" }}
            >
              <div style={{ fontFamily: theme.fonts.display, fontWeight: 750, fontSize: 31, letterSpacing: "-0.035em", color: theme.colors.ink }}>
                Task plan
              </div>
              <div style={{ marginTop: 3, fontFamily: theme.fonts.body, fontSize: 20, fontWeight: 500, color: theme.colors.inkDim }}>
                Triage inbox &amp; schedule
              </div>
              <div style={{ height: 1, background: theme.colors.line, margin: "16px 0 14px" }} />
              <div style={{ display: "flex", flexDirection: "column", gap: 15 }}>
                {steps.map((s, i) => {
                  const state = stateOf(s);
                  const enterP = spr(frame, 30, 6 + i * 3, theme.spring.snappy);
                  return (
                    <div
                      key={s.label}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        opacity: enterP,
                        transform: `translateY(${12 * (1 - enterP)}px)`,
                      }}
                    >
                      <StepIcon state={state} frame={frame} delay={state === "done" ? (s.doneAt ?? s.approveAt ?? 0) : 0} icon={s.icon} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontFamily: theme.fonts.display, fontWeight: 650, fontSize: 23, letterSpacing: "-0.02em", color: theme.colors.ink, lineHeight: 1.12 }}>
                          {s.label}
                        </div>
                        {i === 2 && (
                          <div style={{ marginTop: 3, fontFamily: theme.fonts.body, fontWeight: 600, fontSize: 17, color: state === "waiting" ? theme.colors.primary : state === "done" ? theme.colors.greenDeep : theme.colors.inkFaint }}>
                            {state === "waiting" ? "Needs your OK" : state === "done" ? "Approved & done" : "Will ask first"}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div style={{ height: 1, background: theme.colors.line, margin: "16px 0 14px" }} />
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "11px 14px",
                  borderRadius: 18,
                  background: frame >= 178 ? "rgba(48,209,88,0.12)" : pending ? "rgba(10,132,255,0.10)" : "rgba(15,23,42,0.045)",
                  border: `1px solid ${frame >= 178 ? "rgba(48,209,88,0.32)" : pending ? "rgba(10,132,255,0.28)" : "rgba(15,23,42,0.08)"}`,
                  transform: `scale(${0.97 + 0.03 * statusP})`,
                }}
              >
                <Icon
                  name={frame >= 178 ? "check" : pending ? "shield" : frame > 30 ? "spark" : "lock"}
                  size={23}
                  color={frame >= 178 ? theme.colors.greenDeep : frame > 30 ? theme.colors.primary : theme.colors.inkFaint}
                  strokeWidth={2.2}
                />
                <span style={{ fontFamily: theme.fonts.display, fontWeight: 650, fontSize: 21, letterSpacing: "-0.015em", color: frame >= 178 ? theme.colors.greenDeep : pending ? theme.colors.primaryDeep : theme.colors.inkDim }}>
                  {frame >= 178 ? "Completed safely" : pending ? "Waiting for OK" : frame > 30 ? "In progress" : "Ready"}
                </span>
              </div>
            </GlassPanel>
          </div>

          {/* chips appear on fast zoom-out */}
          {[
            { x: 1088, delay: 222, icon: "calendar" as const, title: "Schedule", sub: "Week + tasks", tint: theme.colors.primary },
            { x: 1330, delay: 226, icon: "artifact" as const, title: "Artifacts", sub: "Reports + files", tint: theme.colors.greenDeep },
            { x: 1572, delay: 230, icon: "grid" as const, title: "Agents", sub: "12 specialists", tint: theme.colors.tweak },
          ].map((c) => {
            const p = spr(frame, 30, c.delay, theme.spring.snappy);
            return (
              <div
                key={c.title}
                style={{
                  position: "absolute",
                  left: c.x,
                  top: 42,
                  width: 226,
                  opacity: p,
                  transform: `translateY(${-26 * (1 - p)}px) translateZ(140px) scale(${0.9 + 0.1 * p})`,
                }}
              >
                <GlassPanel strong radius={24} style={{ padding: "14px 16px", display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ width: 42, height: 42, borderRadius: 14, background: `${c.tint}22`, color: c.tint, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
                    <Icon name={c.icon} size={25} color={c.tint} />
                  </div>
                  <div>
                    <div style={{ fontFamily: theme.fonts.display, fontWeight: 700, fontSize: 24, letterSpacing: "-0.025em", color: theme.colors.ink, lineHeight: 1.1 }}>{c.title}</div>
                    <div style={{ marginTop: 2, fontFamily: theme.fonts.body, fontWeight: 500, fontSize: 17, color: theme.colors.inkDim }}>{c.sub}</div>
                  </div>
                </GlassPanel>
              </div>
            );
          })}

          {/* browser window hero */}
          <BrowserWindow
            width={1400}
            height={840}
            url="me2.workspace"
            style={{
              position: "absolute",
              left: 460,
              top: 155,
              boxShadow: `${theme.shadow.glass}, 0 0 0 ${pending ? 5 : 0}px rgba(10,132,255,${ring}), 0 0 0 ${approvedFlash > 0 ? 8 * approvedFlash : 0}px rgba(48,209,88,${approvedFlash * 0.8})`,
            }}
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
                  trimBefore={135}
                  playbackRate={1.3}
                  muted
                  style={{ width: 1920, height: 1080, display: "block" }}
                />
              </div>
            </div>
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(115deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0) 28%, rgba(255,255,255,0) 78%, rgba(255,255,255,0.08) 100%)", pointerEvents: "none", zIndex: 4 }} />
          </BrowserWindow>
        </div>
      </AbsoluteFill>

      <AbsoluteFill style={{ background: "#FFFFFF", opacity: clamp01(whiteIn), pointerEvents: "none" }} />
    </Stage>
  );
};
