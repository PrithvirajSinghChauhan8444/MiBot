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
import { theme } from "../theme";
import { clamp01, easeBetween, easeKeys, spr } from "../lib/motion";

const CURSOR_KEYS: [number, number, number][] = [
  [0, 1200, 670],
  [26, 352, 190],
  [58, 190, 300],
  [82, 532, 300],
  [104, 62, 390],
  [113, 182, 486],
  [126, 739, 397],
  [148, 900, 560],
];

const cursorAt = (f: number) => {
  if (f <= CURSOR_KEYS[0][0]) return { x: CURSOR_KEYS[0][1], y: CURSOR_KEYS[0][2] };
  for (let i = 0; i < CURSOR_KEYS.length - 1; i++) {
    const a = CURSOR_KEYS[i];
    const b = CURSOR_KEYS[i + 1];
    if (f >= a[0] && f <= b[0]) {
      const t = theme.ease.inOut((f - a[0]) / (b[0] - a[0]));
      return { x: a[1] + (b[1] - a[1]) * t, y: a[2] + (b[2] - a[2]) * t };
    }
  }
  const l = CURSOR_KEYS[CURSOR_KEYS.length - 1];
  return { x: l[1], y: l[2] };
};

const clickPulse = (frame: number, at: number) => {
  if (frame < at || frame > at + 12) return 0;
  return (frame - at) / 12;
};

const Field: React.FC<{
  x: number;
  y: number;
  w: number;
  label: string;
  value: string;
  focused: boolean;
  caret?: boolean;
}> = ({ x, y, w, label, value, focused, caret }) => (
  <div style={{ position: "absolute", left: x, top: y, width: w }}>
    <div
      style={{
        fontFamily: theme.fonts.body,
        fontWeight: 600,
        fontSize: 22,
        color: theme.colors.inkDim,
        marginBottom: 8,
      }}
    >
      {label}
    </div>
    <div
      style={{
        height: 72,
        borderRadius: 18,
        background: focused ? "#FFFFFF" : "#F5F8FC",
        border: `1.5px solid ${focused ? theme.colors.primary : "rgba(15,23,42,0.10)"}`,
        boxShadow: focused ? `0 0 0 5px rgba(10,132,255,0.12)` : "inset 0 1px 2px rgba(15,23,42,0.04)",
        display: "flex",
        alignItems: "center",
        padding: "0 20px",
        fontFamily: theme.fonts.display,
        fontWeight: 600,
        fontSize: 29,
        letterSpacing: "-0.02em",
        color: theme.colors.ink,
        gap: 3,
      }}
    >
      {value}
      {caret && (
        <span
          style={{
            display: "inline-block",
            width: 2.5,
            height: 34,
            background: theme.colors.primary,
            opacity: caret ? 1 : 0,
          }}
        />
      )}
    </div>
  </div>
);

