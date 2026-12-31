import React from "react";
import {
  AbsoluteFill,
  Img,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Stage } from "../components/Backdrop";
import { GlassPanel, Kicker, CursorArrow } from "../components/ui";
import { Icon } from "../components/Icons";
import { AgentGlyph } from "../components/AgentGlyph";
import { AGENT_BY_ID } from "../data/agents";
import { theme } from "../theme";
import { clamp01, easeBetween, easeKeys, spr } from "../lib/motion";

const CHAT_TARGET = { x: 98, y: 321 };

export const Telegram: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const whiteIn = 1 - easeBetween(frame, [0, 12], [0, 1], theme.ease.out);
  const whiteOut = easeBetween(frame, [198, 210], [0, 1], theme.ease.in);

  const scale = easeKeys(frame, [0, 46, 140, 210], [1.035, 0.982, 0.97, 0.978], theme.ease.inOut);
  const ry = easeKeys(frame, [0, 60, 150, 210], [-7, -3.4, -2.6, -1], theme.ease.inOut);
  const rx = easeKeys(frame, [0, 60, 210], [4, 2, 0.8], theme.ease.inOut);

  const headIn = spr(frame, fps, 0, theme.spring.snappy);
  const phoneIn = spr(frame, fps, 0, theme.spring.smooth);

  const userIn = spr(frame, fps, 16, theme.spring.bouncy);
  const typing1 = frame >= 26 && frame < 48;
  const botIn = spr(frame, fps, 48, theme.spring.bouncy);
  const approved = frame >= 112;
  const typing2 = frame >= 122 && frame < 142;
  const finalIn = spr(frame, fps, 142, theme.spring.bouncy);

  // cursor path on phone screen
  const curX = easeBetween(frame, [72, 104], [250, CHAT_TARGET.x], theme.ease.inOut);
  const curY = easeBetween(frame, [72, 104], [600, CHAT_TARGET.y], theme.ease.inOut);
  const clickT = frame >= 112 ? Math.min(1, (frame - 112) / 14) : 0;
  const press = frame >= 112 && frame < 120 ? 0.86 : 1;
  const cursorOpacity = easeBetween(frame, [66, 76], [0, 1], theme.ease.out) * (1 - easeBetween(frame, [130, 142], [0, 1], theme.ease.out));

  const typingDots = (seed: number) => (
    <div style={{ display: "flex", gap: 5, alignItems: "center", height: 24 }}>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          style={{
            width: 8,
            height: 8,
            borderRadius: 4,
            background: theme.colors.inkFaint,
            transform: `translateY(${Math.sin((frame + seed * 6 + i * 3) / 2.2) * 3}px)`,
            opacity: 0.55 + 0.45 * Math.sin((frame + seed * 6 + i * 3) / 2.2),
          }}
        />
      ))}
    </div>
  );

  return (
    <Stage seed={10} cool={0.3}>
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
          <div style={{ position: "absolute", left: 56, top: 60, transform: "translateZ(60px)" }}>
            <Kicker>07 — Telegram</Kicker>
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 162,
              width: 480,
              fontFamily: theme.fonts.display,
              fontWeight: 800,
              fontSize: 88,
              lineHeight: 0.96,
              letterSpacing: "-0.05em",
              color: theme.colors.ink,
              opacity: headIn,
              transform: `translateY(${34 * (1 - headIn)}px) translateZ(80px)`,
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
              top: 356,
              width: 480,
              fontFamily: theme.fonts.body,
              fontWeight: 500,
              fontSize: 30,
              lineHeight: 1.34,
              color: theme.colors.inkDim,
              opacity: spr(frame, fps, 4, theme.spring.smooth),
              transform: "translateZ(80px)",
            }}
          >
            Approve tasks, get answers, and start new requests from Telegram.
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 520,
              width: 420,
              opacity: spr(frame, fps, 38, theme.spring.snappy),
              transform: `translateY(${24 * (1 - spr(frame, fps, 38, theme.spring.snappy))}px) translateZ(140px)`,
            }}
          >
            <GlassPanel strong radius={26} style={{ padding: "8px 10px" }}>
              <Img
                src={staticFile("captures/agent-chatty.png")}
                style={{ width: "100%", display: "block", borderRadius: 18 }}
              />
            </GlassPanel>
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 694,
              display: "flex",
              flexDirection: "column",
              gap: 12,
              transform: "translateZ(110px)",
            }}
          >
            {[
              { icon: "chat" as const, label: "Reads chats & voice notes" },
              { icon: "shield" as const, label: "Drafts wait for your OK" },
            ].map((c, i) => {
              const p = spr(frame, fps, 52 + i * 5, theme.spring.snappy);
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
                    transform: `translateX(${-20 * (1 - p)}px)`,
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

          {/* floating chips */}
          <div
            style={{
              position: "absolute",
              left: 1556,
              top: 132,
              opacity: spr(frame, fps, 72, theme.spring.bouncy),
              transform: `translateY(${22 * (1 - spr(frame, fps, 72, theme.spring.bouncy))}px) translateZ(220px) rotate(2deg)`,
            }}
          >
            <GlassPanel strong radius={999} style={{ padding: "13px 22px", display: "flex", alignItems: "center", gap: 10 }}>
              <Icon name="shield" size={24} color={theme.colors.primary} />
              <span style={{ fontFamily: theme.fonts.display, fontWeight: 650, fontSize: 27, color: theme.colors.ink, letterSpacing: "-0.02em" }}>
                Approve in chat
              </span>
            </GlassPanel>
          </div>
          <div
            style={{
              position: "absolute",
              left: 1500,
              top: 842,
              opacity: spr(frame, fps, 132, theme.spring.bouncy),
              transform: `translateY(${22 * (1 - spr(frame, fps, 132, theme.spring.bouncy))}px) translateZ(230px) rotate(-2deg)`,
            }}
          >
            <GlassPanel strong radius={999} style={{ padding: "13px 22px", display: "flex", alignItems: "center", gap: 10 }}>
              <Icon name="voice" size={24} color={theme.colors.primary} />
              <span style={{ fontFamily: theme.fonts.display, fontWeight: 650, fontSize: 27, color: theme.colors.ink, letterSpacing: "-0.02em" }}>
                Voice notes → text
              </span>
            </GlassPanel>
          </div>

          {/* phone */}
          <div
            style={{
              position: "absolute",
              left: 1168,
              top: 168,
              width: 392,
              height: 768,
              borderRadius: 62,
              background: "#111923",
              padding: 12,
              boxShadow: "0 56px 110px -38px rgba(20,40,90,0.55), 0 0 0 1px rgba(255,255,255,0.1)",
              opacity: phoneIn,
              transform: `translateY(${46 * (1 - phoneIn)}px) translateZ(80px) scale(${0.94 + 0.06 * phoneIn})`,
              transformOrigin: "50% 50%",
            }}
          >
            <div
              style={{
                position: "relative",
                width: 368,
                height: 744,
                borderRadius: 50,
                overflow: "hidden",
                background: "#F2F6FC",
              }}
            >
              {/* status bar */}
              <div
                style={{
                  height: 40,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "8px 26px 0",
                  fontFamily: theme.fonts.display,
                  fontWeight: 700,
                  fontSize: 16,
                  color: theme.colors.ink,
                  background: "#FFFFFF",
                }}
              >
                <span>9:41</span>
                <div style={{ width: 82, height: 22, borderRadius: 12, background: "#0B0F19" }} />
                <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                  <span style={{ width: 4, height: 8, background: theme.colors.ink, borderRadius: 2 }} />
                  <span style={{ width: 4, height: 11, background: theme.colors.ink, borderRadius: 2 }} />
                  <span style={{ width: 14, height: 11, background: theme.colors.ink, borderRadius: 4 }} />
                </div>
              </div>

              {/* chat header */}
              <div
                style={{
                  height: 74,
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "0 16px 0 12px",
                  background: "#FFFFFF",
                  borderBottom: "1px solid rgba(15,23,42,0.07)",
                }}
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                  <path d="M15 4 L7 12 L15 20" stroke={theme.colors.primary} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: "50%",
                    background: "#EEF4FF",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    overflow: "hidden",
                    border: "1px solid rgba(10,132,255,0.18)",
                  }}
                >
                  <AgentGlyph agent={AGENT_BY_ID.boss} size={44} seed={10} />
                </div>
                <div style={{ flex: 1 }}>
                  <div
                    style={{
                      fontFamily: theme.fonts.display,
                      fontWeight: 750,
                      fontSize: 22,
                      letterSpacing: "-0.02em",
                      color: theme.colors.ink,
                      lineHeight: 1.1,
                    }}
                  >
                    Me2 Bot
                  </div>
                  <div
                    style={{
                      fontFamily: theme.fonts.body,
                      fontWeight: 500,
                      fontSize: 16,
                      color: theme.colors.primary,
                    }}
                  >
                    {typing1 || typing2 ? "typing…" : "bot"}
                  </div>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 3, padding: 8 }}>
                  {[0, 1, 2].map((i) => (
                    <span key={i} style={{ width: 4, height: 4, borderRadius: 2, background: theme.colors.inkFaint }} />
                  ))}
                </div>
              </div>

              {/* messages */}
              <div style={{ position: "absolute", left: 0, right: 0, top: 114, bottom: 0 }}>
                <div
                  style={{
                    position: "absolute",
                    left: 0,
                    right: 0,
                    top: 14,
                    margin: "0 auto",
                    width: "fit-content",
                    padding: "5px 14px",
                    borderRadius: 14,
                    background: "rgba(15,23,42,0.06)",
                    fontFamily: theme.fonts.body,
                    fontWeight: 600,
                    fontSize: 15,
                    color: theme.colors.inkDim,
                  }}
                >
                  Today
                </div>

                {/* user message */}
                {frame >= 16 && (
                  <div
                    style={{
                      position: "absolute",
                      right: 14,
                      top: 50,
                      maxWidth: 278,
                      padding: "12px 16px 10px",
                      borderRadius: "22px 22px 7px 22px",
                      background: theme.colors.primary,
                      color: "#FFFFFF",
                      fontFamily: theme.fonts.body,
                      fontWeight: 500,
                      fontSize: 23,
                      lineHeight: 1.32,
                      boxShadow: `0 14px 26px -16px ${theme.colors.primary}bb`,
                      opacity: userIn,
                      transform: `translateY(${18 * (1 - userIn)}px) scale(${0.92 + 0.08 * userIn})`,
                      transformOrigin: "100% 100%",
                    }}
                  >
                    Triage my inbox and plan my week.
                  </div>
                )}

                {/* typing 1 */}
                {typing1 && (
                  <div
                    style={{
                      position: "absolute",
                      left: 14,
                      top: 148,
                      padding: "12px 16px",
                      borderRadius: "20px 20px 20px 7px",
                      background: "#FFFFFF",
                      boxShadow: "0 10px 24px -16px rgba(20,40,90,0.3)",
                    }}
                  >
                    {typingDots(1)}
                  </div>
                )}

                {/* bot message */}
                {frame >= 48 && (
                  <div
                    style={{
                      position: "absolute",
                      left: 14,
                      top: 146,
                      width: 314,
                      padding: "14px 16px 14px",
                      borderRadius: "20px 20px 20px 7px",
                      background: "#FFFFFF",
                      boxShadow: "0 12px 28px -18px rgba(20,40,90,0.32)",
                      opacity: botIn,
                      transform: `translateY(${20 * (1 - botIn)}px) scale(${0.94 + 0.06 * botIn})`,
                      transformOrigin: "0% 100%",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        marginBottom: 8,
                      }}
                    >
                      <div
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 10,
                          background: theme.colors.primarySoft,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          color: theme.colors.primary,
                        }}
                      >
                        <Icon name="shield" size={18} color={theme.colors.primary} />
                      </div>
                      <span
                        style={{
                          fontFamily: theme.fonts.display,
                          fontWeight: 700,
                          fontSize: 21,
                          letterSpacing: "-0.02em",
                          color: theme.colors.ink,
                        }}
                      >
                        Approval needed
                      </span>
                    </div>
                    <div
                      style={{
                        fontFamily: theme.fonts.body,
                        fontWeight: 500,
                        fontSize: 22,
                        lineHeight: 1.34,
                        color: theme.colors.ink,
                      }}
                    >
                      Found 2 urgent emails and a 2 PM focus window. Add two focus blocks?
                    </div>
                    <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                      <div
                        style={{
                          flex: 1,
                          height: 46,
                          borderRadius: 14,
                          background: approved ? theme.colors.green : theme.colors.primary,
                          color: "#FFFFFF",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 6,
                          fontFamily: theme.fonts.display,
                          fontWeight: 700,
                          fontSize: 21,
                          boxShadow: `0 12px 24px -14px ${(approved ? theme.colors.green : theme.colors.primary) + "cc"}`,
                          transform: `scale(${frame >= 112 && frame < 120 ? 0.93 : 1})`,
                        }}
                      >
                        <Icon name="check" size={20} color="#FFFFFF" strokeWidth={2.6} />
                        {approved ? "Approved" : "Approve"}
                      </div>
                      <div
                        style={{
                          flex: 1,
                          height: 46,
                          borderRadius: 14,
                          background: "#F1F5FB",
                          color: theme.colors.inkDim,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontFamily: theme.fonts.display,
                          fontWeight: 650,
                          fontSize: 21,
                          opacity: approved ? 0.35 : 1,
                        }}
                      >
                        Decline
                      </div>
                    </div>
                  </div>
                )}

                {typing2 && (
                  <div
                    style={{
                      position: "absolute",
                      left: 14,
                      top: 374,
                      padding: "12px 16px",
                      borderRadius: "20px 20px 20px 7px",
                      background: "#FFFFFF",
                      boxShadow: "0 10px 24px -16px rgba(20,40,90,0.3)",
                    }}
                  >
                    {typingDots(2)}
                  </div>
                )}

                {frame >= 142 && (
                  <div
                    style={{
                      position: "absolute",
                      left: 14,
                      top: 372,
                      right: 14,
                      padding: "14px 16px",
                      borderRadius: "20px 20px 20px 7px",
                      background: "#FFFFFF",
                      boxShadow: "0 12px 28px -18px rgba(20,40,90,0.32)",
                      opacity: finalIn,
                      transform: `translateY(${18 * (1 - finalIn)}px) scale(${0.95 + 0.05 * finalIn})`,
                      transformOrigin: "0% 100%",
                    }}
                  >
                    <div
                      style={{
                        fontFamily: theme.fonts.body,
                        fontWeight: 500,
                        fontSize: 22,
                        lineHeight: 1.34,
                        color: theme.colors.ink,
                      }}
                    >
                      Done — 2 focus blocks added. Your inbox summary is ready.
                    </div>
                    <div
                      style={{
                        marginTop: 8,
                        display: "flex",
                        alignItems: "center",
                        gap: 7,
                        fontFamily: theme.fonts.display,
                        fontWeight: 650,
                        fontSize: 18,
                        color: theme.colors.greenDeep,
                      }}
                    >
                      <Icon name="check" size={18} color={theme.colors.greenDeep} strokeWidth={2.6} />
                      Completed safely
                    </div>
                  </div>
                )}

                {/* cursor + tap ring */}
                <CursorArrow
                  x={curX}
                  y={curY}
                  size={44}
                  opacity={cursorOpacity}
                  scale={press}
                  click={clickT}
                />
                {clickT > 0 && clickT < 1 && (
                  <div
                    style={{
                      position: "absolute",
                      left: CHAT_TARGET.x - 18,
                      top: CHAT_TARGET.y - 18,
                      width: 62,
                      height: 62,
                      borderRadius: "50%",
                      border: `3px solid ${theme.colors.primary}`,
                      opacity: (1 - clickT) * 0.8,
                      transform: `scale(${0.4 + clickT * 1.2})`,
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
