import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { Stage } from "../components/Backdrop";
import { AgentGlyph } from "../components/AgentGlyph";
import { GlassPanel, Kicker } from "../components/ui";
import { Icon } from "../components/Icons";
import { AGENTS, BOSS, type AgentInfo } from "../data/agents";
import { theme } from "../theme";
import { clamp01, easeBetween, spr } from "../lib/motion";

const COLS = [340, 960, 1580];
const ROWS = [270, 478, 686, 894];

const SLOTS: Record<string, [number, number]> = {
  sniff: [0, 0],
  tabby: [1, 0],
  clicky: [2, 0],
  tweak: [0, 1],
  boss: [1, 1],
  busy: [2, 1],
  nosy: [0, 2],
  brain: [1, 2],
  chatty: [2, 2],
  hubby: [0, 3],
  gremlin: [1, 3],
  shorty: [2, 3],
};

const PromptPill: React.FC<{ frame: number }> = ({ frame }) => {
  const words = "Triage my inbox, plan my week, and prep my project update.".split(" ");
  const enter = spr(frame, 30, 4, theme.spring.snappy);
  const suck = easeBetween(frame, [62, 84], [0, 1], theme.ease.in);
  const caretOn = Math.floor(frame / 12) % 2 === 0;
  return (
    <div
      style={{
        position: "absolute",
        left: 320,
        top: 790,
        width: 1280,
        opacity: enter * (1 - suck),
        transform: `translateY(${40 * (1 - enter) - 120 * suck}px) scale(${(0.94 + 0.06 * enter) * (1 - 0.25 * suck)})`,
        filter: `blur(${10 * (1 - enter) + 6 * suck}px)`,
      }}
    >
      <GlassPanel
        strong
        radius={40}
        style={{
          padding: "28px 36px",
          display: "flex",
          alignItems: "center",
          gap: 22,
        }}
      >
        <div
          style={{
            width: 58,
            height: 58,
            borderRadius: 18,
            background: theme.colors.primarySoft,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: theme.colors.primary,
            flex: "none",
          }}
        >
          <Icon name="spark" size={32} />
        </div>
        <div
          style={{
            fontFamily: theme.fonts.display,
            fontSize: 40,
            fontWeight: 600,
            letterSpacing: "-0.025em",
            color: theme.colors.ink,
            display: "flex",
            flexWrap: "wrap",
            columnGap: 13,
            rowGap: 2,
            alignItems: "center",
          }}
        >
          {words.map((w, i) => {
            const shown = frame > 12 + i * 2.2;
            return (
              <span
                key={i}
                style={{
                  opacity: shown ? 1 : 0,
                  transform: `translateY(${shown ? 0 : 8}px)`,
                  color: i === 0 || i === 1 || i === 2 ? theme.colors.ink : undefined,
                }}
              >
                {w}
              </span>
            );
          })}
          <span
            style={{
              width: 3,
              height: 44,
              borderRadius: 2,
              background: theme.colors.primary,
              opacity: caretOn && frame < 62 ? 1 : 0,
            }}
          />
        </div>
      </GlassPanel>
    </div>
  );
};