export const BrowserControl: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const whiteIn = 1 - easeBetween(frame, [0, 12], [0, 1], theme.ease.out);
  const whiteOut = easeBetween(frame, [166, 174], [0, 1], theme.ease.in);

  const scale = easeKeys(frame, [0, 48, 110, 174], [1.03, 0.982, 0.978, 0.99], theme.ease.inOut);
  const ry = easeKeys(frame, [0, 60, 174], [-6, -3, -1.2], theme.ease.inOut);
  const rx = easeKeys(frame, [0, 60, 174], [4, 2, 0.8], theme.ease.inOut);

  const headIn = spr(frame, fps, 0, theme.spring.snappy);

  // type progress
  const nameTyped = "Alex Rivera".slice(0, Math.max(0, Math.min(11, Math.floor((frame - 31) * 1.1))));
  const refTyped = "TR-2048".slice(0, Math.max(0, Math.min(7, frame - 60)));
  const amountTyped = "$64.20".slice(0, Math.max(0, Math.min(6, frame - 83)));
  const checkboxOn = frame >= 104;
  const popupIn = frame >= 118;
  const popupP = spr(frame, fps, 118, theme.spring.bouncy);
  const approved = frame >= 138;
  const flash = frame >= 142 && frame < 152 ? 1 - (frame - 142) / 10 : 0;

  const cur = cursorAt(frame);
  const click = Math.max(
    clickPulse(frame, 26),
    clickPulse(frame, 58),
    clickPulse(frame, 82),
    clickPulse(frame, 104),
    clickPulse(frame, 113),
    clickPulse(frame, 138)
  );
  const cursorPress = [26, 58, 82, 104, 113, 138].some((t) => frame >= t && frame < t + 5) ? 0.88 : 1;

  return (
    <Stage seed={8} cool={0.3}>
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
          <div style={{ position: "absolute", left: 64, top: 60, transform: "translateZ(60px)" }}>
            <Kicker>06 — Browser control</Kicker>
          </div>

          <div
            style={{
              position: "absolute",
              left: 64,
              top: 165,
              width: 470,
              fontFamily: theme.fonts.display,
              fontWeight: 800,
              fontSize: 74,
              lineHeight: 0.98,
              letterSpacing: "-0.05em",
              color: theme.colors.ink,
              opacity: headIn,
              transform: `translateY(${34 * (1 - headIn)}px) translateZ(80px)`,
              filter: headIn < 0.99 ? `blur(${8 * (1 - headIn)}px)` : undefined,
              whiteSpace: "nowrap",
            }}
          >
            It drives
            <br />
            the <span style={{ color: theme.colors.primary }}>browser.</span>
          </div>

          <div
            style={{
              position: "absolute",
              left: 64,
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
            Opens portals, fills forms, captures snapshots — and asks before submitting.
          </div>

          <div
            style={{
              position: "absolute",
              left: 64,
              top: 506,
              display: "flex",
              flexWrap: "wrap",
              gap: 12,
              width: 470,
              transform: "translateZ(110px)",
            }}
          >
            {[
              { icon: "browser" as const, label: "Playwright" },
              { icon: "shield" as const, label: "Submits wait for you" },
            ].map((c, i) => {
              const p = spr(frame, fps, 20 + i * 5, theme.spring.snappy);
              return (
                <div
                  key={c.label}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "13px 20px",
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
                      fontSize: 27,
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

          {/* real Tabby card */}
          <div
            style={{
              position: "absolute",
              left: 64,
              top: 690,
              width: 420,
              opacity: spr(frame, fps, 46, theme.spring.snappy),
              transform: `translateY(${24 * (1 - spr(frame, fps, 46, theme.spring.snappy))}px) translateZ(140px)`,
            }}
          >
            <GlassPanel strong radius={26} style={{ padding: "8px 10px" }}>
              <Img
                src={staticFile("captures/agent-tabby.png")}
                style={{ width: "100%", display: "block", borderRadius: 18 }}
              />
            </GlassPanel>
          </div>

          {/* browser window */}
          <BrowserWindow
            width={1240}
            height={760}
            url="portal.example — reimbursement"
            style={{
              position: "absolute",
              left: 590,
              top: 150,
              width: 1240,
              height: 760,
              filter: frame >= 142 && frame < 152 ? `brightness(${1 + flash * 0.25})` : undefined,
            }}
          >
            <div style={{ position: "absolute", left: 0, top: 0, width: 1240, height: 708, background: "#FFFFFF" }}>
              {/* Page header */}
              <div style={{ position: "absolute", left: 42, top: 34 }}>
                <div
                  style={{
                    fontFamily: theme.fonts.display,
                    fontWeight: 800,
                    fontSize: 40,
                    letterSpacing: "-0.04em",
                    color: theme.colors.ink,
                  }}
                >
                  Travel reimbursement
                </div>
                <div
                  style={{
                    marginTop: 6,
                    fontFamily: theme.fonts.body,
                    fontWeight: 500,
                    fontSize: 24,
                    color: theme.colors.inkDim,
                  }}
                >
                  Submit receipts before Friday
                </div>
              </div>

              <Field
                x={42}
                y={140}
                w={640}
                label="Full name"
                value={nameTyped}
                focused={frame >= 24 && frame < 54}
                caret={frame >= 28 && frame < 52 && Math.floor(frame / 7) % 2 === 0}
              />
              <Field
                x={42}
                y={252}
                w={300}
                label="Reference"
                value={refTyped}
                focused={frame >= 56 && frame < 78}
                caret={frame >= 59 && frame < 76 && Math.floor(frame / 7) % 2 === 0}
              />
              <Field
                x={382}
                y={252}
                w={300}
                label="Amount"
                value={amountTyped}
                focused={frame >= 80 && frame < 100}
                caret={frame >= 82 && frame < 98 && Math.floor(frame / 7) % 2 === 0}
              />

              {/* checkbox */}
              <div
                style={{
                  position: "absolute",
                  left: 42,
                  top: 374,
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  fontFamily: theme.fonts.body,
                  fontWeight: 600,
                  fontSize: 26,
                  color: theme.colors.ink,
                }}
              >
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    border: `2px solid ${checkboxOn ? theme.colors.primary : "rgba(15,23,42,0.25)"}`,
                    background: checkboxOn ? theme.colors.primary : "#FFFFFF",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    transform: `scale(${checkboxOn ? 1 : 0.96})`,
                  }}
                >
                  {checkboxOn && <Icon name="check" size={22} color="#FFFFFF" strokeWidth={3} />}
                </div>
                I confirm these details
              </div>

              {/* submit */}
              <div
                style={{
                  position: "absolute",
                  left: 42,
                  top: 448,
                  width: 280,
                  height: 72,
                  borderRadius: 20,
                  background: frame >= 113 && frame < 122 ? theme.colors.primaryDeep : theme.colors.primary,
                  color: "#FFFFFF",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontFamily: theme.fonts.display,
                  fontWeight: 700,
                  fontSize: 28,
                  letterSpacing: "-0.02em",
                  boxShadow: `0 20px 40px -16px ${theme.colors.primary}aa, inset 0 1px 0 rgba(255,255,255,0.35)`,
                  transform: `scale(${frame >= 113 && frame < 121 ? 0.955 : 1})`,
                }}
              >
                Submit claim
              </div>

              {/* status panel */}
              <div
                style={{
                  position: "absolute",
                  left: 760,
                  top: 128,
                  width: 438,
                  borderRadius: 28,
                  background: "#F7F9FD",
                  border: "1px solid rgba(15,23,42,0.07)",
                  padding: "26px 26px 22px",
                }}
              >
                <div
                  style={{
                    fontFamily: theme.fonts.display,
                    fontWeight: 750,
                    fontSize: 30,
                    letterSpacing: "-0.03em",
                    color: theme.colors.ink,
                    marginBottom: 18,
                  }}
                >
                  Claim status
                </div>
                {[
                  { label: "Details filled", state: frame >= 104 ? "done" : "active" },
                  { label: "Approval", state: frame >= 138 ? "done" : frame >= 118 ? "active" : "idle" },
                  { label: "Submitted", state: frame >= 138 ? "done" : "idle" },
                ].map((s, i) => (
                  <div
                    key={s.label}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 14,
                      padding: "10px 0",
                    }}
                  >
                    <div
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 19,
                        background:
                          s.state === "done"
                            ? s.label === "Approval" || s.label === "Submitted"
                              ? theme.colors.green
                              : theme.colors.primary
                            : s.state === "active"
                            ? theme.colors.primarySoft
                            : "rgba(15,23,42,0.06)",
                        border:
                          s.state === "active"
                            ? `2px solid ${theme.colors.primary}`
                            : "none",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color:
                          s.state === "done"
                            ? "#FFFFFF"
                            : s.state === "active"
                            ? theme.colors.primary
                            : theme.colors.inkFaint,
                      }}
                    >
                      <Icon
                        name={s.state === "done" ? "check" : i === 0 ? "file" : i === 1 ? "shield" : "mail"}
                        size={21}
                        strokeWidth={2.4}
                      />
                    </div>
                    <span
                      style={{
                        fontFamily: theme.fonts.display,
                        fontWeight: 600,
                        fontSize: 26,
                        letterSpacing: "-0.02em",
                        color: s.state === "idle" ? theme.colors.inkFaint : theme.colors.ink,
                      }}
                    >
                      {s.label}
                    </span>
                  </div>
                ))}
              </div>

              {/* snapshot saved chip */}
              {frame >= 144 && (
                <div
                  style={{
                    position: "absolute",
                    left: 760,
                    top: 500,
                    opacity: spr(frame, fps, 144, theme.spring.snappy),
                    transform: `translateY(${18 * (1 - spr(frame, fps, 144, theme.spring.snappy))}px)`,
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    padding: "14px 20px",
                    borderRadius: 20,
                    background: "rgba(48,209,88,0.12)",
                    border: "1px solid rgba(48,209,88,0.3)",
                    fontFamily: theme.fonts.display,
                    fontWeight: 650,
                    fontSize: 25,
                    color: theme.colors.greenDeep,
                  }}
                >
                  <Icon name="check" size={24} color={theme.colors.greenDeep} strokeWidth={2.6} />
                  Snapshot saved
                </div>
              )}

              {/* approval modal */}
              {popupIn && (
                <div
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    width: 1240,
                    height: 708,
                    background: "rgba(15,23,42,0.18)",
                    opacity: popupP * (frame >= 142 ? 1 - easeBetween(frame, [142, 152], [0, 1], theme.ease.out) : 1),
                    backdropFilter: "blur(3px)",
                  }}
                >
                  <div
                    style={{
                      position: "absolute",
                      left: 330,
                      top: 184,
                      width: 580,
                      borderRadius: 30,
                      background: "rgba(255,255,255,0.96)",
                      border: "1px solid rgba(255,255,255,0.95)",
                      boxShadow: "0 40px 90px -30px rgba(20,40,90,0.45)",
                      padding: "28px 30px",
                      opacity: popupP,
                      transform: `translateY(${26 * (1 - popupP)}px) scale(${0.88 + 0.12 * popupP})`,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                      <div
                        style={{
                          width: 48,
                          height: 48,
                          borderRadius: 16,
                          background: theme.colors.primarySoft,
                          color: theme.colors.primary,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Icon name="shield" size={27} color={theme.colors.primary} />
                      </div>
                      <div
                        style={{
                          fontFamily: theme.fonts.display,
                          fontWeight: 750,
                          fontSize: 32,
                          letterSpacing: "-0.03em",
                          color: theme.colors.ink,
                        }}
                      >
                        {approved ? "Submitted" : "Approval required"}
                      </div>
                    </div>
                    <div
                      style={{
                        marginTop: 14,
                        fontFamily: theme.fonts.body,
                        fontWeight: 500,
                        fontSize: 25,
                        lineHeight: 1.35,
                        color: theme.colors.inkDim,
                      }}
                    >
                      {approved
                        ? "The form was submitted after your OK."
                        : "Submit this form as Alex Rivera? Nothing is sent until you approve."}
                    </div>
                    {!approved ? (
                      <div style={{ display: "flex", gap: 12, marginTop: 24 }}>
                        <div
                          style={{
                            flex: 1,
                            height: 62,
                            borderRadius: 18,
                            background: "#F2F5FA",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontFamily: theme.fonts.display,
                            fontWeight: 650,
                            fontSize: 25,
                            color: theme.colors.inkDim,
                          }}
                        >
                          Cancel
                        </div>
                        <div
                          style={{
                            flex: 1.2,
                            height: 62,
                            borderRadius: 18,
                            background: theme.colors.primary,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontFamily: theme.fonts.display,
                            fontWeight: 700,
                            fontSize: 25,
                            color: "#FFFFFF",
                            boxShadow: `0 16px 34px -14px ${theme.colors.primary}aa`,
                          }}
                        >
                          Approve &amp; Run
                        </div>
                      </div>
                    ) : (
                      <div
                        style={{
                          marginTop: 22,
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                          fontFamily: theme.fonts.display,
                          fontWeight: 650,
                          fontSize: 26,
                          color: theme.colors.greenDeep,
                        }}
                      >
                        <Icon name="check" size={28} color={theme.colors.greenDeep} strokeWidth={2.6} />
                        Approved by you
                      </div>
                    )}
                  </div>
                </div>
              )}

              <CursorArrow x={cur.x} y={cur.y} size={50} click={click} scale={cursorPress} />
            </div>
            {/* screenshot flash */}
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: "#FFFFFF",
                opacity: flash * 0.7,
                pointerEvents: "none",
                zIndex: 5,
              }}
            />
          </BrowserWindow>
        </div>
      </AbsoluteFill>
    </Stage>
  );
};
