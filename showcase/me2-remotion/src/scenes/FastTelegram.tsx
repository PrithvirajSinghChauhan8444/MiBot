import React from "react";
import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Stage } from "../components/Backdrop";
import { GlassPanel, Kicker, CursorArrow } from "../components/ui";
import { Icon, type IconName } from "../components/Icons";
import { AgentGlyph } from "../components/AgentGlyph";
import { AGENT_BY_ID } from "../data/agents";
import { theme } from "../theme";
import { clamp01, easeBetween, easeKeys, spr } from "../lib/motion";

const MSG_W = 1040;
const MSG_H = 682;
const APPROVE_TARGET = { x: 146, y: 235 };

const CHATS: { name: string; time: string; preview: string; color: string; initials: string; unread?: number; selected?: boolean }[] = [
  { name: "Me2 Bot", time: "9:42", preview: "Done — 2 focus blocks added.", color: "#4169D8", initials: "M", selected: true },
  { name: "Campus Group", time: "9:38", preview: "Prof. Miller: Deadline moved to…", color: "#6C8CFF", initials: "CG", unread: 3 },
  { name: "Alex Rivera", time: "9:12", preview: "Notes to self", color: "#7C8DA6", initials: "AR" },
  { name: "Travel Buddies", time: "8:50", preview: "Sam: Train at 6?", color: "#FF7E6B", initials: "TB", unread: 1 },
  { name: "GitHub", time: "8:12", preview: "PR #41 — checks passed", color: "#8A94A6", initials: "GH" },
  { name: "Mum", time: "Yest", preview: "Call me when you're free", color: "#F48FB9", initials: "M" },
  { name: "University", time: "Yest", preview: "CS 402: Brief posted", color: "#2EC4A6", initials: "U" },
  { name: "Design Crew", time: "Mon", preview: "New moodboard is up", color: "#A58BFF", initials: "DC" },
];

const SendCheck: React.FC = () => (
  <svg width="17" height="12" viewBox="0 0 18 12" fill="none">
    <path d="M1.5 6.5l3.2 3.2L10 3.5" stroke="#4FA9E8" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M6.5 7.7l1.9 1.9L15.5 2.5" stroke="#4FA9E8" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const VerifiedBadge: React.FC = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
    <path d="M12 2.6l2.4 1.8 3 .2.9 2.9 2.4 1.8-1 2.9 1 2.9-2.4 1.8-.9 2.9-3 .2L12 21.4l-2.4-1.8-3-.2-.9-2.9L3.3 14.7l1-2.9-1-2.9 2.4-1.8.9-2.9 3-.2z" fill="#3390EC" />
    <path d="M8.3 12.3l2.4 2.4 4.8-5" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const Wallpaper: React.FC = () => (
  <svg width="100%" height="100%" style={{ position: "absolute", inset: 0 }} aria-hidden>
    <defs>
      <pattern id="tgwall" width="190" height="190" patternUnits="userSpaceOnUse">
        <g fill="none" stroke="#B8C9DA" strokeWidth="1.6" opacity="0.55" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="30" cy="34" r="12" />
          <path d="M82 24l18 9-18 9-5-9z" />
          <path d="M136 40c6-10 20-10 24 0M148 30v20" />
          <path d="M20 112c10-14 28-6 22 8s-26 6-22-8z" />
          <path d="M84 106l8 18 18 4-14 12 3 19-15-9-15 9 3-19-14-12 18-4z" opacity="0.7" />
          <path d="M142 118c8 0 14 6 14 14s-6 14-14 14-14-6-14-14" />
          <path d="M40 162c8-6 20-6 28 0M54 154v20" />
          <path d="M118 168c4-8 14-8 18 0M127 160v16" />
          <circle cx="176" cy="84" r="6" />
          <circle cx="70" cy="64" r="3" />
        </g>
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#tgwall)" />
  </svg>
);

const TypingDots: React.FC<{ frame: number }> = ({ frame }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 5, height: 22 }}>
    {[0, 1, 2].map((i) => (
      <span
        key={i}
        style={{
          width: 7,
          height: 7,
          borderRadius: 4,
          background: "#8A96A3",
          transform: `translateY(${Math.sin(frame / 2.2 + i * 0.8) * 2.5}px)`,
          opacity: 0.6 + 0.4 * Math.sin(frame / 2.2 + i * 0.8),
        }}
      />
    ))}
  </div>
);

