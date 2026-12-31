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
import { GlassPanel, Kicker, CursorArrow } from "../components/ui";
import { Icon } from "../components/Icons";
import { AgentGlyph } from "../components/AgentGlyph";
import { AGENT_BY_ID } from "../data/agents";
import { theme } from "../theme";
import { clamp01, easeBetween, easeKeys, spr } from "../lib/motion";

const DESK_CURSOR_KEYS: [number, number, number][] = [
  [16, 770, 420],
  [42, 500, 218],
  [70, 693, 50],
  [106, 770, 390],
];

const cursorAt = (f: number, keys: [number, number, number][]) => {
  if (f <= keys[0][0]) return { x: keys[0][1], y: keys[0][2] };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (f >= a[0] && f <= b[0]) {
      const t = theme.ease.inOut((f - a[0]) / (b[0] - a[0]));
      return { x: a[1] + (b[1] - a[1]) * t, y: a[2] + (b[2] - a[2]) * t };
    }
  }
  const l = keys[keys.length - 1];
  return { x: l[1], y: l[2] };
};

export const ComputerControl: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const whiteIn = 1 - easeBetween(frame, [0, 12], [0, 1], theme.ease.out);
  const whiteOut = easeBetween(frame, [172, 186], [0, 1], theme.ease.in);

  const scale = easeKeys(frame, [0, 48, 120, 186], [1.03, 0.982, 0.972, 0.985], theme.ease.inOut);
  const ry = easeKeys(frame, [0, 60, 186], [-5.5, -2.6, -1], theme.ease.inOut);
  const rx = easeKeys(frame, [0, 60, 186], [3.6, 1.8, 0.7], theme.ease.inOut);

  const headIn = spr(frame, fps, 0, theme.spring.snappy);
  const deskIn = spr(frame, fps, 0, theme.spring.smooth);
  const phoneIn = spr(frame, fps, 6, theme.spring.bouncy);
  const cur = cursorAt(frame, DESK_CURSOR_KEYS);
  const deskClick =
    frame >= 42 && frame < 54 ? (frame - 42) / 12 : frame >= 70 && frame < 82 ? (frame - 70) / 12 : 0;
  const selected = frame >= 42;
  const moved = frame >= 74;
  const tapped = frame >= 120;

  // phone tap dot path (phone screen coords 250 x 530)
  const tp = easeBetween(frame, [88, 112], [0, 1], theme.ease.inOut);
  const tapX = 206 + (46 - 206) * tp;
  const tapY = 470 + (190 - 470) * tp;
  const tapPulse = frame >= 118 && frame < 132 ? (frame - 118) / 14 : 0;

  return (
    <Stage seed={9} cool={0.35}>
      <AbsoluteFill style={{ perspective: 2300, perspectiveOrigin: "52% 48%" }}>
        <div
          style={{
            position: "absolute",
            inset: 0,
            transformStyle: "preserve-3d",
            transformOrigin: "50% 50%",
            transform: `rotateX(${rx}deg) rotateY(${ry}deg) scale(${scale})`,
          }}
        >
          {/* connecting signals */}
          <svg
            width={1920}
            height={1080}
            style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }}
          >
            <path
              d="M 1250 150 C 1120 210, 1010 190, 930 250"
              fill="none"
              stroke={theme.colors.primary}
              strokeWidth={3}
              strokeDasharray="10 12"
              strokeDashoffset={-frame * 2.4}
              opacity={0.35}
            />
            <path
              d="M 1400 155 C 1560 230, 1650 320, 1636 460"
              fill="none"
              stroke={theme.colors.primary}
              strokeWidth={3}
              strokeDasharray="10 12"
              strokeDashoffset={-frame * 2.4}
              opacity={0.35}
            />
          </svg>

          {/* left copy */}
          <div style={{ position: "absolute", left: 56, top: 60, transform: "translateZ(70px)" }}>
            <Kicker>06 — Computer use</Kicker>
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 164,
              width: 470,
              fontFamily: theme.fonts.display,
              fontWeight: 800,
              fontSize: 86,
              lineHeight: 0.96,
              letterSpacing: "-0.05em",
              color: theme.colors.ink,
              opacity: headIn,
              transform: `translateY(${34 * (1 - headIn)}px) translateZ(80px)`,
              filter: headIn < 0.99 ? `blur(${8 * (1 - headIn)}px)` : undefined,
            }}
          >
            Desktop.
            <br />
            Phone.
            <br />
            <span style={{ color: theme.colors.primary }}>One agent.</span>
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 432,
              width: 460,
              fontFamily: theme.fonts.body,
              fontWeight: 500,
              fontSize: 30,
              lineHeight: 1.34,
              color: theme.colors.inkDim,
              opacity: spr(frame, fps, 12, theme.spring.smooth),
              transform: "translateZ(80px)",
            }}
          >
            Clicky clicks, types, taps, and scrolls — with your approval.
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 548,
              display: "flex",
              flexDirection: "column",
              gap: 12,
              transform: "translateZ(110px)",
            }}
          >
            {[
              { icon: "desktop" as const, label: "Linux · agent-desktop" },
              { icon: "phone" as const, label: "Android / iOS · mobile-mcp" },
              { icon: "shield" as const, label: "Hyprland input fallback" },
            ].map((c, i) => {
              const p = spr(frame, fps, 24 + i * 5, theme.spring.snappy);
              return (
                <div
                  key={c.label}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    width: "fit-content",
                    padding: "12px 20px",
                    borderRadius: 999,
                    background: "rgba(255,255,255,0.78)",
                    border: "1px solid rgba(255,255,255,0.95)",
                    boxShadow: "0 16px 32px -22px rgba(20,40,90,0.35), inset 0 1px 0 rgba(255,255,255,0.9)",
                    opacity: p,
                    transform: `translateX(${-22 * (1 - p)}px)`,
                  }}
                >
                  <Icon name={c.icon} size={24} color={theme.colors.primary} />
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
                </div>
              );
            })}
          </div>

          {/* real Clicky card */}
          <div
            style={{
              position: "absolute",
              left: 56,
              top: 790,
              width: 420,
              opacity: spr(frame, fps, 48, theme.spring.snappy),
              transform: `translateY(${20 * (1 - spr(frame, fps, 48, theme.spring.snappy))}px) translateZ(140px)`,
            }}
          >
            <GlassPanel strong radius={26} style={{ padding: "8px 10px" }}>
              <Img
                src={staticFile("captures/agent-clicky.png")}
                style={{ width: "100%", display: "block", borderRadius: 18 }}
              />
            </GlassPanel>
          </div>

          {/* Clicky controller badge */}
          <div
            style={{
              position: "absolute",
              left: 1130,
              top: 68,
              opacity: spr(frame, fps, 2, theme.spring.bouncy),
              transform: `translateY(${26 * (1 - spr(frame, fps, 2, theme.spring.bouncy))}px) translateZ(260px) scale(${0.9 + 0.1 * spr(frame, fps, 6, theme.spring.bouncy)})`,
            }}
          >
            <GlassPanel
              strong
              radius={32}
              style={{
                width: 356,
                padding: "14px 20px",
                display: "flex",
                alignItems: "center",
                gap: 14,
              }}
            >
              <AgentGlyph agent={AGENT_BY_ID.clicky} size={86} seed={9} />
              <div>
                <div
                  style={{
                    fontFamily: theme.fonts.display,
                    fontWeight: 750,
                    fontSize: 32,
                    letterSpacing: "-0.03em",
                    color: theme.colors.ink,
                    lineHeight: 1.05,
                  }}
                >
                  Clicky
                </div>
                <div
                  style={{
                    marginTop: 4,
                    fontFamily: theme.fonts.body,
                    fontWeight: 500,
                    fontSize: 22,
                    color: theme.colors.inkDim,
                  }}
                >
                  @computer_use
                </div>
              </div>
            </GlassPanel>
          </div>

          {/* desktop window */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              transformStyle: "preserve-3d",
              opacity: deskIn,
              transform: `translateY(${36 * (1 - deskIn)}px) translateZ(-90px) rotateY(-7deg)`,
              transformOrigin: "50% 50%",
            }}
          >
            <BrowserWindow
              width={830}
              height={520}
              url="Files — Downloads"
              style={{ position: "absolute", left: 560, top: 178 }}
            >
              <div style={{ position: "absolute", left: 0, top: 0, width: 830, height: 468, background: "#FFFFFF" }}>
                {/* sidebar */}
                <div
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    width: 170,
                    height: 468,
                    background: "#F6F9FD",
                    borderRight: "1px solid rgba(15,23,42,0.07)",
                    padding: "26px 16px",
                  }}
                >
                  {["Home", "Downloads", "Documents"].map((s, i) => (
                    <div
                      key={s}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        padding: "10px 12px",
                        borderRadius: 12,
                        background: i === 1 ? "rgba(10,132,255,0.12)" : "transparent",
                        color: i === 1 ? theme.colors.primaryDeep : theme.colors.inkDim,
                        fontFamily: theme.fonts.display,
                        fontWeight: 650,
                        fontSize: 21,
                        marginBottom: 6,
                      }}
                    >
                      <Icon name="folder" size={21} color={i === 1 ? theme.colors.primary : theme.colors.inkDim} />
                      {s}
                    </div>
                  ))}
                </div>

                {/* main */}
                <div style={{ position: "absolute", left: 170, top: 0, width: 660, height: 468 }}>
                  <div
                    style={{
                      position: "absolute",
                      left: 32,
                      top: 28,
                      fontFamily: theme.fonts.display,
                      fontWeight: 750,
                      fontSize: 30,
                      letterSpacing: "-0.03em",
                      color: theme.colors.ink,
                    }}
                  >
                    Downloads
                  </div>
                  <div
                    style={{
                      position: "absolute",
                      left: 408,
                      top: 24,
                      width: 230,
                      height: 48,
                      borderRadius: 14,
                      background:
                        frame >= 70 && frame < 80 ? theme.colors.primaryDeep : theme.colors.primary,
                      color: "#FFFFFF",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontFamily: theme.fonts.display,
                      fontWeight: 700,
                      fontSize: 18,
                      gap: 6,
                      whiteSpace: "nowrap",
                      boxShadow: `0 12px 26px -12px ${theme.colors.primary}aa`,
                      transform: `scale(${frame >= 70 && frame < 79 ? 0.95 : 1})`,
                    }}
                  >
                    <Icon name="arrow" size={19} color="#FFFFFF" />
                    Move to Documents
                  </div>

                  {[
                    { name: "november_utility_parsed.pdf", meta: "PDF · 42 KB" },
                    { name: "weekend_trip_summary.md", meta: "Markdown · 12 KB" },
                    { name: "demo_sync_notes_whisper.txt", meta: "Transcript · 4 KB" },
                  ].map((f, i) => {
                    const y = 92 + i * 86;
                    const isTarget = i === 1;
                    return (
                      <div
                        key={f.name}
                        style={{
                          position: "absolute",
                          left: 24,
                          top: y,
                          width: 612,
                          height: 70,
                          borderRadius: 16,
                          background:
                            isTarget && selected
                              ? moved
                                ? "rgba(48,209,88,0.12)"
                                : "rgba(10,132,255,0.10)"
                              : "#F8FAFD",
                          border:
                            isTarget && selected
                              ? moved
                                ? "1px solid rgba(48,209,88,0.35)"
                                : "1px solid rgba(10,132,255,0.45)"
                              : "1px solid rgba(15,23,42,0.05)",
                          display: "flex",
                          alignItems: "center",
                          gap: 14,
                          padding: "0 18px",
                        }}
                      >
                        <div
                          style={{
                            width: 42,
                            height: 42,
                            borderRadius: 13,
                            background: moved && isTarget ? "rgba(48,209,88,0.18)" : "rgba(10,132,255,0.10)",
                            color: moved && isTarget ? theme.colors.greenDeep : theme.colors.primary,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Icon
                            name={moved && isTarget ? "check" : "file"}
                            size={24}
                            color={moved && isTarget ? theme.colors.greenDeep : theme.colors.primary}
                          />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              fontFamily: theme.fonts.display,
                              fontWeight: 650,
                              fontSize: 23,
                              letterSpacing: "-0.02em",
                              color: theme.colors.ink,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {f.name}
                          </div>
                          <div
                            style={{
                              fontFamily: theme.fonts.body,
                              fontWeight: 500,
                              fontSize: 17,
                              color: theme.colors.inkDim,
                            }}
                          >
                            {f.meta}
                          </div>
                        </div>
                        {moved && isTarget && (
                          <span
                            style={{
                              marginLeft: "auto",
                              fontFamily: theme.fonts.display,
                              fontWeight: 700,
                              fontSize: 19,
                              color: theme.colors.greenDeep,
                            }}
                          >
                            Moved
                          </span>
                        )}
                      </div>
                    );
                  })}

                  {moved && (
                    <div
                      style={{
                        position: "absolute",
                        left: 32,
                        top: 400,
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        fontFamily: theme.fonts.display,
                        fontWeight: 650,
                        fontSize: 22,
                        color: theme.colors.greenDeep,
                        opacity: spr(frame, fps, 76, theme.spring.snappy),
                      }}
                    >
                      <Icon name="check" size={22} color={theme.colors.greenDeep} strokeWidth={2.6} />
                      weekend_trip_summary.md → Documents
                    </div>
                  )}
                </div>

                <CursorArrow
                  x={cur.x}
                  y={cur.y}
                  size={46}
                  click={deskClick}
                  scale={deskClick > 0 && deskClick < 0.4 ? 0.9 : 1}
                  opacity={easeBetween(frame, [14, 22], [0, 1], theme.ease.out)}
                />
              </div>
            </BrowserWindow>
          </div>

          {/* phone */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              transformStyle: "preserve-3d",
              opacity: phoneIn,
              transform: `translateY(${60 * (1 - phoneIn)}px) translateZ(170px) rotateY(6deg) rotate(-1.5deg)`,
              transformOrigin: "50% 50%",
            }}
          >
            <div
              style={{
                position: "absolute",
                left: 1480,
                top: 410,
                width: 270,
                height: 550,
                borderRadius: 48,
                background: "#121A26",
                padding: 10,
                boxShadow: "0 50px 90px -34px rgba(20,40,90,0.55), 0 0 0 1px rgba(255,255,255,0.08)",
              }}
            >
              <div
                style={{
                  position: "relative",
                  width: 250,
                  height: 530,
                  borderRadius: 40,
                  background: "#F7F9FD",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    height: 34,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "8px 22px 0",
                    fontFamily: theme.fonts.display,
                    fontWeight: 700,
                    fontSize: 15,
                    color: theme.colors.ink,
                  }}
                >
                  <span>9:41</span>
                  <div style={{ width: 64, height: 18, borderRadius: 10, background: "#0B0F19" }} />
                  <span>100%</span>
                </div>
                <div style={{ padding: "18px 20px 0" }}>
                  <div
                    style={{
                      fontFamily: theme.fonts.display,
                      fontWeight: 800,
                      fontSize: 27,
                      letterSpacing: "-0.03em",
                      color: theme.colors.ink,
                    }}
                  >
                    Reminders
                  </div>
                  <div
                    style={{
                      marginTop: 4,
                      fontFamily: theme.fonts.body,
                      fontWeight: 500,
                      fontSize: 17,
                      color: theme.colors.inkDim,
                    }}
                  >
                    Today · 3 items
                  </div>
                  <div style={{ marginTop: 18, display: "flex", flexDirection: "column", gap: 12 }}>
                    {["Submit form", "Pay bill", "Email Prof. Miller"].map((t, i) => {
                      const done = i === 1 && tapped;
                      return (
                        <div
                          key={t}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                            padding: "12px 12px",
                            borderRadius: 16,
                            background: done ? "rgba(48,209,88,0.12)" : "#FFFFFF",
                            border: `1px solid ${done ? "rgba(48,209,88,0.35)" : "rgba(15,23,42,0.07)"}`,
                          }}
                        >
                          <div
                            style={{
                              width: 26,
                              height: 26,
                              borderRadius: 9,
                              background: done ? theme.colors.green : "#FFFFFF",
                              border: `2px solid ${done ? theme.colors.green : "rgba(15,23,42,0.22)"}`,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              flex: "none",
                            }}
                          >
                            {done && <Icon name="check" size={17} color="#FFFFFF" strokeWidth={3} />}
                          </div>
                          <span
                            style={{
                              fontFamily: theme.fonts.display,
                              fontWeight: 600,
                              fontSize: 20,
                              color: done ? theme.colors.greenDeep : theme.colors.ink,
                              textDecoration: done ? "line-through" : "none",
                            }}
                          >
                            {t}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  {tapped && (
                    <div
                      style={{
                        marginTop: 18,
                        padding: "12px 14px",
                        borderRadius: 14,
                        background: "rgba(48,209,88,0.14)",
                        border: "1px solid rgba(48,209,88,0.3)",
                        fontFamily: theme.fonts.display,
                        fontWeight: 650,
                        fontSize: 18,
                        color: theme.colors.greenDeep,
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        opacity: spr(frame, fps, 122, theme.spring.snappy),
                        transform: `translateY(${12 * (1 - spr(frame, fps, 122, theme.spring.snappy))}px)`,
                      }}
                    >
                      <Icon name="check" size={18} color={theme.colors.greenDeep} strokeWidth={2.6} />
                      Reminder completed
                    </div>
                  )}
                </div>

                {/* tap indicator */}
                <div
                  style={{
                    position: "absolute",
                    left: tapX,
                    top: tapY,
                    width: 30,
                    height: 30,
                    borderRadius: "50%",
                    background: "rgba(10,132,255,0.25)",
                    border: `2px solid ${theme.colors.primary}`,
                    opacity: easeBetween(frame, [80, 92], [0, 1], theme.ease.out),
                    transform: `scale(${1 - tapPulse * 0.25})`,
                  }}
                >
                  <div
                    style={{
                      position: "absolute",
                      left: 5,
                      top: 5,
                      width: 16,
                      height: 16,
                      borderRadius: "50%",
                      background: theme.colors.primary,
                      opacity: 0.8,
                    }}
                  />
                </div>
                {tapPulse > 0 && tapPulse < 1 && (
                  <div
                    style={{
                      position: "absolute",
                      left: tapX - 18,
                      top: tapY - 18,
                      width: 66,
                      height: 66,
                      borderRadius: "50%",
                      border: `3px solid ${theme.colors.primary}`,
                      opacity: (1 - tapPulse) * 0.8,
                      transform: `scale(${0.4 + tapPulse * 1.2})`,
                    }}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </Stage>
  );
};
