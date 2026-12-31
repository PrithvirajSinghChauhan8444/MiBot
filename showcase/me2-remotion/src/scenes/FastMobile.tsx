import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { Stage } from "../components/Backdrop";
import { GlassPanel, Kicker } from "../components/ui";
import { Icon } from "../components/Icons";
import { theme } from "../theme";
import { easeBetween, easeKeys, spr } from "../lib/motion";

const SCREEN_W = 424;
const SCREEN_H = 922;
const CHECK_1 = { x: 46, y: 341 }; // Pay electricity bill
const CHECK_2 = { x: 46, y: 243 }; // Submit expense report

const AndroidStatus: React.FC = () => (
  <div
    style={{
      height: 40,
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      padding: "0 20px",
      fontFamily: theme.fonts.display,
      fontWeight: 600,
      fontSize: 15,
      color: "#1B1B1F",
      position: "relative",
    }}
  >
    <span>9:41</span>
    <div style={{ position: "absolute", left: "50%", top: 12, width: 18, height: 18, marginLeft: -9, borderRadius: 9, background: "#0B0F19" }} />
    <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
      <svg width="17" height="15" viewBox="0 0 24 24" fill="none">
        <path d="M2 20h3v-6H2v6zm5 0h3V9H7v11zm5 0h3V5h-3v15zm5 0h3V2h-3v18z" fill="#1B1B1F" />
      </svg>
      <svg width="17" height="15" viewBox="0 0 24 24" fill="none">
        <path d="M12 19.5l-2.2-2.4a3.1 3.1 0 014.4 0L12 19.5zm-4.4-4.8a7.4 7.4 0 018.8 0l-1.9 1.9a4.8 4.8 0 00-5 0l-1.9-1.9zM4 10.9a12.4 12.4 0 0116 0l-1.9 1.9a9.8 9.8 0 00-12.2 0L4 10.9z" fill="#1B1B1F" />
      </svg>
      <div style={{ width: 26, height: 13, borderRadius: 4, border: "1.6px solid #1B1B1F", padding: 2, display: "flex" }}>
        <div style={{ flex: 1, background: "#1B1B1F", borderRadius: 1.5 }} />
      </div>
    </div>
  </div>
);

const CheckCircle: React.FC<{ done: boolean; pop: number }> = ({ done, pop }) => (
  <div
    style={{
      width: 27,
      height: 27,
      borderRadius: "50%",
      border: `2px solid ${done ? "#0B57D0" : "#747775"}`,
      background: done ? "#0B57D0" : "transparent",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      flex: "none",
      transform: `scale(${done ? 0.8 + 0.2 * Math.min(1.2, pop) : 1})`,
      boxShadow: done ? "0 4px 10px -4px rgba(11,87,208,0.6)" : undefined,
    }}
  >
    {done && (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" style={{ transform: `scale(${Math.min(1, pop)})` }}>
        <path d="M5 12.5l4.4 4.4L19 7.4" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )}
  </div>
);

const TASKS = [
  { title: "Submit expense report", meta: "Work · Today", dot: "#6C8CFF" },
  { title: "Pay electricity bill", meta: "Personal · Tomorrow", dot: "#2EC4A6" },
  { title: "Email Prof. Miller", meta: "University · Fri", dot: "#F48FB9" },
];

const Touch: React.FC<{ x: number; y: number; opacity: number; pulse: number; pressed: boolean }> = ({
  x,
  y,
  opacity,
  pulse,
  pressed,
}) => (
  <>
    <div
      style={{
        position: "absolute",
        left: x - 15,
        top: y - 15,
        width: 30,
        height: 30,
        borderRadius: 15,
        background: "rgba(11,87,208,0.22)",
        border: "2px solid rgba(11,87,208,0.75)",
        opacity,
        transform: `scale(${pressed ? 0.8 : 1})`,
        zIndex: 40,
      }}
    >
      <div style={{ position: "absolute", left: 7, top: 7, width: 12, height: 12, borderRadius: 6, background: "rgba(11,87,208,0.85)" }} />
    </div>
    {pulse > 0 && pulse < 1 && (
      <div
        style={{
          position: "absolute",
          left: x - 22,
          top: y - 22,
          width: 44,
          height: 44,
          borderRadius: 22,
          border: "2.5px solid #0B57D0",
          opacity: (1 - pulse) * 0.75,
          transform: `scale(${0.5 + pulse * 1.5})`,
          zIndex: 39,
        }}
      />
    )}
  </>
);