export const HookSplit: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const splitAt = 84;
  const shiver = easeBetween(frame, [56, 82], [0, 1], theme.ease.inOut);
  const settle = easeBetween(frame, [82, 96], [1, 0], theme.ease.out);
  const jitter = (Math.sin(frame * 1.9) * 4.2 + Math.sin(frame * 3.1) * 1.6) * (shiver * 0.7 + settle * 0.35);
  const squash = Math.sin(frame * 1.6) * 0.06 * (shiver * 0.9 + settle);
  const flash = easeBetween(frame, [84, 90], [0, 0.55], theme.ease.out) * (1 - easeBetween(frame, [90, 112], [0, 1], theme.ease.out));

  // Boss size: giant hero early, then settles to grid size
  const bossSize =
    frame < splitAt
      ? 500
      : easeBetween(frame, [splitAt, splitAt + 16], [500, 140], theme.ease.out);
  const bossScale =
    frame < splitAt
      ? 1 + Math.sin(frame / 22) * 0.012
      : 1;

  // Camera zoom toward Busy on exit
  const exitT = easeBetween(frame, [236, 270], [0, 1], theme.ease.in);
  const zoom = 1 + exitT * 1.75;
  const whiteOut = easeBetween(frame, [260, 270], [0, 1], theme.ease.in);
  // small camera shake around the split
  const shake = frame >= splitAt && frame < splitAt + 16 ? (1 - (frame - splitAt) / 16) * 5 : 0;
  const shakeX = Math.sin(frame * 2.4) * shake;
  const shakeY = Math.cos(frame * 2.1) * shake;

  const headline1Out = easeBetween(frame, [68, 82], [0, 1], theme.ease.in);
  const headline2In = frame >= splitAt;

  const titleWords = ["A", "whole", "team."];

  return (
    <Stage seed={1} cool={0.3}>
      <AbsoluteFill
        style={{
          transformOrigin: "82.3% 44.3%",
          transform: `translate(${shakeX}px, ${shakeY}px) scale(${zoom})`,
        }}
      >
        {/* Headline 1 */}
        {frame < 86 && (
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 56,
              display: "flex",
              justifyContent: "center",
              gap: 28,
              fontFamily: theme.fonts.display,
              fontWeight: 800,
              fontSize: 124,
              letterSpacing: "-0.05em",
              color: theme.colors.ink,
              opacity: 1 - headline1Out,
              transform: `translateY(${-24 * headline1Out}px) scale(${0.98 + 0.02 * (1 - headline1Out)})`,
              filter: headline1Out > 0 ? `blur(${10 * headline1Out}px)` : undefined,
            }}
          >
            {["One", "request."].map((word, i) => {
              const p = spr(frame, fps, 2 + i * 4, theme.spring.snappy);
              return (
                <span
                  key={word}
                  style={{
                    display: "inline-block",
                    opacity: p,
                    transform: `translateY(${42 * (1 - p)}px) scale(${0.92 + 0.08 * p})`,
                    filter: p < 0.99 ? `blur(${8 * (1 - p)}px)` : undefined,
                  }}
                >
                  {word}
                </span>
              );
            })}
          </div>
        )}

        {/* Headline 2 */}
        {headline2In && (
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 52,
              display: "flex",
              justifyContent: "center",
              alignItems: "baseline",
              gap: 28,
              fontFamily: theme.fonts.display,
              fontWeight: 800,
              fontSize: 116,
              letterSpacing: "-0.05em",
              color: theme.colors.ink,
            }}
          >
            {titleWords.map((word, i) => {
              const p = spr(frame, fps, splitAt + 2 + i * 4, theme.spring.bouncy);
              return (
                <span
                  key={word}
                  style={{
                    display: "inline-block",
                    opacity: p,
                    transform: `translateY(${46 * (1 - p)}px) scale(${0.9 + 0.1 * p})`,
                    filter: p < 0.99 ? `blur(${9 * (1 - p)}px)` : undefined,
                    color: word === "team." ? theme.colors.primary : theme.colors.ink,
                  }}
                >
                  {word}
                </span>
              );
            })}
          </div>
        )}

        {/* Prompt pill (before split) */}
        {frame < 90 && <PromptPill frame={frame} />}

        {/* Shockwave rings */}
        {[0, 1, 2, 3].map((k) => {
          const p = clamp01((frame - (splitAt + 2 + k * 4)) / 28);
          if (p <= 0 || p >= 1) return null;
          const size = 300 + p * 900;
          return (
            <div
              key={k}
              style={{
                position: "absolute",
                left: 960 - size / 2,
                top: 520 - size / 2,
                width: size,
                height: size,
                borderRadius: "50%",
                border: `4px solid ${theme.colors.primary}`,
                opacity: (1 - p) * 0.5,
                transform: `scale(${0.7 + p * 0.5})`,
              }}
            />
          );
        })}

        {/* Roster */}
        {AGENTS.map((agent, idx) => {
          const slot = SLOTS[agent.id];
          const tx = COLS[slot[0]];
          const ty = ROWS[slot[1]];
          const isBoss = agent.id === "boss";
          const delay = splitAt + (isBoss ? 0 : 2 + idx * 2.3);
          const p = frame < splitAt ? 0 : spr(frame, fps, delay, {
            damping: 14,
            stiffness: 125,
            mass: 0.85,
          });
          if (!isBoss && p <= 0.001) return null;

          const startX = 960;
          const startY = 480;
          let x: number;
          let y: number;
          let scale: number;
          let opacity: number;
          if (isBoss) {
            if (frame < splitAt) {
              x = 960;
              y = 480;
              scale = 1;
              opacity = 1;
            } else {
              x = startX + (tx - startX) * p;
              y = startY + (ty - startY) * p;
              scale = 1;
              opacity = 1;
            }
          } else {
            x = startX + (tx - startX) * p;
            y = startY + (ty - startY) * p;
            scale = 0.25 + 0.75 * p;
            opacity = clamp01(p * 2.4);
          }
          const rot = isBoss
            ? frame < splitAt
              ? jitter
              : (1 - Math.min(1, p)) * -14
            : (1 - Math.min(1.2, p)) * (idx % 2 === 0 ? 22 : -22);
          const blurPx = !isBoss ? Math.max(0, 1 - p) * 6 : frame < splitAt ? 0 : Math.max(0, 1 - p) * 5;
          const glyphSize = isBoss ? bossSize : 122;
          const targetLabelDelay = delay + 9;
          const labelP = spr(frame, fps, targetLabelDelay, theme.spring.snappy);
          const highlight = ["tabby", "clicky", "chatty", "busy"].indexOf(agent.id);
          const hlActive =
            highlight >= 0 &&
            frame >= 160 + highlight * 18 &&
            frame < 196 + highlight * 18;

          if (isBoss && frame < splitAt) {
            const sx = 1 + squash;
            const sy = 1 - squash;
            return (
              <div
                key={agent.id}
                style={{
                  position: "absolute",
                  left: x - glyphSize / 2,
                  top: y - glyphSize / 2,
                  width: glyphSize,
                  height: glyphSize,
                  transform: `rotate(${rot}deg) scale(${bossScale * sx}, ${bossScale * sy})`,
                  transformOrigin: "50% 60%",
                  zIndex: 5,
                }}
              >
                <AgentGlyph agent={agent} size={glyphSize} seed={1} />
              </div>
            );
          }

          return (
            <div
              key={agent.id}
              style={{
                position: "absolute",
                left: tx,
                top: ty,
                width: 0,
                height: 0,
                zIndex: isBoss ? 8 : 4,
              }}
            >
              <div
                style={{
                  position: "absolute",
                  left: x - tx - glyphSize / 2,
                  top: y - ty - glyphSize / 2,
                  width: glyphSize,
                  height: glyphSize,
                  opacity,
                  transform: `scale(${scale * (hlActive ? 1.07 : 1)}) rotate(${rot}deg)`,
                  transformOrigin: "50% 60%",
                  filter: blurPx > 0.2 ? `blur(${blurPx}px)` : undefined,
                }}
              >
                <AgentGlyph agent={agent} size={glyphSize} seed={idx + 1} />
              </div>

              {/* label below agent */}
              <div
                style={{
                  position: "absolute",
                  left: -260,
                  top: 86 * (isBoss ? 0.98 : 0.86),
                  width: 520,
                  textAlign: "center",
                  opacity: labelP,
                  transform: `translateY(${14 * (1 - labelP)}px)`,
                }}
              >
                <div
                  style={{
                    fontFamily: theme.fonts.display,
                    fontWeight: 700,
                    fontSize: isBoss ? 38 : 34,
                    letterSpacing: "-0.03em",
                    color: hlActive ? theme.colors.primary : theme.colors.ink,
                    lineHeight: 1.05,
                  }}
                >
                  {agent.name}
                </div>
                <div
                  style={{
                    marginTop: 4,
                    fontFamily: theme.fonts.body,
                    fontWeight: 500,
                    fontSize: 24,
                    letterSpacing: "-0.01em",
                    color: theme.colors.inkDim,
                  }}
                >
                  {agent.handle}
                </div>
              </div>
            </div>
          );
        })}

        {/* bottom kicker after roster settles */}
        {frame > 168 && (
          <div
            style={{
              position: "absolute",
              left: 56,
              top: 46,
              display: "flex",
              opacity: spr(frame, fps, 170, theme.spring.smooth),
            }}
          >
            <GlassPanel
              radius={999}
              strong
              style={{
                padding: "11px 22px",
                display: "flex",
                alignItems: "center",
                gap: 12,
              }}
            >
              <span
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: 6,
                  background: theme.colors.primary,
                  boxShadow: `0 0 0 6px ${theme.colors.primary}22`,
                }}
              />
              <span
                style={{
                  fontFamily: theme.fonts.display,
                  fontWeight: 650,
                  fontSize: 28,
                  letterSpacing: "-0.02em",
                  color: theme.colors.ink,
                }}
              >
                12 specialist agents. One Boss.
              </span>
            </GlassPanel>
          </div>
        )}
      </AbsoluteFill>

      {/* split flash */}
      <AbsoluteFill
        style={{
          background: "#FFFFFF",
          opacity: flash,
          pointerEvents: "none",
        }}
      />
      {/* exit whiteout */}
      <AbsoluteFill style={{ background: "#FFFFFF", opacity: whiteOut, pointerEvents: "none" }} />
    </Stage>
  );
};
