import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { Stage } from "../components/Backdrop";
import { GlassPanel } from "../components/ui";
import { AgentGlyph } from "../components/AgentGlyph";
import { AGENTS, BOSS } from "../data/agents";
import { theme } from "../theme";
import { clamp01, easeBetween, easeKeys, spr } from "../lib/motion";

const CHIPS = [
  { label: "Web workspace", icon: "browser" as const },
  { label: "Telegram", icon: "chat" as const },
  { label: "Voice", icon: "voice" as const },
];

export const EndCard: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const whiteIn = 1 - easeBetween(frame, [0, 7], [0, 1], theme.ease.out);
  const zoom = easeKeys(frame, [0, 180], [1.0, 1.035], theme.ease.inOut);

  const markP = spr(frame, fps, 0, theme.spring.bouncy);
  const wordP = spr(frame, fps, 6, theme.spring.smooth);
  const tagP = spr(frame, fps, 14, theme.spring.snappy);

  return (
    <Stage seed={12} cool={0.45}>
      <AbsoluteFill style={{ transform: `scale(${zoom})`, transformOrigin: "50% 48%" }}>
        {/* soft blue spotlight behind mark */}
        <div
          style={{
            position: "absolute",
            left: 960 - 520,
            top: 350 - 360,
            width: 1040,
            height: 720,
            borderRadius: "50%",
            background: "radial-gradient(circle, rgba(10,132,255,0.16), rgba(10,132,255,0) 68%)",
            filter: "blur(20px)",
            transform: `scale(${1 + Math.sin(frame / 26) * 0.03})`,
          }}
        />

        {/* lockup */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 232,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 32,
            height: 230,
          }}
        >
          <div
            style={{
              opacity: markP,
              transform: `scale(${0.55 + 0.45 * markP}) rotate(${-10 * (1 - markP)}deg)`,
              transformOrigin: "50% 60%",
            }}
          >
            <GlassPanel
              strong
              radius={56}
              style={{
                width: 206,
                height: 206,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: `${theme.shadow.glass}, 0 30px 80px -30px ${theme.colors.primary}88`,
              }}
            >
              <AgentGlyph agent={BOSS} size={166} seed={12} />
            </GlassPanel>
          </div>
          <div
            style={{
              fontFamily: theme.fonts.brand,
              fontWeight: 800,
              fontSize: 184,
              lineHeight: 1,
              letterSpacing: "-0.055em",
              color: theme.colors.ink,
              paddingBottom: 14,
              display: "flex",
              alignItems: "baseline",
              opacity: wordP,
              transform: `translateX(${-34 * (1 - wordP)}px)`,
              filter: wordP < 0.99 ? `blur(${10 * (1 - wordP)}px)` : undefined,
            }}
          >
            Me<span style={{ color: theme.colors.primary }}>2</span>
          </div>
        </div>

        {/* tagline */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 502,
            textAlign: "center",
            fontFamily: theme.fonts.display,
            fontWeight: 650,
            fontSize: 48,
            letterSpacing: "-0.03em",
            color: theme.colors.inkDim,
            opacity: tagP,
            transform: `translateY(${18 * (1 - tagP)}px)`,
            filter: tagP < 0.99 ? `blur(${7 * (1 - tagP)}px)` : undefined,
          }}
        >
          Your everyday personal assistant
        </div>

        {/* chips */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 592,
            display: "flex",
            justifyContent: "center",
            gap: 14,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "12px 24px",
              borderRadius: 999,
              background: theme.colors.primary,
              color: "#FFFFFF",
              fontFamily: theme.fonts.display,
              fontWeight: 700,
              fontSize: 29,
              letterSpacing: "-0.01em",
              boxShadow: `0 18px 36px -16px ${theme.colors.primary}bb, inset 0 1px 0 rgba(255,255,255,0.35)`,
              opacity: spr(frame, fps, 20, theme.spring.bouncy),
              transform: `translateY(${16 * (1 - spr(frame, fps, 20, theme.spring.bouncy))}px) scale(${0.9 + 0.1 * spr(frame, fps, 20, theme.spring.bouncy)})`,
            }}
          >
            Alpha
          </div>
          {CHIPS.map((c, i) => {
            const p = spr(frame, fps, 24 + i * 4, theme.spring.snappy);
            return (
              <div
                key={c.label}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "12px 22px",
                  borderRadius: 999,
                  background: "rgba(255,255,255,0.78)",
                  border: "1px solid rgba(255,255,255,0.95)",
                  boxShadow: "0 18px 36px -24px rgba(20,40,90,0.35), inset 0 1px 0 rgba(255,255,255,0.9)",
                  fontFamily: theme.fonts.display,
                  fontWeight: 650,
                  fontSize: 28,
                  letterSpacing: "-0.02em",
                  color: theme.colors.ink,
                  opacity: p,
                  transform: `translateY(${16 * (1 - p)}px) scale(${0.9 + 0.1 * p})`,
                }}
              >
                <span style={{ color: theme.colors.primary, display: "flex" }}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    {c.icon === "browser" && (
                      <>
                        <rect x="3" y="4.5" width="18" height="15" rx="3.5" />
                        <path d="M3 9h18" />
                      </>
                    )}
                    {c.icon === "chat" && (
                      <path d="M4 6.5A3.5 3.5 0 017.5 3h9A3.5 3.5 0 0120 6.5v5a3.5 3.5 0 01-3.5 3.5H11l-4.5 3.5v-3.5h-.5A2 2 0 014 12.5z" />
                    )}
                    {c.icon === "voice" && (
                      <>
                        <rect x="9" y="3" width="6" height="11" rx="3" />
                        <path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5v3" />
                      </>
                    )}
                  </svg>
                </span>
                {c.label}
              </div>
            );
          })}
        </div>

        {/* agent roster row */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 742,
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-end",
            gap: 16,
            height: 140,
          }}
        >
          {AGENTS.map((agent, i) => {
            const p = spr(frame, fps, 26 + i * 3, theme.spring.bouncy);
            const isBoss = agent.id === "boss";
            const size = isBoss ? 112 : 94;
            return (
              <div
                key={agent.id}
                style={{
                  opacity: p,
                  transform: `translateY(${38 * (1 - p)}px) scale(${0.5 + 0.5 * p})`,
                  transformOrigin: "50% 70%",
                }}
              >
                <AgentGlyph agent={agent} size={size} seed={i + 2} />
              </div>
            );
          })}
        </div>

        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 42,
            textAlign: "center",
            fontFamily: theme.fonts.body,
            fontWeight: 600,
            fontSize: 25,
            letterSpacing: "0.02em",
            color: theme.colors.inkFaint,
            opacity: spr(frame, fps, 50, theme.spring.smooth) * 0.95,
          }}
        >
          Go control plane · Python cognitive plane · React workspace
        </div>
      </AbsoluteFill>

      <AbsoluteFill style={{ background: "#FFFFFF", opacity: clamp01(whiteIn), pointerEvents: "none" }} />
    </Stage>
  );
};