export const FastMobile: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const scale = easeKeys(frame, [0, 46, 182], [1.028, 0.982, 0.988], theme.ease.inOut);
  const rx = easeKeys(frame, [0, 60, 182], [3.2, 1.6, 0.7], theme.ease.inOut);
  const ry = easeKeys(frame, [0, 60, 182], [-5.2, -2.4, -1.1], theme.ease.inOut);

  const headIn = spr(frame, fps, 0, theme.spring.snappy);
  const phoneIn = spr(frame, fps, 0, theme.spring.smooth);

  const tap1 = frame >= 46;
  const tap2 = frame >= 108;
  const doneCount = (tap1 ? 1 : 0) + (tap2 ? 1 : 0);
  const countPop = spr(frame, fps, tap2 ? 108 : 46, theme.spring.bouncy);

  // touch path
  let tx = 352;
  let ty = 782;
  if (frame <= 26) {
    // idle bottom right
  } else if (frame <= 46) {
    const t = theme.ease.inOut((frame - 26) / 20);
    tx = 352 + (CHECK_1.x - 352) * t;
    ty = 782 + (CHECK_1.y - 782) * t;
  } else if (frame <= 92) {
    tx = CHECK_1.x;
    ty = CHECK_1.y;
  } else if (frame <= 108) {
    const t = theme.ease.inOut((frame - 92) / 16);
    tx = CHECK_1.x + (CHECK_2.x - CHECK_1.x) * t;
    ty = CHECK_1.y + (CHECK_2.y - CHECK_1.y) * t;
  } else {
    tx = CHECK_2.x;
    ty = CHECK_2.y;
  }
  const touchOpacity = easeBetween(frame, [20, 30], [0, 1], theme.ease.out);
  const touchPulse = frame >= 46 && frame < 60 ? (frame - 46) / 14 : frame >= 108 && frame < 122 ? (frame - 108) / 14 : 0;
  const pressed = (frame >= 46 && frame < 52) || (frame >= 108 && frame < 114);

  const snackbar1 = frame >= 50 && frame < 94;
  const snackbar2 = frame >= 112 && frame < 156;
  const snackbarIn = snackbar1 ? spr(frame, fps, 50, theme.spring.bouncy) : snackbar2 ? spr(frame, fps, 112, theme.spring.bouncy) : 0;
  const snackbarOut = snackbar1 && frame > 86 ? 1 - easeBetween(frame, [86, 94], [0, 1], theme.ease.in) : snackbar2 && frame > 148 ? 1 - easeBetween(frame, [148, 156], [0, 1], theme.ease.in) : 1;

  const logs = [
    { label: "Opened Tasks app", at: 8 },
    { label: "Tapped “Pay electricity bill”", at: 46 },
    { label: "Verified checkbox", at: 56 },
    { label: "Tapped “Submit expense report”", at: 108 },
    { label: "Verified checkbox", at: 118 },
  ];

  return (
    <Stage seed={6} cool={0.35}>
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
            <Kicker>04 — Mobile control</Kicker>
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 148,
              width: 480,
              fontFamily: theme.fonts.display,
              fontWeight: 800,
              fontSize: 76,
              whiteSpace: "nowrap",
              lineHeight: 0.96,
              letterSpacing: "-0.05em",
              color: theme.colors.ink,
              opacity: headIn,
              transform: `translateY(${30 * (1 - headIn)}px) translateZ(80px)`,
              filter: headIn < 0.99 ? `blur(${8 * (1 - headIn)}px)` : undefined,
            }}
          >
            Your phone.
            <br />
            <span style={{ color: theme.colors.primary }}>Handled.</span>
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 326,
              width: 450,
              fontFamily: theme.fonts.body,
              fontWeight: 500,
              fontSize: 29,
              lineHeight: 1.34,
              color: theme.colors.inkDim,
              opacity: spr(frame, fps, 5, theme.spring.smooth),
              transform: "translateZ(80px)",
            }}
          >
            Taps through Android and iOS apps with mobile-mcp — every step verified, risky ones gated by you.
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 512,
              display: "flex",
              flexDirection: "column",
              gap: 10,
              transform: "translateZ(110px)",
            }}
          >
            {[
              { icon: "phone" as const, label: "Android · mobile-mcp" },
              { icon: "phone" as const, label: "iOS · mobile-mcp" },
              { icon: "grid" as const, label: "Tap · type · scroll" },
              { icon: "shield" as const, label: "Approval gated" },
            ].map((c, i) => {
              const p = spr(frame, fps, 12 + i * 4, theme.spring.snappy);
              return (
                <div
                  key={c.label}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 11,
                    width: "fit-content",
                    padding: "10px 18px",
                    borderRadius: 999,
                    background: "rgba(255,255,255,0.78)",
                    border: "1px solid rgba(255,255,255,0.95)",
                    boxShadow: "0 16px 32px -22px rgba(20,40,90,0.35), inset 0 1px 0 rgba(255,255,255,0.9)",
                    opacity: p,
                    transform: `translateX(${-20 * (1 - p)}px)`,
                  }}
                >
                  <Icon name={c.icon} size={23} color={theme.colors.primary} />
                  <span style={{ fontFamily: theme.fonts.display, fontWeight: 650, fontSize: 25, letterSpacing: "-0.02em", color: theme.colors.ink }}>{c.label}</span>
                </div>
              );
            })}
          </div>

          {/* middle cards: counter + action log */}
          <div
            style={{
              position: "absolute",
              left: 580,
              top: 220,
              width: 392,
              opacity: spr(frame, fps, 8, theme.spring.snappy),
              transform: `translateY(${24 * (1 - spr(frame, fps, 8, theme.spring.snappy))}px) translateZ(130px)`,
            }}
          >
            <GlassPanel strong radius={34} style={{ padding: "24px 26px" }}>
              <div style={{ fontFamily: theme.fonts.body, fontWeight: 600, fontSize: 22, color: theme.colors.inkDim, letterSpacing: "0.01em" }}>
                Tasks completed
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginTop: 6 }}>
                <span
                  style={{
                    fontFamily: theme.fonts.display,
                    fontWeight: 800,
                    fontSize: 128,
                    lineHeight: 0.9,
                    letterSpacing: "-0.06em",
                    color: theme.colors.primary,
                    fontVariantNumeric: "tabular-nums",
                    display: "inline-block",
                    transform: `scale(${0.85 + 0.15 * countPop})`,
                    transformOrigin: "left bottom",
                  }}
                >
                  {doneCount}
                </span>
                <span style={{ fontFamily: theme.fonts.display, fontWeight: 700, fontSize: 34, color: theme.colors.ink, letterSpacing: "-0.03em" }}>
                  on your phone
                </span>
              </div>
            </GlassPanel>
          </div>

          <div
            style={{
              position: "absolute",
              left: 580,
              top: 500,
              width: 400,
              opacity: spr(frame, fps, 14, theme.spring.snappy),
              transform: `translateY(${24 * (1 - spr(frame, fps, 14, theme.spring.snappy))}px) translateZ(140px)`,
            }}
          >
            <GlassPanel strong radius={30} style={{ padding: "20px 22px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 9, fontFamily: theme.fonts.display, fontWeight: 700, fontSize: 22, letterSpacing: "-0.02em", color: theme.colors.ink, marginBottom: 14 }}>
                <span style={{ width: 10, height: 10, borderRadius: 5, background: theme.colors.green, boxShadow: "0 0 0 4px rgba(48,209,88,0.16)" }} />
                Live screen actions
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
                {logs.map((l, i) => {
                  const p = spr(frame, fps, l.at, theme.spring.snappy);
                  return (
                    <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, opacity: p, transform: `translateX(${-14 * (1 - p)}px)` }}>
                      <div style={{ width: 24, height: 24, borderRadius: 12, background: theme.colors.primary, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
                        <Icon name="check" size={15} color="#fff" strokeWidth={2.8} />
                      </div>
                      <span style={{ fontFamily: theme.fonts.body, fontWeight: 550, fontSize: 21, color: theme.colors.ink, letterSpacing: "-0.01em" }}>{l.label}</span>
                    </div>
                  );
                })}
              </div>
            </GlassPanel>
          </div>

          {/* Android phone */}
          <div
            style={{
              position: "absolute",
              left: 1220,
              top: 62,
              width: 452,
              height: 950,
              borderRadius: 58,
              background: "#11161E",
              padding: 14,
              boxShadow: "0 60px 120px -40px rgba(20,40,90,0.55), 0 0 0 1px rgba(255,255,255,0.08), inset 0 0 0 2px #05080D",
              opacity: phoneIn,
              transform: `translateY(${46 * (1 - phoneIn)}px) translateZ(80px) scale(${0.94 + 0.06 * phoneIn})`,
              transformOrigin: "50% 50%",
            }}
          >
            {/* side buttons */}
            <div style={{ position: "absolute", right: -3, top: 180, width: 4, height: 74, borderRadius: 2, background: "#2A323D" }} />
            <div style={{ position: "absolute", right: -3, top: 280, width: 4, height: 44, borderRadius: 2, background: "#2A323D" }} />
            <div
              style={{
                position: "relative",
                width: SCREEN_W,
                height: SCREEN_H,
                borderRadius: 44,
                overflow: "hidden",
                background: "#F8F9FF",
              }}
            >
              <AndroidStatus />

              {/* app bar */}
              <div style={{ height: 74, display: "flex", alignItems: "center", padding: "0 20px" }}>
                <div style={{ fontFamily: theme.fonts.display, fontWeight: 750, fontSize: 33, letterSpacing: "-0.04em", color: "#1B1B1F" }}>
                  Tasks
                </div>
                <div style={{ flex: 1 }} />
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" style={{ marginRight: 14 }}>
                  <circle cx="11" cy="11" r="6.5" stroke="#44474E" strokeWidth="2" />
                  <path d="M16 16l4.2 4.2" stroke="#44474E" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <div style={{ width: 36, height: 36, borderRadius: 18, background: "#D3E3FD", color: "#0842A0", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 15 }}>
                  A
                </div>
              </div>

              <div style={{ padding: "0 20px", fontFamily: theme.fonts.body, fontWeight: 550, fontSize: 17, color: "#5E6270" }}>
                Today, Jan 1
              </div>

              {/* M3 filter chips */}
              <div style={{ display: "flex", gap: 8, padding: "12px 16px 0" }}>
                {[
                  { label: "All 3", sel: true },
                  { label: "Work", sel: false },
                  { label: "Personal", sel: false },
                  { label: "University", sel: false },
                ].map((c) => (
                  <div
                    key={c.label}
                    style={{
                      height: 38,
                      padding: "0 14px",
                      borderRadius: 10,
                      background: c.sel ? "#D3E3FD" : "transparent",
                      border: c.sel ? "1px solid #D3E3FD" : "1px solid #C4C7C5",
                      display: "flex",
                      alignItems: "center",
                      fontFamily: theme.fonts.display,
                      fontWeight: 600,
                      fontSize: 15.5,
                      color: c.sel ? "#0842A0" : "#44474E",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {c.label}
                  </div>
                ))}
              </div>

              {/* tasks */}
              <div style={{ padding: "16px 16px 0", display: "flex", flexDirection: "column", gap: 12 }}>
                {TASKS.map((task, i) => {
                  const done = (i === 1 && tap1) || (i === 0 && tap2);
                  const pop = spr(frame, fps, i === 1 ? 46 : 108, theme.spring.bouncy);
                  return (
                    <div
                      key={task.title}
                      style={{
                        height: 86,
                        borderRadius: 22,
                        background: done ? "#F1F5FC" : "#FFFFFF",
                        border: `1px solid ${done ? "#D7E2F5" : "#E4E8F0"}`,
                        boxShadow: done ? "none" : "0 10px 20px -16px rgba(20,40,90,0.28)",
                        display: "flex",
                        alignItems: "center",
                        gap: 14,
                        padding: "0 16px",
                      }}
                    >
                      <CheckCircle done={done} pop={pop} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontFamily: theme.fonts.display,
                            fontWeight: 550,
                            fontSize: 21,
                            letterSpacing: "-0.015em",
                            color: done ? "#8A8F9B" : "#1B1B1F",
                            textDecoration: done ? "line-through" : "none",
                            lineHeight: 1.2,
                          }}
                        >
                          {task.title}
                        </div>
                        <div style={{ marginTop: 4, display: "flex", alignItems: "center", gap: 7, fontFamily: theme.fonts.body, fontWeight: 500, fontSize: 15, color: "#5E6270" }}>
                          <span style={{ width: 8, height: 8, borderRadius: 4, background: task.dot }} />
                          {task.meta}
                        </div>
                      </div>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                        <path d="M12 5v14M5 12h14" stroke="#747775" strokeWidth="2" strokeLinecap="round" />
                      </svg>
                    </div>
                  );
                })}
              </div>

              {/* FAB */}
              <div
                style={{
                  position: "absolute",
                  right: 24,
                  bottom: snackbar1 || snackbar2 ? 152 : 84,
                  width: 64,
                  height: 64,
                  borderRadius: 20,
                  background: "#0B57D0",
                  boxShadow: "0 14px 28px -12px rgba(11,87,208,0.7)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <svg width="28" height="28" viewBox="0 0 24 24">
                  <path d="M12 5v14M5 12h14" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
                </svg>
              </div>

              {/* snackbar */}
              {(snackbar1 || snackbar2) && (
                <div
                  style={{
                    position: "absolute",
                    left: 16,
                    right: 16,
                    bottom: 72,
                    height: 54,
                    borderRadius: 13,
                    background: "#2B2B2F",
                    display: "flex",
                    alignItems: "center",
                    padding: "0 18px",
                    gap: 12,
                    opacity: snackbarIn * snackbarOut,
                    transform: `translateY(${24 * (1 - snackbarIn)}px)`,
                    boxShadow: "0 16px 30px -14px rgba(0,0,0,0.4)",
                    zIndex: 20,
                  }}
                >
                  <span style={{ fontFamily: theme.fonts.body, fontWeight: 500, fontSize: 17, color: "#F2F2F4", flex: 1 }}>
                    {snackbar2 ? "2 tasks completed" : "Task completed"}
                  </span>
                  <span style={{ fontFamily: theme.fonts.display, fontWeight: 650, fontSize: 17, color: "#A8C7FA" }}>Undo</span>
                </div>
              )}

              {/* gesture bar */}
              <div style={{ position: "absolute", left: "50%", bottom: 10, width: 132, height: 4, marginLeft: -66, borderRadius: 2, background: "rgba(27,27,31,0.32)" }} />

              <Touch x={tx} y={ty} opacity={touchOpacity} pulse={touchPulse} pressed={pressed} />
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </Stage>
  );
};
