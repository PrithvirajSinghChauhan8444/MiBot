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
import { GlassPanel, Kicker } from "../components/ui";
import { Icon, type IconName } from "../components/Icons";
import { theme } from "../theme";
import { clamp01, easeBetween, spr } from "../lib/motion";

type Flash = {
  label: string;
  sub: string;
  kind: "video" | "img";
  src: string;
  trimBefore?: number;
  rate?: number;
  zoom?: string;
};

const FLASHES: Flash[] = [
  { label: "Schedule", sub: "Week, tasks, classes", kind: "video", src: "clips/schedule-flow.mp4", trimBefore: 155, rate: 1.2 },
  { label: "Artifacts", sub: "Reports, diagrams, files", kind: "video", src: "clips/artifacts-flow.mp4", trimBefore: 116, rate: 1.2 },
  { label: "Gmail watcher", sub: "Triages while you're away", kind: "video", src: "clips/gmail-flow.mp4", trimBefore: 122, rate: 1.3 },
  { label: "Scheduler", sub: "46 runs and counting", kind: "video", src: "clips/scheduler-flow.mp4", trimBefore: 122, rate: 1.3 },
  { label: "Agent creator", sub: "Shape, color, eyes", kind: "video", src: "clips/mascot-flow.mp4", trimBefore: 204, rate: 1.6 },
  { label: "Voice", sub: "Audio-to-audio, local TTS", kind: "img", src: "captures/integrations.png", zoom: "scale(1.04) translateY(-36px)" },
];

const TASKS: { text: string; tag: string; tint: string; icon: IconName }[] = [
  { text: "Check my morning emails, list today's priorities, and block focus time", tag: "Gmail", tint: "#2EC4A6", icon: "mail" },
  { text: "Compare the best train or flight options for this weekend", tag: "Research", tint: "#6C8CFF", icon: "search" },
  { text: "Check the portal for reimbursement status and take a screenshot", tag: "Browser", tint: "#FF7E6B", icon: "browser" },
  { text: "Sort my Downloads folder by document type and show what can be archived", tag: "Files", tint: "#5BB8FF", icon: "folder" },
  { text: "Read the PDF invoice I just saved and extract the total and due date", tag: "Docs", tint: "#A58BFF", icon: "file" },
  { text: "Remember that I prefer morning meetings before 11:30 AM", tag: "Memory", tint: "#F48FB9", icon: "spark" },
  { text: "List open pull requests and summarize any failing checks", tag: "GitHub", tint: "#7F8A99", icon: "grid" },
  { text: "Look at my screen, open the app I need, and click the right button", tag: "Desktop", tint: "#5BB8FF", icon: "desktop" },
  { text: "Summarize my unread Telegram chats and draft replies for the important ones", tag: "Telegram", tint: "#2AABEE", icon: "chat" },
  { text: "Give me a 60-second evening wrap-up of everything handled today", tag: "Summary", tint: "#0E9F45", icon: "artifact" },
  { text: "Schedule a 30-minute dentist reminder for next Tuesday at 10 AM", tag: "Calendar", tint: "#0A84FF", icon: "calendar" },
  { text: "Compare the main points of this warranty PDF vs the online return policy", tag: "Research", tint: "#6C8CFF", icon: "search" },
];

const CLIP_FRAMES = 13;

