import React from "react";
import {
  AbsoluteFill,
  Img,
  OffthreadVideo,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Stage } from "../components/Backdrop";
import { BrowserWindow } from "../components/BrowserWindow";
import { GlassPanel, Kicker, zoomTransform } from "../components/ui";
import { Icon } from "../components/Icons";
import { AgentGlyph } from "../components/AgentGlyph";
import { AGENT_BY_ID } from "../data/agents";
import { theme } from "../theme";
import { clamp01, easeBetween, easeKeys, spr } from "../lib/motion";
import { CREATOR_TIMES } from "../timeline";

const ZOOM_KEYS = [
  { f: 0, z: 1.0, cx: 960, cy: 540 },
  { f: 68, z: 1.0, cx: 960, cy: 540 },
  { f: 106, z: 1.72, cx: 820, cy: 410 },
  { f: 244, z: 1.79, cx: 820, cy: 420 },
];

const TRAITS = [
  { label: "Shape", icon: "layers" as const },
  { label: "Color", icon: "spark" as const },
  { label: "Eyes", icon: "grid" as const },
];

const Headline: React.FC<{ frame: number }> = ({ frame }) => {
  const { fps } = useVideoConfig();
  const swapped = frame >= 246;
  const enterA = spr(frame, fps, 0, theme.spring.snappy);
  const exitA = easeBetween(frame, [238, 250], [0, 1], theme.ease.in);
  const enterB = spr(frame, fps, 250, theme.spring.snappy);
  return (
    <div style={{ position: "absolute", left: 64, top: 176, width: 390, height: 280 }}>
      {!swapped && (
        <div
          style={{
            fontFamily: theme.fonts.display,
            fontWeight: 800,
            fontSize: 82,
            lineHeight: 0.98,
            letterSpacing: "-0.05em",
            color: theme.colors.ink,
            opacity: enterA * (1 - exitA),
            transform: `translateY(${34 * (1 - enterA) - 16 * exitA}px) scale(${0.93 + 0.07 * enterA})`,
            filter: enterA < 0.99 || exitA > 0 ? `blur(${8 * (1 - enterA) + 6 * exitA}px)` : undefined,
          }}
        >
          Make them
          <br />
          <span style={{ color: theme.colors.primary }}>yours.</span>
        </div>
      )}
      {swapped && (
        <div
          style={{
            fontFamily: theme.fonts.display,
            fontWeight: 800,
            fontSize: 80,
            lineHeight: 0.98,
            letterSpacing: "-0.05em",
            color: theme.colors.ink,
            opacity: enterB,
            transform: `translateY(${30 * (1 - enterB)}px) scale(${0.93 + 0.07 * enterB})`,
            filter: enterB < 0.99 ? `blur(${8 * (1 - enterB)}px)` : undefined,
          }}
        >
          A team
          <br />
          that&rsquo;s <span style={{ color: theme.colors.primary }}>yours.</span>
        </div>
      )}
    </div>
  );
};