export const FastTelegram: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const scale = easeKeys(frame, [0, 44, 140, 200], [1.026, 0.982, 0.976, 0.988], theme.ease.inOut);
  const rx = easeKeys(frame, [0, 56, 200], [3.4, 1.7, 0.8], theme.ease.inOut);
  const ry = easeKeys(frame, [0, 56, 200], [-5.2, -2.5, -1], theme.ease.inOut);

  const headIn = spr(frame, fps, 0, theme.spring.snappy);
  const subIn = spr(frame, fps, 4, theme.spring.smooth);
  const winIn = spr(frame, fps, 0, theme.spring.smooth);

  const userIn = spr(frame, fps, 6, theme.spring.bouncy);
  const typing1 = frame >= 16 && frame < 30;
  const botIn = spr(frame, fps, 30, theme.spring.bouncy);
  const keysIn = spr(frame, fps, 38, theme.spring.snappy);
  const approved = frame >= 58;
  const editT = easeBetween(frame, [58, 68], [0, 1], theme.ease.inOut);
  const typing2 = frame >= 72 && frame < 86;
  const finalIn = spr(frame, fps, 86, theme.spring.bouncy);

  // cursor path (messages coordinates)
  const curX = easeBetween(frame, [42, 58], [660, APPROVE_TARGET.x], theme.ease.inOut);
  const curY = easeBetween(frame, [42, 58], [580, APPROVE_TARGET.y], theme.ease.inOut);
  const curOpacity =
    easeBetween(frame, [38, 44], [0, 1], theme.ease.out) * (1 - easeBetween(frame, [76, 86], [0, 1], theme.ease.out));
  const clickT = frame >= 58 ? Math.min(1, (frame - 58) / 14) : 0;
  const press = frame >= 58 && frame < 64 ? 0.86 : 1;

  const bubbleH = 118 - 78 * editT;
  const bubbleW = 480 - 146 * editT;

  const inputIcons: { name: IconName; size: number }[] = [];

  return (
    <Stage seed={7} cool={0.3}>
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
            <Kicker>05 — Telegram</Kicker>
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 148,
              width: 380,
              fontFamily: theme.fonts.display,
              fontWeight: 800,
              fontSize: 76,
              lineHeight: 0.96,
              letterSpacing: "-0.05em",
              color: theme.colors.ink,
              opacity: headIn,
              transform: `translateY(${30 * (1 - headIn)}px) translateZ(80px)`,
              filter: headIn < 0.99 ? `blur(${8 * (1 - headIn)}px)` : undefined,
            }}
          >
            Control it
            <br />
            from <span style={{ color: theme.colors.primary }}>chat.</span>
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 318,
              width: 372,
              fontFamily: theme.fonts.body,
              fontWeight: 500,
              fontSize: 27,
              lineHeight: 1.34,
              color: theme.colors.inkDim,
              opacity: subIn,
              transform: `translateY(${14 * (1 - subIn)}px) translateZ(80px)`,
            }}
          >
            Approve tasks, start new ones, and triage chats from Telegram.
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 456,
              display: "flex",
              flexDirection: "column",
              gap: 9,
              transform: "translateZ(110px)",
            }}
          >
            {[
              { icon: "shield" as const, label: "Inline approvals" },
              { icon: "chat" as const, label: "Start tasks by message" },
              { icon: "voice" as const, label: "Voice notes → text" },
            ].map((c, i) => {
              const p = spr(frame, fps, 10 + i * 4, theme.spring.snappy);
              return (
                <div
                  key={c.label}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    width: "fit-content",
                    padding: "9px 16px",
                    borderRadius: 999,
                    background: "rgba(255,255,255,0.78)",
                    border: "1px solid rgba(255,255,255,0.95)",
                    boxShadow: "0 16px 32px -22px rgba(20,40,90,0.35), inset 0 1px 0 rgba(255,255,255,0.9)",
                    opacity: p,
                    transform: `translateX(${-18 * (1 - p)}px)`,
                  }}
                >
                  <Icon name={c.icon} size={22} color={theme.colors.primary} />
                  <span style={{ fontFamily: theme.fonts.display, fontWeight: 650, fontSize: 24, letterSpacing: "-0.02em", color: theme.colors.ink }}>{c.label}</span>
                </div>
              );
            })}
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 632,
              width: 372,
              opacity: spr(frame, fps, 24, theme.spring.snappy),
              transform: `translateY(${16 * (1 - spr(frame, fps, 24, theme.spring.snappy))}px) translateZ(140px)`,
            }}
          >
            <GlassPanel strong radius={22} style={{ padding: "7px 9px" }}>
              <Img src={staticFile("captures/agent-chatty.png")} style={{ width: "100%", display: "block", borderRadius: 15 }} />
            </GlassPanel>
          </div>

          {/* Telegram desktop window */}
          <div
            style={{
              position: "absolute",
              left: 448,
              top: 150,
              width: 1420,
              height: 800,
              borderRadius: 16,
              overflow: "hidden",
              background: "#FFFFFF",
              border: "1px solid rgba(15,23,42,0.14)",
              boxShadow: "0 50px 120px -36px rgba(20,40,90,0.42), 0 20px 46px -24px rgba(20,40,90,0.24), 0 1px 3px rgba(15,23,42,0.1)",
              display: "flex",
              fontFamily: theme.fonts.display,
              opacity: winIn,
              transform: `translateY(${22 * (1 - winIn)}px) translateZ(40px)`,
            }}
          >
            {/* sidebar */}
            <div style={{ width: 380, flex: "none", borderRight: "1px solid #E3E8EE", background: "#FFFFFF", display: "flex", flexDirection: "column" }}>
              <div style={{ height: 30, display: "flex", alignItems: "center", gap: 8, paddingLeft: 14, paddingTop: 8 }}>
                {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => (
                  <span key={c} style={{ width: 11, height: 11, borderRadius: "50%", background: c }} />
                ))}
              </div>
              <div style={{ padding: "8px 12px 10px" }}>
                <div style={{ height: 38, borderRadius: 19, background: "#F1F3F5", display: "flex", alignItems: "center", gap: 8, padding: "0 14px" }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                    <circle cx="11" cy="11" r="6.5" stroke="#8A96A3" strokeWidth="2" />
                    <path d="M16 16l4 4" stroke="#8A96A3" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                  <span style={{ fontSize: 14.5, color: "#8A96A3", fontWeight: 500 }}>Search</span>
                </div>
              </div>
              <div style={{ flex: 1, overflow: "hidden" }}>
                {CHATS.map((c, i) => (
                  <div
                    key={c.name}
                    style={{
                      height: 72,
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "0 12px",
                      background: c.selected ? "#3390EC" : "#FFFFFF",
                      color: c.selected ? "#FFFFFF" : "#1F2328",
                    }}
                  >
                    <div
                      style={{
                        width: 52,
                        height: 52,
                        borderRadius: "50%",
                        background: c.selected ? "rgba(255,255,255,0.2)" : `${c.color}26`,
                        color: c.selected ? "#fff" : c.color,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontWeight: 700,
                        fontSize: 17,
                        flex: "none",
                        overflow: "hidden",
                        position: "relative",
                      }}
                    >
                      {c.selected ? (
                        <div style={{ width: 46, height: 46, display: "flex", alignItems: "center", justifyContent: "center" }}>
                          <AgentGlyph agent={AGENT_BY_ID.boss} size={42} seed={12} />
                        </div>
                      ) : (
                        c.initials
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span style={{ fontWeight: 650, fontSize: 15.5, letterSpacing: "-0.01em", flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {c.name}
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 500, color: c.selected ? "rgba(255,255,255,0.85)" : "#98A2AE" }}>{c.time}</span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3 }}>
                        <span
                          style={{
                            flex: 1,
                            fontSize: 13.5,
                            fontWeight: 450,
                            color: c.selected ? "rgba(255,255,255,0.88)" : "#8A96A3",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {c.preview}
                        </span>
                        {c.unread && (
                          <span
                            style={{
                              minWidth: 20,
                              height: 20,
                              borderRadius: 10,
                              padding: "0 6px",
                              background: c.selected ? "#FFFFFF" : "#3390EC",
                              color: c.selected ? "#3390EC" : "#FFFFFF",
                              fontSize: 12,
                              fontWeight: 700,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            {c.unread}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* chat pane */}
            <div style={{ flex: 1, position: "relative", display: "flex", flexDirection: "column", background: "#E8EEF4" }}>
              {/* header */}
              <div
                style={{
                  height: 62,
                  flex: "none",
                  background: "#FFFFFF",
                  borderBottom: "1px solid #E3E8EE",
                  display: "flex",
                  alignItems: "center",
                  gap: 11,
                  padding: "0 18px",
                  zIndex: 5,
                }}
              >
                <div style={{ width: 42, height: 42, borderRadius: "50%", background: "#EDF4FF", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flex: "none" }}>
                  <AgentGlyph agent={AGENT_BY_ID.boss} size={38} seed={12} />
                </div>
                <div style={{ lineHeight: 1.15 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 5, fontWeight: 650, fontSize: 17, letterSpacing: "-0.015em", color: "#1F2328" }}>
                    Me2 Bot
                    <VerifiedBadge />
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 500, color: "#3390EC", marginTop: 1 }}>
                    {typing1 || typing2 ? "typing…" : "bot"}
                  </div>
                </div>
                <div style={{ flex: 1 }} />
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none">
                  <circle cx="11" cy="11" r="6.5" stroke="#707A86" strokeWidth="2" />
                  <path d="M16 16l4 4" stroke="#707A86" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" style={{ marginLeft: 14 }}>
                  <rect x="3.5" y="5" width="17" height="14" rx="2.5" stroke="#707A86" strokeWidth="1.8" />
                  <path d="M15 5v14" stroke="#707A86" strokeWidth="1.8" />
                </svg>
                <svg width="20" height="20" viewBox="0 0 24 24" style={{ marginLeft: 14 }}>
                  <circle cx="12" cy="5" r="1.8" fill="#707A86" />
                  <circle cx="12" cy="12" r="1.8" fill="#707A86" />
                  <circle cx="12" cy="19" r="1.8" fill="#707A86" />
                </svg>
              </div>

              {/* messages */}
              <div style={{ position: "relative", flex: 1, overflow: "hidden" }}>
                <Wallpaper />
                <div style={{ position: "absolute", left: 0, right: 0, top: 12, textAlign: "center", zIndex: 2 }}>
                  <span style={{ display: "inline-block", padding: "4px 12px", borderRadius: 12, background: "rgba(255,255,255,0.78)", fontFamily: theme.fonts.body, fontWeight: 600, fontSize: 12.5, color: "#7C8B9B" }}>
                    January 1
                  </span>
                </div>

                {/* outgoing user message */}
                {frame >= 6 && (
                  <div
                    style={{
                      position: "absolute",
                      right: 28,
                      top: 46,
                      padding: "9px 14px 8px",
                      borderRadius: "16px 16px 5px 16px",
                      background: "#EEFFDE",
                      boxShadow: "0 1px 2px rgba(16,35,55,0.14)",
                      maxWidth: 430,
                      opacity: userIn,
                      transform: `translateY(${16 * (1 - userIn)}px) scale(${0.94 + 0.06 * userIn})`,
                      transformOrigin: "100% 100%",
                      zIndex: 3,
                    }}
                  >
                    <div style={{ fontFamily: theme.fonts.body, fontWeight: 450, fontSize: 16.5, lineHeight: 1.38, color: "#1F2328" }}>
                      Triage my inbox and plan my week.
                    </div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 4, marginTop: 2 }}>
                      <span style={{ fontFamily: theme.fonts.body, fontSize: 11.5, fontWeight: 500, color: "#69A65F" }}>9:41</span>
                      <SendCheck />
                    </div>
                  </div>
                )}

                {/* typing 1 */}
                {typing1 && (
                  <div
                    style={{
                      position: "absolute",
                      left: 20,
                      top: 150,
                      padding: "10px 14px",
                      borderRadius: "16px 16px 16px 5px",
                      background: "#FFFFFF",
                      boxShadow: "0 1px 2px rgba(16,35,55,0.14)",
                      zIndex: 3,
                    }}
                  >
                    <TypingDots frame={frame} />
                  </div>
                )}

                {/* approval bubble */}
                {frame >= 30 && (
                  <div
                    style={{
                      position: "absolute",
                      left: 20,
                      top: 148,
                      width: bubbleW,
                      height: bubbleH,
                      borderRadius: "16px 16px 16px 5px",
                      background: "#FFFFFF",
                      boxShadow: "0 1px 2px rgba(16,35,55,0.14)",
                      overflow: "hidden",
                      opacity: botIn,
                      transform: `translateY(${16 * (1 - botIn)}px) scale(${0.95 + 0.05 * botIn})`,
                      transformOrigin: "0% 100%",
                      zIndex: 4,
                    }}
                  >
                    <div style={{ position: "absolute", left: 16, right: 16, top: 12, opacity: 1 - clamp01(editT * 2.2) }}>
                      <div style={{ fontFamily: theme.fonts.body, fontWeight: 450, fontSize: 16.5, lineHeight: 1.38, color: "#1F2328" }}>
                        Found 2 urgent emails and a 2 PM focus window. Add two focus blocks?
                      </div>
                      <div style={{ display: "flex", gap: 8, marginTop: 10, opacity: keysIn }}>
                        <div
                          style={{
                            flex: 1,
                            height: 38,
                            borderRadius: 9,
                            background: frame >= 58 && frame < 66 ? "rgba(51,144,236,0.28)" : "rgba(51,144,236,0.12)",
                            border: "1px solid rgba(51,144,236,0.2)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontFamily: theme.fonts.display,
                            fontWeight: 650,
                            fontSize: 15.5,
                            color: "#3390EC",
                            transform: `scale(${frame >= 58 && frame < 64 ? 0.96 : 1})`,
                          }}
                        >
                          Approve
                        </div>
                        <div
                          style={{
                            flex: 1,
                            height: 38,
                            borderRadius: 9,
                            background: "rgba(51,144,236,0.08)",
                            border: "1px solid rgba(51,144,236,0.14)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontFamily: theme.fonts.display,
                            fontWeight: 650,
                            fontSize: 15.5,
                            color: "#6BA5D9",
                            opacity: approved ? 0.4 : 1,
                          }}
                        >
                          Decline
                        </div>
                      </div>
                    </div>
                    <div
                      style={{
                        position: "absolute",
                        left: 16,
                        top: 9,
                        opacity: clamp01((editT - 0.55) * 2.5),
                        fontFamily: theme.fonts.body,
                        fontWeight: 550,
                        fontSize: 16.5,
                        color: "#1F2328",
                        whiteSpace: "nowrap",
                      }}
                    >
                      ✔ Decision recorded: Approved
                    </div>
                  </div>
                )}

                {/* typing 2 */}
                {typing2 && (
                  <div
                    style={{
                      position: "absolute",
                      left: 20,
                      top: 202,
                      padding: "10px 14px",
                      borderRadius: "16px 16px 16px 5px",
                      background: "#FFFFFF",
                      boxShadow: "0 1px 2px rgba(16,35,55,0.14)",
                      zIndex: 3,
                    }}
                  >
                    <TypingDots frame={frame} />
                  </div>
                )}

                {/* final reply */}
                {frame >= 86 && (
                  <div
                    style={{
                      position: "absolute",
                      left: 20,
                      top: 200,
                      maxWidth: 470,
                      padding: "10px 14px 8px",
                      borderRadius: "16px 16px 16px 5px",
                      background: "#FFFFFF",
                      boxShadow: "0 1px 2px rgba(16,35,55,0.14)",
                      opacity: finalIn,
                      transform: `translateY(${16 * (1 - finalIn)}px) scale(${0.95 + 0.05 * finalIn})`,
                      transformOrigin: "0% 100%",
                      zIndex: 4,
                    }}
                  >
                    <div style={{ fontFamily: theme.fonts.body, fontWeight: 450, fontSize: 16.5, lineHeight: 1.38, color: "#1F2328" }}>
                      Done — 2 focus blocks added. Your inbox summary is ready.
                    </div>
                    <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 2 }}>
                      <span style={{ fontFamily: theme.fonts.body, fontSize: 11.5, fontWeight: 500, color: "#98A2AE" }}>9:42</span>
                    </div>
                  </div>
                )}

                {/* cursor inside messages */}
                <CursorArrow x={curX} y={curY} size={36} opacity={curOpacity} scale={press} click={clickT} />
                {clickT > 0 && clickT < 1 && (
                  <div
                    style={{
                      position: "absolute",
                      left: APPROVE_TARGET.x - 16,
                      top: APPROVE_TARGET.y - 16,
                      width: 54,
                      height: 54,
                      borderRadius: "50%",
                      border: `3px solid ${theme.colors.primary}`,
                      opacity: (1 - clickT) * 0.8,
                      transform: `scale(${0.4 + clickT * 1.2})`,
                      zIndex: 30,
                    }}
                  />
                )}
              </div>

              {/* input bar */}
              <div
                style={{
                  height: 56,
                  flex: "none",
                  background: "#FFFFFF",
                  borderTop: "1px solid #E3E8EE",
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  padding: "0 18px",
                }}
              >
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none">
                  <path d="M20 11.5l-8.2 8.2a5 5 0 01-7-7L13 4.5a3.4 3.4 0 014.8 4.8l-8.3 8.3a1.8 1.8 0 01-2.5-2.5l7.5-7.5" stroke="#7A8694" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span style={{ flex: 1, fontFamily: theme.fonts.body, fontWeight: 450, fontSize: 16, color: "#98A2AE" }}>Message</span>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                  <rect x="9" y="3" width="6" height="11" rx="3" stroke="#7A8694" strokeWidth="1.9" />
                  <path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21" stroke="#7A8694" strokeWidth="1.9" strokeLinecap="round" />
                </svg>
              </div>
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </Stage>
  );
};