export const FastMore: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const flashIdx = Math.min(FLASHES.length - 1, Math.floor(frame / CLIP_FRAMES));
  const inFlash = frame < FLASHES.length * CLIP_FRAMES;
  const local = frame - flashIdx * CLIP_FRAMES;
  const active = FLASHES[flashIdx];

  // task wall phase
  const wallStart = FLASHES.length * CLIP_FRAMES;
  const wallFrame = Math.max(0, frame - wallStart);
  const panelIn = spr(frame, fps, wallStart + 2, theme.spring.snappy);
  const swap = frame >= wallStart + 50;
  const titleIn = swap ? spr(frame, fps, wallStart + 50, theme.spring.bouncy) : spr(frame, fps, wallStart + 2, theme.spring.snappy);

  return (
    <Stage seed={4} cool={0.2}>
      {inFlash ? (
        <AbsoluteFill style={{ perspective: 2300, perspectiveOrigin: "49% 48%" }}>
          <div
            style={{
              position: "absolute",
              inset: 0,
              transformStyle: "preserve-3d",
              transformOrigin: "50% 50%",
              transform: `rotateY(${-4 + local * 0.18}deg) rotateX(${2.4 - local * 0.06}deg) scale(${1.015 - local * 0.002})`,
            }}
          >
            <div style={{ position: "absolute", left: 56, top: 60, transform: "translateZ(60px)" }}>
              <Kicker>AND MUCH MORE</Kicker>
            </div>

            {/* fast feature label */}
            <div
              style={{
                position: "absolute",
                left: 56,
                top: 178,
                width: 390,
                transform: "translateZ(90px)",
              }}
            >
              <div
                style={{
                  fontFamily: theme.fonts.display,
                  fontWeight: 800,
                  fontSize: active.label.length > 9 ? 68 : 82,
                  lineHeight: 0.96,
                  letterSpacing: "-0.05em",
                  color: theme.colors.ink,
                  opacity: spr(local, fps, 0, theme.spring.bouncy),
                  transform: `translateY(${20 * (1 - spr(local, fps, 0, theme.spring.bouncy))}px)`,
                }}
              >
                {active.label.split(" ").map((w, i) => (
                  <div key={i} style={{ color: i === 0 ? theme.colors.primary : theme.colors.ink }}>
                    {w}
                  </div>
                ))}
              </div>
              <div
                style={{
                  marginTop: 16,
                  fontFamily: theme.fonts.body,
                  fontWeight: 500,
                  fontSize: 30,
                  lineHeight: 1.3,
                  color: theme.colors.inkDim,
                }}
              >
                {active.sub}
              </div>
              {/* progress dots */}
              <div style={{ display: "flex", gap: 8, marginTop: 26 }}>
                {FLASHES.map((_, i) => (
                  <span
                    key={i}
                    style={{
                      width: i === flashIdx ? 30 : 10,
                      height: 10,
                      borderRadius: 5,
                      background: i === flashIdx ? theme.colors.primary : "rgba(15,23,42,0.16)",
                    }}
                  />
                ))}
              </div>
            </div>

            <BrowserWindow
              width={1360}
              height={817}
              url={`me2.workspace — ${active.label.toLowerCase()}`}
              style={{
                position: "absolute",
                left: 480,
                top: 155,
                transform: `translateY(${-18 * (1 - spr(local, fps, 0, theme.spring.snappy))}px) scale(${1.12 - 0.12 * spr(local, fps, 0, theme.spring.snappy)})`,
                transformOrigin: "50% 50%",
              }}
            >
              <div style={{ position: "absolute", left: 0, top: 0, width: 1360, height: 765, overflow: "hidden" }}>
                {active.kind === "video" ? (
                  <OffthreadVideo
                    key={active.src}
                    src={staticFile(active.src)}
                    trimBefore={active.trimBefore ?? 0}
                    playbackRate={active.rate ?? 1.3}
                    muted
                    style={{ width: 1360, height: 765, objectFit: "cover", display: "block" }}
                  />
                ) : (
                  <Img
                    src={staticFile(active.src)}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      transform: active.zoom,
                      transformOrigin: "50% 35%",
                    }}
                  />
                )}
                {/* tiny flash settle */}
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    background: "#FFFFFF",
                    opacity: 1 - clamp01(local / 4) * 1,
                    pointerEvents: "none",
                  }}
                />
              </div>
            </BrowserWindow>
          </div>
        </AbsoluteFill>
      ) : (
        <AbsoluteFill style={{ overflow: "hidden" }}>
          {/* moving task cards */}
          <div style={{ position: "absolute", inset: 0 }}>
            {TASKS.map((t, i) => {
              const lane = i % 3;
              const speed = lane === 1 ? 17 : lane === 0 ? 12 : 21;
              const dir = lane === 2 ? -1 : 1;
              const travel = 3200;
              const raw = (wallFrame * speed + i * 430) % travel;
              const x = dir > 0 ? 2200 - raw : raw - 880;
              const y = 96 + lane * 300 + (lane === 1 ? 26 : 0) + Math.sin((wallFrame + i * 20) / 18) * 10;
              const scale = lane === 2 ? 1.08 : lane === 1 ? 0.92 : 0.98;
              const rot = (i % 2 === 0 ? -1 : 1) * (lane === 1 ? 1.1 : 0.6);
              return (
                <div
                  key={t.text}
                  style={{
                    position: "absolute",
                    left: x,
                    top: y,
                    width: 560,
                    transform: `rotate(${rot}deg) scale(${scale})`,
                    opacity: lane === 2 ? 0.78 : 0.96,
                    filter: lane === 2 ? "blur(1.1px)" : undefined,
                  }}
                >
                  <GlassPanel
                    strong
                    radius={26}
                    style={{
                      padding: "16px 20px",
                      display: "flex",
                      alignItems: "center",
                      gap: 14,
                    }}
                  >
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 14,
                        background: `${t.tint}22`,
                        color: t.tint,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flex: "none",
                      }}
                    >
                      <Icon name={t.icon} size={25} color={t.tint} />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontFamily: theme.fonts.display,
                          fontWeight: 650,
                          fontSize: 22,
                          lineHeight: 1.25,
                          letterSpacing: "-0.015em",
                          color: theme.colors.ink,
                        }}
                      >
                        {t.text}
                      </div>
                    </div>
                    <span
                      style={{
                        flex: "none",
                        padding: "5px 11px",
                        borderRadius: 999,
                        background: `${t.tint}1c`,
                        color: t.tint,
                        fontFamily: theme.fonts.display,
                        fontWeight: 700,
                        fontSize: 16,
                      }}
                    >
                      {t.tag}
                    </span>
                  </GlassPanel>
                </div>
              );
            })}
          </div>

          {/* left copy panel */}
          <div
            style={{
              position: "absolute",
              left: 56,
              top: 234,
              width: 670,
              opacity: panelIn,
              transform: `translateY(${26 * (1 - panelIn)}px) scale(${0.94 + 0.06 * panelIn})`,
              filter: panelIn < 0.99 ? `blur(${9 * (1 - panelIn)}px)` : undefined,
            }}
          >
            <GlassPanel
              strong
              radius={38}
              style={{
                padding: "34px 38px 36px",
                border: "1px solid rgba(255,255,255,0.98)",
                boxShadow: `${theme.shadow.glass}, 0 40px 90px -30px rgba(20,40,90,0.3)`,
              }}
            >
              <Kicker>AND MUCH MORE</Kicker>
              <div key={swap ? "b" : "a"} style={{ marginTop: 18, fontFamily: theme.fonts.display, fontWeight: 800, fontSize: 98, lineHeight: 0.94, letterSpacing: "-0.055em", color: theme.colors.ink, opacity: titleIn, transform: `translateY(${26 * (1 - titleIn)}px)` }}>
                {swap ? (
                  <>
                    One assistant.
                    <br />
                    <span style={{ color: theme.colors.primary }}>Many jobs.</span>
                  </>
                ) : (
                  <>
                    Not just
                    <br />
                    <span style={{ color: theme.colors.primary }}>one trick.</span>
                  </>
                )}
              </div>
              <div
                style={{
                  marginTop: 22,
                  fontFamily: theme.fonts.body,
                  fontWeight: 500,
                  fontSize: 28,
                  lineHeight: 1.38,
                  color: theme.colors.inkDim,
                  opacity: spr(frame, fps, wallStart + 10, theme.spring.smooth),
                }}
              >
                Inbox, calendar, browser, files, desktop, phone, Telegram, voice, GitHub, research — one request is all it takes.
              </div>
            </GlassPanel>
          </div>

          {/* edge vignette to keep focus */}
          <AbsoluteFill style={{ pointerEvents: "none", background: "radial-gradient(ellipse at 50% 50%, transparent 62%, rgba(245,245,247,0.65) 100%)" }} />
        </AbsoluteFill>
      )}
    </Stage>
  );
};