export const AgentCreator: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const whiteIn = 1 - easeBetween(frame, [0, 12], [0, 1], theme.ease.out);
  const toLineup = frame >= 246;
  const lineupP = spr(frame, fps, 250, theme.spring.smooth);
  const mascotExit = easeBetween(frame, [240, 252], [0, 1], theme.ease.in);

  // camera : subtle orbit + click bumps
  const clickBump = CREATOR_TIMES.random.reduce((acc, f) => {
    const d = (frame - f) / 7;
    return acc + Math.exp(-d * d) * 0.007;
  }, 0);
  const scale = easeKeys(frame, [0, 50, 246, 300], [1.035, 0.985, 0.992, 0.98], theme.ease.inOut) + clickBump;
  const ry = easeKeys(frame, [0, 60, 246, 300], [-6.5, -3.2, -2.6, -1.2], theme.ease.inOut);
  const rx = easeKeys(frame, [0, 60, 246, 300], [4.5, 2.2, 2.0, 0.8], theme.ease.inOut);

  const firstRandom = CREATOR_TIMES.random[0];
  const randomIdx = frame < firstRandom ? -1 : Math.min(5, Math.floor((frame - firstRandom) / 24.2));
  const activeTrait = randomIdx >= 0 ? randomIdx % 3 : -1;
  const traitFlash =
    randomIdx >= 0 ? Math.max(0, 1 - ((frame - firstRandom) % 24.2) / 6) : 0;

  const chipsEnter = spr(frame, fps, 44, theme.spring.snappy);

  return (
    <Stage seed={3} cool={0.25}>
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
          {/* Kicker */}
          <div style={{ position: "absolute", left: 64, top: 62, transform: "translateZ(60px)" }}>
            <Kicker>02 — Agent creator</Kicker>
          </div>
          <Headline frame={frame} />

          {/* Trait chips */}
          <div
            style={{
              position: "absolute",
              left: 64,
              top: 470,
              display: "flex",
              flexDirection: "column",
              gap: 14,
              opacity: toLineup ? 0 : chipsEnter,
              transform: "translateZ(100px)",
            }}
          >
            {TRAITS.map((t, i) => {
              const active = activeTrait === i;
              const activeP = active ? 1 : 0;
              return (
                <div
                  key={t.label}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 14,
                    width: 344,
                    padding: "15px 20px",
                    borderRadius: 22,
                    background: active
                      ? `rgba(10,132,255,${0.10 + 0.08 * traitFlash})`
                      : "rgba(255,255,255,0.72)",
                    border: `1px solid ${active ? "rgba(10,132,255,0.45)" : "rgba(255,255,255,0.95)"}`,
                    boxShadow: active
                      ? `0 18px 40px -18px rgba(10,132,255,0.45), inset 0 1px 0 rgba(255,255,255,0.9)`
                      : "0 16px 34px -22px rgba(20,40,90,0.3), inset 0 1px 0 rgba(255,255,255,0.9)",
                    transform: `translateX(${8 * activeP}px) scale(${1 + 0.025 * traitFlash * activeP})`,
                    transition: "none",
                  }}
                >
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 13,
                      background: active ? theme.colors.primary : "rgba(15,23,42,0.06)",
                      color: active ? "#FFFFFF" : theme.colors.inkDim,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name={t.icon} size={24} />
                  </div>
                  <div
                    style={{
                      fontFamily: theme.fonts.display,
                      fontWeight: 700,
                      fontSize: 32,
                      letterSpacing: "-0.02em",
                      color: active ? theme.colors.primaryDeep : theme.colors.ink,
                      flex: 1,
                    }}
                  >
                    {t.label}
                  </div>
                  <div
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 5,
                      background: active ? theme.colors.primary : "rgba(15,23,42,0.14)",
                    }}
                  />
                </div>
              );
            })}
          </div>

          {/* lineup stats */}
          {toLineup && (
            <div
              style={{
                position: "absolute",
                left: 64,
                top: 470,
                display: "flex",
                flexDirection: "column",
                gap: 16,
                opacity: spr(frame, fps, 262, theme.spring.snappy),
                transform: "translateZ(100px)",
              }}
            >
              {[
                { n: "12", l: "agents" },
                { n: "12", l: "active" },
                { n: "2", l: "custom looks" },
              ].map((s, i) => (
                <div
                  key={s.l}
                  style={{
                    display: "flex",
                    alignItems: "baseline",
                    gap: 12,
                    opacity: spr(frame, fps, 264 + i * 4, theme.spring.snappy),
                    transform: `translateX(${30 * (1 - spr(frame, fps, 264 + i * 4, theme.spring.snappy))}px)`,
                  }}
                >
                  <span
                    style={{
                      fontFamily: theme.fonts.display,
                      fontWeight: 800,
                      fontSize: 68,
                      letterSpacing: "-0.05em",
                      color: theme.colors.primary,
                      lineHeight: 1,
                    }}
                  >
                    {s.n}
                  </span>
                  <span
                    style={{
                      fontFamily: theme.fonts.display,
                      fontWeight: 600,
                      fontSize: 34,
                      letterSpacing: "-0.02em",
                      color: theme.colors.inkDim,
                    }}
                  >
                    {s.l}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Mascot Lab window (video) */}
          {!toLineup && (
            <div
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                opacity: 1 - mascotExit,
                transform: `translateY(${40 * mascotExit}px) scale(${1 - 0.05 * mascotExit})`,
                filter: mascotExit > 0 ? `blur(${10 * mascotExit}px)` : undefined,
              }}
            >
              <BrowserWindow
                width={1360}
                height={817}
                url="mascot-lab — agent appearance studio"
                style={{ position: "absolute", left: 480, top: 165 }}
              >
                <div style={{ position: "absolute", left: 0, top: 0, width: 1360, height: 765, overflow: "hidden" }}>
                  <div
                    style={{
                      position: "absolute",
                      left: 0,
                      top: 0,
                      width: 1920,
                      height: 1080,
                      transformOrigin: "0 0",
                      transform: zoomTransform(frame, ZOOM_KEYS, 1360, 765, 1920, 1080),
                    }}
                  >
                    <OffthreadVideo
                      src={staticFile("clips/mascot-flow.mp4")}
                      trimBefore={96}
                      muted
                      style={{ width: 1920, height: 1080, display: "block" }}
                    />
                  </div>
                </div>
                {/* random click flash tint inside screen */}
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    background: theme.colors.primary,
                    opacity: randomIdx >= 0 ? traitFlash * 0.05 : 0,
                    pointerEvents: "none",
                    zIndex: 3,
                  }}
                />
              </BrowserWindow>
            </div>
          )}

          {/* Lineup window (still) */}
          {toLineup && (
            <div
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                opacity: lineupP,
                transform: `translateY(${44 * (1 - lineupP)}px) scale(${0.92 + 0.08 * lineupP})`,
                filter: lineupP < 0.99 ? `blur(${12 * (1 - lineupP)}px)` : undefined,
              }}
            >
              <BrowserWindow
                width={1360}
                height={817}
                url="mascot-lab — lineup"
                style={{ position: "absolute", left: 480, top: 165 }}
              >
                <div style={{ position: "absolute", left: 0, top: 0, width: 1360, height: 765, overflow: "hidden" }}>
                  <Img
                    src={staticFile("captures/mascot-lineup.png")}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      transform: `scale(${1.02 + 0.03 * easeBetween(frame, [250, 300], [0, 1], theme.ease.inOut)})`,
                      transformOrigin: "50% 40%",
                    }}
                  />
                </div>
                {/* blue sweep highlight */}
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    background: `linear-gradient(110deg, transparent ${20 + 40 * lineupP}%, rgba(10,132,255,0.14) ${34 + 40 * lineupP}%, transparent ${48 + 40 * lineupP}%)`,
                    pointerEvents: "none",
                    zIndex: 3,
                  }}
                />
              </BrowserWindow>
            </div>
          )}

          {/* floating real agent cards at depth */}
          <div style={{ transform: "translateZ(180px)" }}>
            <GlassPanel
              style={{
                position: "absolute",
                left: 64,
                top: 806,
                padding: "14px 18px",
                display: "flex",
                alignItems: "center",
                gap: 14,
                opacity: spr(frame, fps, 88, theme.spring.snappy) * (toLineup ? 0 : 1),
              }}
            >
              <AgentGlyph agent={AGENT_BY_ID.boss} size={74} seed={4} />
              <div>
                <div
                  style={{
                    fontFamily: theme.fonts.display,
                    fontWeight: 700,
                    fontSize: 28,
                    letterSpacing: "-0.02em",
                    color: theme.colors.ink,
                  }}
                >
                  Boss
                </div>
                <div
                  style={{
                    fontFamily: theme.fonts.body,
                    fontWeight: 500,
                    fontSize: 20,
                    color: theme.colors.inkDim,
                  }}
                >
                  @me2
                </div>
              </div>
            </GlassPanel>
          </div>
        </div>
      </AbsoluteFill>
    </Stage>
  );
};
