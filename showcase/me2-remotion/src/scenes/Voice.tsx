import React from "react";
import {
  AbsoluteFill,
  Img,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Stage } from "../components/Backdrop";
import { GlassPanel, Kicker } from "../components/ui";
import { Icon } from "../components/Icons";
import { theme } from "../theme";
import { clamp01, easeBetween, easeKeys, spr } from "../lib/motion";

export const Voice: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const whiteIn = 1 - easeBetween(frame, [0, 12], [0, 1], theme.ease.out);
  const whiteOut = easeBetween(frame, [198, 210], [0, 1], theme.ease.in);

  const scale = easeKeys(frame, [0, 46, 140, 210], [1.03, 0.982, 0.972, 0.982], theme.ease.inOut);
  const ry = easeKeys(frame, [0, 60, 210], [-4.5, -2.2, -0.8], theme.ease.inOut);
  const rx = easeKeys(frame, [0, 60, 210], [3, 1.6, 0.6], theme.ease.inOut);

  const headIn = spr(frame, fps, 0, theme.spring.snappy);
  const orbIn = spr(frame, fps, 0, theme.spring.bouncy);

  const listening = frame >= 20 && frame < 78;
  const thinking = frame >= 78 && frame < 102;
  const speaking = frame >= 102;

  const amp = listening
    ? 1
    : thinking
    ? 0.3
    : speaking
    ? 0.92
    : 0.12;
  const rate = listening ? 0.58 : speaking ? 0.44 : 0.2;

  const bars = Array.from({ length: 11 }).map((_, i) => {
    const wave = Math.sin(frame * rate + i * 1.15 + Math.sin(frame / 17 + i) * 0.8);
    const h = 22 + (0.5 + 0.5 * wave) * 140 * amp;
    return h;
  });

  const halo = (k: number) => {
    const t = ((frame + k * 34) % 102) / 102;
    return { scale: 1 + t * 0.72, opacity: (1 - t) * 0.34 };
  };

  const bubbleIn = spr(frame, fps, 20, theme.spring.bouncy);
  const replyIn = spr(frame, fps, 108, theme.spring.bouncy);

  return (
    <Stage seed={11} cool={0.4}>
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
            <Kicker>08 — Voice</Kicker>
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 156,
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
            Talk to it.
            <br />
            It talks
            <br />
            <span style={{ color: theme.colors.primary }}>back.</span>
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 424,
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
            Live audio-to-audio, with local Kokoro and Piper voices.
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 520,
              display: "flex",
              flexWrap: "wrap",
              gap: 12,
              width: 480,
              transform: "translateZ(120px)",
            }}
          >
            {[
              { icon: "mic" as const, label: "Live audio-to-audio" },
              { icon: "voice" as const, label: "Kokoro / Piper" },
            ].map((c, i) => {
              const p = spr(frame, fps, 26 + i * 5, theme.spring.snappy);
              return (
                <div
                  key={c.label}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "12px 20px",
                    borderRadius: 999,
                    background: "rgba(255,255,255,0.78)",
                    border: "1px solid rgba(255,255,255,0.95)",
                    boxShadow: "0 16px 32px -22px rgba(20,40,90,0.35), inset 0 1px 0 rgba(255,255,255,0.9)",
                    opacity: p,
                    transform: `translateY(${16 * (1 - p)}px) scale(${0.9 + 0.1 * p})`,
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

          {/* real composer Live dock */}
          <div
            style={{
              position: "absolute",
              left: 56,
              top: 652,
              width: 424,
              opacity: spr(frame, fps, 40, theme.spring.snappy),
              transform: `translateY(${20 * (1 - spr(frame, fps, 40, theme.spring.snappy))}px) translateZ(130px)`,
            }}
          >
            <GlassPanel strong radius={26} style={{ padding: "10px 14px" }}>
              <Img
                src={staticFile("captures/composer-dock.png")}
                style={{ width: "100%", display: "block", borderRadius: 16 }}
              />
            </GlassPanel>
          </div>

          {/* user speech card */}
          <div
            style={{
              position: "absolute",
              left: 682,
              top: 300,
              width: 350,
              opacity: bubbleIn,
              transform: `translateX(${-26 * (1 - bubbleIn)}px) translateZ(160px) scale(${0.9 + 0.1 * bubbleIn})`,
            }}
          >
            <GlassPanel
              strong
              radius={28}
              style={{
                padding: "20px 22px",
                borderLeft: `5px solid ${theme.colors.primary}`,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                <Icon name="mic" size={24} color={theme.colors.primary} />
                <span
                  style={{
                    fontFamily: theme.fonts.display,
                    fontWeight: 700,
                    fontSize: 22,
                    letterSpacing: "0.06em",
                    textTransform: "uppercase",
                    color: theme.colors.primary,
                  }}
                >
                  You
                </span>
              </div>
              <div
                style={{
                  fontFamily: theme.fonts.display,
                  fontWeight: 650,
                  fontSize: 30,
                  letterSpacing: "-0.025em",
                  color: theme.colors.ink,
                  lineHeight: 1.2,
                }}
              >
                Plan my week.
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 4, height: 34, marginTop: 10 }}>
                {Array.from({ length: 16 }).map((_, i) => (
                  <span
                    key={i}
                    style={{
                      width: 4,
                      borderRadius: 2,
                      height: 6 + 22 * (0.5 + 0.5 * Math.sin(frame * 0.5 + i * 0.9)),
                      background: theme.colors.primary,
                      opacity: 0.55,
                    }}
                  />
                ))}
              </div>
            </GlassPanel>
          </div>

          {/* reply card */}
          <div
            style={{
              position: "absolute",
              left: 1488,
              top: 312,
              width: 354,
              opacity: replyIn,
              transform: `translateX(${26 * (1 - replyIn)}px) translateZ(170px) scale(${0.9 + 0.1 * replyIn})`,
            }}
          >
            <GlassPanel
              strong
              radius={28}
              style={{
                padding: "20px 22px",
                borderLeft: `5px solid ${theme.colors.green}`,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                <Icon name="voice" size={24} color={theme.colors.greenDeep} />
                <span
                  style={{
                    fontFamily: theme.fonts.display,
                    fontWeight: 700,
                    fontSize: 22,
                    letterSpacing: "0.06em",
                    textTransform: "uppercase",
                    color: theme.colors.greenDeep,
                  }}
                >
                  Me2
                </span>
              </div>
              <div
                style={{
                  fontFamily: theme.fonts.display,
                  fontWeight: 650,
                  fontSize: 28,
                  letterSpacing: "-0.025em",
                  color: theme.colors.ink,
                  lineHeight: 1.22,
                }}
              >
                Done — focus blocks at 9:00 and 2:00.
              </div>
              <div
                style={{
                  marginTop: 10,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  fontFamily: theme.fonts.body,
                  fontWeight: 650,
                  fontSize: 21,
                  color: theme.colors.greenDeep,
                }}
              >
                <Icon name="check" size={20} color={theme.colors.greenDeep} strokeWidth={2.6} />
                Calendar updated
              </div>
            </GlassPanel>
          </div>

          {/* hero voice orb */}
          <div
            style={{
              position: "absolute",
              left: 1270 - 220,
              top: 430 - 220,
              width: 440,
              height: 440,
              transform: `translateY(${Math.sin(frame / 28) * 6}px) translateZ(110px) scale(${0.86 + 0.14 * orbIn})`,
              opacity: orbIn,
            }}
          >
            {[0, 1, 2].map((k) => {
              const h = halo(k);
              return (
                <div
                  key={k}
                  style={{
                    position: "absolute",
                    inset: 0,
                    borderRadius: "50%",
                    border: `2px solid ${theme.colors.primary}`,
                    opacity: h.opacity,
                    transform: `scale(${h.scale})`,
                  }}
                />
              );
            })}
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: "50%",
                background:
                  "radial-gradient(circle at 34% 28%, #FFFFFF 0%, #EAF4FF 44%, #D8E9FF 100%)",
                border: "1px solid rgba(255,255,255,0.95)",
                boxShadow: `0 46px 100px -34px rgba(10,132,255,0.55), 0 18px 44px -20px rgba(20,40,90,0.25), inset 0 2px 0 rgba(255,255,255,0.9)`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              {bars.map((h, i) => (
                <div
                  key={i}
                  style={{
                    width: 17,
                    height: h,
                    borderRadius: 9,
                    background: `linear-gradient(180deg, ${theme.colors.primary}, ${theme.colors.primaryDeep})`,
                    opacity: 0.92,
                    boxShadow: `0 4px 14px -4px ${theme.colors.primary}88`,
                  }}
                />
              ))}
            </div>
            {/* small badge inside bottom */}
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                transform: "translate(-50%, 150px)",
              }}
            >
              <GlassPanel
                strong
                radius={999}
                style={{
                  padding: "10px 20px",
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 5,
                    background: listening || speaking ? theme.colors.primary : theme.colors.inkFaint,
                    boxShadow:
                      listening || speaking ? `0 0 0 5px ${theme.colors.primary}22` : undefined,
                  }}
                />
                <span
                  style={{
                    fontFamily: theme.fonts.display,
                    fontWeight: 650,
                    fontSize: 26,
                    letterSpacing: "-0.02em",
                    color: theme.colors.ink,
                    minWidth: 112,
                    textAlign: "center",
                  }}
                >
                  {listening ? "Listening…" : thinking ? "Thinking…" : speaking ? "Speaking…" : "Ready"}
                </span>
              </GlassPanel>
            </div>
          </div>

          {/* real voice settings card */}
          <div
            style={{
              position: "absolute",
              left: 980,
              top: 884,
              width: 820,
              opacity: spr(frame, fps, 56, theme.spring.snappy),
              transform: `translateY(${20 * (1 - spr(frame, fps, 56, theme.spring.snappy))}px) translateZ(120px)`,
            }}
          >
            <GlassPanel strong radius={26} style={{ padding: "8px 12px" }}>
              <Img
                src={staticFile("captures/voice-card.png")}
                style={{ width: "100%", display: "block", borderRadius: 18 }}
              />
            </GlassPanel>
          </div>
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: "#FFFFFF", opacity: clamp01(whiteOut), pointerEvents: "none" }} />
    </Stage>
  );
};
