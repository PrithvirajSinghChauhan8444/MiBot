import React from "react";
import {
  AbsoluteFill,
  Img,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Stage } from "../components/Backdrop";
import { ChromeFrame } from "../components/ChromeFrame";
import { GlassPanel, Kicker, CursorArrow } from "../components/ui";
import { Icon, type IconName } from "../components/Icons";
import { theme } from "../theme";
import { easeBetween, easeKeys, spr } from "../lib/motion";

const FIELD_CURSOR: [number, number, number][] = [
  [0, 1240, 600],
  [24, 276, 212],
  [50, 740, 212],
  [80, 162, 296],
  [100, 560, 292],
  [110, 854, 572],
  [132, 790, 380],
  [152, 1120, 540],
];

const cursorAt = (f: number) => {
  if (f <= FIELD_CURSOR[0][0]) return { x: FIELD_CURSOR[0][1], y: FIELD_CURSOR[0][2] };
  for (let i = 0; i < FIELD_CURSOR.length - 1; i++) {
    const a = FIELD_CURSOR[i];
    const b = FIELD_CURSOR[i + 1];
    if (f >= a[0] && f <= b[0]) {
      const t = theme.ease.inOut((f - a[0]) / (b[0] - a[0]));
      return { x: a[1] + (b[1] - a[1]) * t, y: a[2] + (b[2] - a[2]) * t };
    }
  }
  const l = FIELD_CURSOR[FIELD_CURSOR.length - 1];
  return { x: l[1], y: l[2] };
};

const CLICKS = [26, 54, 84, 104, 114, 136];
const clickPulse = (f: number) => {
  for (const c of CLICKS) if (f >= c && f < c + 10) return (f - c) / 10;
  return 0;
};

const typed = (frame: number, start: number, perFrame: number, text: string) => {
  const n = Math.max(0, Math.min(text.length, Math.floor((frame - start) * perFrame)));
  return text.slice(0, n);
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
  <>
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: w,
        fontFamily: theme.fonts.body,
        fontWeight: 600,
        fontSize: 13,
        color: "#5E6B7D",
        letterSpacing: "0.01em",
      }}
    >
      {label}
    </div>
    <div
      style={{
        position: "absolute",
        left: x,
        top: y + 20,
        width: w,
        height: 44,
        borderRadius: 10,
        background: focused ? "#FFFFFF" : "#F8FAFD",
        border: `1.5px solid ${focused ? theme.colors.primary : "#DCE3EC"}`,
        boxShadow: focused ? "0 0 0 4px rgba(10,132,255,0.12)" : "inset 0 1px 2px rgba(15,23,42,0.03)",
        display: "flex",
        alignItems: "center",
        padding: "0 14px",
        gap: 2,
        fontFamily: theme.fonts.display,
        fontWeight: 600,
        fontSize: 17,
        letterSpacing: "-0.015em",
        color: theme.colors.ink,
      }}
    >
      {value}
      {caret && <span style={{ width: 2, height: 22, background: theme.colors.primary, display: "inline-block" }} />}
    </div>
  </>
);

const CategoryChip: React.FC<{ x: number; label: string; active: boolean }> = ({ x, label, active }) => (
  <div
    style={{
      position: "absolute",
      left: x,
      top: 124,
      height: 36,
      padding: "0 14px",
      borderRadius: 10,
      background: active ? theme.colors.primary : "#F8FAFD",
      border: `1.5px solid ${active ? theme.colors.primary : "#DCE3EC"}`,
      color: active ? "#FFFFFF" : "#5E6B7D",
      display: "flex",
      alignItems: "center",
      fontFamily: theme.fonts.display,
      fontWeight: 650,
      fontSize: 14,
      letterSpacing: "-0.01em",
    }}
  >
    {label}
  </div>
);

const SummaryRow: React.FC<{ label: string; value: string; top: number; strong?: boolean }> = ({
  label,
  value,
  top,
  strong,
}) => (
  <>
    <div style={{ position: "absolute", left: 20, top, fontFamily: theme.fonts.body, fontWeight: 500, fontSize: 13.5, color: "#6B7788" }}>
      {label}
    </div>
    <div
      style={{
        position: "absolute",
        right: 20,
        top,
        fontFamily: theme.fonts.display,
        fontWeight: strong ? 750 : 600,
        fontSize: strong ? 18 : 13.5,
        color: strong ? theme.colors.primary : theme.colors.ink,
        letterSpacing: "-0.01em",
      }}
    >
      {value}
    </div>
  </>
);

export const FastBrowser: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const scale = easeKeys(frame, [0, 46, 150, 216], [1.025, 0.982, 0.976, 0.988], theme.ease.inOut);
  const rx = easeKeys(frame, [0, 60, 216], [3.6, 1.8, 0.8], theme.ease.inOut);
  const ry = easeKeys(frame, [0, 60, 216], [-5.4, -2.6, -1], theme.ease.inOut);

  const headIn = spr(frame, fps, 0, theme.spring.snappy);
  const subIn = spr(frame, fps, 4, theme.spring.smooth);

  const name = typed(frame, 27, 0.72, "Alex Rivera");
  const merchant = typed(frame, 55, 0.86, "Union Station Cafe");
  const amount = typed(frame, 85, 0.52, "$42.80");
  const mealsSelected = frame >= 104;
  const popupIn = frame >= 114;
  const approved = frame >= 136;
  const submitted = frame >= 138;
  const popupP = spr(frame, fps, 114, theme.spring.bouncy);
  const cur = cursorAt(frame);
  const press = CLICKS.some((c) => frame >= c && frame < c + 4) ? 0.88 : 1;
  const successP = spr(frame, fps, 140, theme.spring.bouncy);

  const focusName = frame >= 24 && frame < 48;
  const focusMerchant = frame >= 50 && frame < 78;
  const focusAmount = frame >= 80 && frame < 99;

  return (
    <Stage seed={5} cool={0.3}>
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
            <Kicker>03 — Browser control</Kicker>
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 150,
              width: 390,
              fontFamily: theme.fonts.display,
              fontWeight: 800,
              fontSize: 74,
              lineHeight: 0.97,
              letterSpacing: "-0.05em",
              color: theme.colors.ink,
              opacity: headIn,
              transform: `translateY(${30 * (1 - headIn)}px) translateZ(80px)`,
              filter: headIn < 0.99 ? `blur(${8 * (1 - headIn)}px)` : undefined,
            }}
          >
            Fills forms.
            <br />
            <span style={{ color: theme.colors.primary }}>Asks first.</span>
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 330,
              width: 380,
              fontFamily: theme.fonts.body,
              fontWeight: 500,
              fontSize: 28,
              lineHeight: 1.34,
              color: theme.colors.inkDim,
              opacity: subIn,
              transform: `translateY(${16 * (1 - subIn)}px) translateZ(80px)`,
            }}
          >
            Opens real sites, fills fields, takes snapshots — and waits for your OK before submitting.
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 520,
              display: "flex",
              flexDirection: "column",
              gap: 10,
              transform: "translateZ(120px)",
            }}
          >
            {[
              { icon: "browser" as const, label: "Playwright browser" },
              { icon: "file" as const, label: "Snapshots on demand" },
              { icon: "shield" as const, label: "Submits need your OK" },
            ].map((c, i) => {
              const p = spr(frame, fps, 10 + i * 4, theme.spring.snappy);
              return (
                <GlassPanel
                  key={c.label}
                  strong
                  radius={20}
                  style={{
                    padding: "11px 18px",
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    width: "fit-content",
                    opacity: p,
                    transform: `translateX(${-20 * (1 - p)}px)`,
                  }}
                >
                  <Icon name={c.icon} size={23} color={theme.colors.primary} />
                  <span style={{ fontFamily: theme.fonts.display, fontWeight: 650, fontSize: 25, letterSpacing: "-0.02em", color: theme.colors.ink }}>
                    {c.label}
                  </span>
                </GlassPanel>
              );
            })}
          </div>

          <div
            style={{
              position: "absolute",
              left: 56,
              top: 730,
              width: 390,
              opacity: spr(frame, fps, 26, theme.spring.snappy),
              transform: `translateY(${18 * (1 - spr(frame, fps, 26, theme.spring.snappy))}px) translateZ(140px)`,
            }}
          >
            <GlassPanel strong radius={24} style={{ padding: "8px 10px" }}>
              <Img src={staticFile("captures/agent-tabby.png")} style={{ width: "100%", display: "block", borderRadius: 16 }} />
            </GlassPanel>
          </div>

          {/* Chrome window */}
          <ChromeFrame
            width={1380}
            height={760}
            title="Northwind — New expense claim"
            secondTab="Inbox (3) — Mail"
            url="https://northwind-expenses.com/claims/new"
            style={{ position: "absolute", left: 460, top: 156, transform: "translateZ(40px)" }}
          >
            <div style={{ position: "absolute", left: 0, top: 0, width: 1380, height: 660, background: "#F6F8FB", overflow: "hidden", fontFamily: theme.fonts.display }}>
              {/* page nav */}
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  right: 0,
                  height: 56,
                  background: "#FFFFFF",
                  borderBottom: "1px solid #E7ECF2",
                  display: "flex",
                  alignItems: "center",
                  padding: "0 26px",
                  gap: 28,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ width: 30, height: 30, borderRadius: 9, background: theme.colors.primary, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 17 }}>
                    N
                  </div>
                  <span style={{ fontWeight: 750, fontSize: 20, letterSpacing: "-0.03em", color: theme.colors.ink }}>Northwind</span>
                </div>
                <div style={{ display: "flex", gap: 22, fontSize: 15, fontWeight: 500, color: "#687485" }}>
                  <span>Overview</span>
                  <span>Trips</span>
                  <span style={{ color: theme.colors.primary, fontWeight: 700, position: "relative" }}>
                    Expenses
                    <span style={{ position: "absolute", left: 0, right: 0, bottom: -19, height: 2.5, background: theme.colors.primary, borderRadius: 2 }} />
                  </span>
                  <span>Reports</span>
                </div>
                <div style={{ flex: 1 }} />
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                  <path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0" stroke="#687485" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <div style={{ width: 30, height: 30, borderRadius: "50%", background: "#DCE9FF", color: theme.colors.primaryDeep, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 12 }}>
                  AR
                </div>
              </div>

              {/* title */}
              <div style={{ position: "absolute", left: 32, top: 78, fontFamily: theme.fonts.display, fontWeight: 750, fontSize: 28, letterSpacing: "-0.035em", color: theme.colors.ink }}>
                New expense claim
              </div>
              <div style={{ position: "absolute", left: 32, top: 116, fontFamily: theme.fonts.body, fontWeight: 500, fontSize: 14, color: "#6B7788" }}>
                Trip to Chicago · Dec 28 – Jan 2 · Draft
              </div>

              {/* form card */}
              <div style={{ position: "absolute", left: 32, top: 148, width: 952, height: 382, background: "#FFFFFF", borderRadius: 16, border: "1px solid #E5EAF1", boxShadow: "0 12px 28px -22px rgba(20,40,90,0.22)" }}>
                <Field x={22} y={20} w={444} label="Cardholder" value={name} focused={focusName} caret={focusName && Math.floor(frame / 6) % 2 === 0} />
                <Field x={486} y={20} w={444} label="Merchant" value={merchant} focused={focusMerchant} caret={focusMerchant && Math.floor(frame / 6) % 2 === 0} />
                <Field x={22} y={104} w={215} label="Amount" value={amount} focused={focusAmount} caret={focusAmount && Math.floor(frame / 6) % 2 === 0} />
                <Field x={253} y={104} w={215} label="Date" value="Jan 1, 2027" focused={false} />
                <div style={{ position: "absolute", left: 486, top: 104, fontFamily: theme.fonts.body, fontWeight: 600, fontSize: 13, color: "#5E6B7D" }}>
                  Category
                </div>
                <CategoryChip x={486} label="Meals" active={mealsSelected} />
                <CategoryChip x={566} label="Transport" active={false} />
                <CategoryChip x={668} label="Lodging" active={false} />
                <CategoryChip x={758} label="Other" active={false} />

                <div style={{ position: "absolute", left: 22, top: 186, fontFamily: theme.fonts.body, fontWeight: 600, fontSize: 13, color: "#5E6B7D" }}>
                  Receipt
                </div>
                <div style={{ position: "absolute", left: 22, top: 208, width: 336, height: 46, borderRadius: 11, background: "#F8FAFD", border: "1px solid #DCE3EC", display: "flex", alignItems: "center", gap: 10, padding: "0 12px" }}>
                  <div style={{ width: 28, height: 28, borderRadius: 8, background: "rgba(255,126,107,0.16)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <Icon name="file" size={17} color={theme.colors.tabby} />
                  </div>
                  <span style={{ fontFamily: theme.fonts.display, fontWeight: 600, fontSize: 14.5, color: theme.colors.ink }}>receipt-0142.pdf</span>
                  <span style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 5, fontFamily: theme.fonts.body, fontWeight: 650, fontSize: 12.5, color: theme.colors.greenDeep }}>
                    <Icon name="check" size={14} color={theme.colors.greenDeep} strokeWidth={2.6} />
                    Parsed
                  </span>
                </div>
                <div style={{ position: "absolute", left: 372, top: 208, width: 132, height: 46, borderRadius: 11, border: "1.5px dashed #CBD5E2", display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontFamily: theme.fonts.display, fontWeight: 600, fontSize: 13.5, color: "#78879A" }}>
                  + Add receipt
                </div>
              </div>

              {/* action buttons */}
              <div style={{ position: "absolute", left: 32, top: 546, height: 46, padding: "0 20px", borderRadius: 11, background: "#FFFFFF", border: "1px solid #DCE3EC", display: "flex", alignItems: "center", fontFamily: theme.fonts.display, fontWeight: 650, fontSize: 15, color: "#4E5A6B" }}>
                Save draft
              </div>
              <div
                style={{
                  position: "absolute",
                  left: 724,
                  top: 546,
                  width: 260,
                  height: 46,
                  borderRadius: 11,
                  background: submitted ? theme.colors.green : frame >= 110 && frame < 116 ? theme.colors.primaryDeep : theme.colors.primary,
                  color: "#FFFFFF",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  fontFamily: theme.fonts.display,
                  fontWeight: 700,
                  fontSize: 15.5,
                  boxShadow: `0 14px 28px -14px ${submitted ? theme.colors.green : theme.colors.primary}bb`,
                  transform: `scale(${frame >= 110 && frame < 116 ? 0.965 : 1})`,
                }}
              >
                {submitted && <Icon name="check" size={18} color="#fff" strokeWidth={2.6} />}
                {submitted ? "Claim submitted" : "Submit claim"}
              </div>

              {/* summary column */}
              <div style={{ position: "absolute", left: 1006, top: 148, width: 342, height: 300, background: "#FFFFFF", borderRadius: 16, border: "1px solid #E5EAF1", boxShadow: "0 12px 28px -22px rgba(20,40,90,0.22)" }}>
                <div style={{ position: "absolute", left: 20, top: 18, fontFamily: theme.fonts.display, fontWeight: 700, fontSize: 17, letterSpacing: "-0.02em", color: theme.colors.ink }}>
                  Claim summary
                </div>
                <SummaryRow label="Merchant" value={merchant || "—"} top={56} />
                <SummaryRow label="Amount" value={amount || "—"} top={82} />
                <SummaryRow label="Category" value={mealsSelected ? "Meals" : "Select…"} top={108} />
                <SummaryRow label="Receipt" value="receipt-0142.pdf" top={134} />
                <div style={{ position: "absolute", left: 20, right: 20, top: 166, height: 1, background: "#E9EEF5" }} />
                <SummaryRow label="Total" value="$42.80" top={180} strong />
                <div style={{ position: "absolute", left: 20, right: 20, top: 224, height: 44, borderRadius: 11, background: "rgba(48,209,88,0.10)", border: "1px solid rgba(48,209,88,0.28)", display: "flex", alignItems: "center", gap: 8, padding: "0 12px", fontFamily: theme.fonts.body, fontWeight: 650, fontSize: 13, color: theme.colors.greenDeep }}>
                  <Icon name="shield" size={17} color={theme.colors.greenDeep} />
                  Policy check · within per-diem
                </div>
              </div>

              <div style={{ position: "absolute", left: 1006, top: 468, width: 342, height: 142, background: "#FFFFFF", borderRadius: 16, border: "1px solid #E5EAF1" }}>
                <div style={{ position: "absolute", left: 20, top: 16, fontFamily: theme.fonts.display, fontWeight: 700, fontSize: 15, color: theme.colors.ink }}>
                  Recent claims
                </div>
                <div style={{ position: "absolute", left: 20, right: 20, top: 48, display: "flex", justifyContent: "space-between", fontFamily: theme.fonts.body, fontSize: 13, color: "#5E6B7D" }}>
                  <span>Taxi · Dec 18</span>
                  <span style={{ color: theme.colors.greenDeep, fontWeight: 650 }}>Reimbursed</span>
                </div>
                <div style={{ position: "absolute", left: 20, right: 20, top: 78, display: "flex", justifyContent: "space-between", fontFamily: theme.fonts.body, fontSize: 13, color: "#5E6B7D" }}>
                  <span>Hotel · Dec 28</span>
                  <span style={{ color: theme.colors.primary, fontWeight: 650 }}>In review</span>
                </div>
                <div style={{ position: "absolute", left: 20, right: 20, top: 108, display: "flex", justifyContent: "space-between", fontFamily: theme.fonts.body, fontSize: 13, color: "#5E6B7D" }}>
                  <span>Meals · Dec 29</span>
                  <span style={{ color: theme.colors.greenDeep, fontWeight: 650 }}>Reimbursed</span>
                </div>
              </div>

              {/* success toast */}
              {submitted && (
                <div
                  style={{
                    position: "absolute",
                    left: 680,
                    top: 14,
                    opacity: successP,
                    transform: `translateY(${-18 * (1 - successP)}px) scale(${0.94 + 0.06 * successP})`,
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "10px 18px",
                    borderRadius: 12,
                    background: "#FFFFFF",
                    border: "1px solid rgba(48,209,88,0.4)",
                    boxShadow: "0 16px 34px -18px rgba(20,40,90,0.35)",
                    fontFamily: theme.fonts.display,
                    fontWeight: 650,
                    fontSize: 14.5,
                    color: theme.colors.ink,
                  }}
                >
                  <div style={{ width: 24, height: 24, borderRadius: 12, background: theme.colors.green, display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <Icon name="check" size={15} color="#fff" strokeWidth={3} />
                  </div>
                  Claim NW-48213 submitted · $42.80
                </div>
              )}

              {/* approval overlay */}
              {popupIn && (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    background: "rgba(15,23,42,0.28)",
                    backdropFilter: "blur(3px)",
                    opacity: approved ? 1 - easeBetween(frame, [136, 148], [0, 1], theme.ease.out) : popupP,
                  }}
                >
                  <div
                    style={{
                      position: "absolute",
                      left: 400,
                      top: 128,
                      width: 580,
                      borderRadius: 22,
                      background: "rgba(255,255,255,0.97)",
                      border: "1px solid rgba(255,255,255,0.95)",
                      boxShadow: "0 40px 90px -30px rgba(20,40,90,0.45)",
                      padding: "24px 26px",
                      opacity: popupP,
                      transform: `translateY(${22 * (1 - popupP)}px) scale(${0.9 + 0.1 * popupP})`,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 15 }}>
                      <div style={{ width: 46, height: 46, borderRadius: 15, background: theme.colors.primarySoft, display: "flex", alignItems: "center", justifyContent: "center", color: theme.colors.primary }}>
                        <Icon name="shield" size={26} color={theme.colors.primary} />
                      </div>
                      <div style={{ fontFamily: theme.fonts.display, fontWeight: 750, fontSize: 24, letterSpacing: "-0.03em", color: theme.colors.ink }}>
                        {approved ? "Submitted" : "Approval required"}
                      </div>
                      <div style={{ marginLeft: "auto", padding: "5px 11px", borderRadius: 999, background: "rgba(10,132,255,0.1)", color: theme.colors.primary, fontFamily: theme.fonts.body, fontWeight: 650, fontSize: 12.5 }}>
                        browser_submit
                      </div>
                    </div>
                    <div style={{ marginTop: 14, fontFamily: theme.fonts.body, fontWeight: 500, fontSize: 17, lineHeight: 1.38, color: theme.colors.inkDim }}>
                      {approved
                        ? "The form was submitted after your OK."
                        : "Submit this expense claim for $42.80 on Northwind? Filling forms is automatic — sending waits for you."}
                    </div>
                    <div style={{ marginTop: 16, display: "flex", gap: 10, padding: "12px 14px", borderRadius: 13, background: "#F5F8FC", border: "1px solid #E6ECF4", fontFamily: theme.fonts.body, fontWeight: 600, fontSize: 13.5, color: "#536175" }}>
                      <span>Northwind Expenses</span>
                      <span>·</span>
                      <span>Claim NW-48213</span>
                      <span>·</span>
                      <span style={{ color: theme.colors.ink }}>$42.80</span>
                    </div>
                    <div style={{ display: "flex", gap: 12, marginTop: 18 }}>
                      <div style={{ flex: 0.62, height: 46, borderRadius: 12, background: "#F1F5FB", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: theme.fonts.display, fontWeight: 650, fontSize: 16, color: "#566376" }}>
                        Decline
                      </div>
                      <div style={{ flex: 0.9, height: 46, borderRadius: 12, background: theme.colors.primary, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: theme.fonts.display, fontWeight: 700, fontSize: 16, color: "#FFFFFF", boxShadow: `0 14px 28px -14px ${theme.colors.primary}aa` }}>
                        Approve &amp; Run
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <CursorArrow x={cur.x} y={cur.y} size={38} click={clickPulse(frame)} scale={press} opacity={1 - easeBetween(frame, [150, 164], [0, 1], theme.ease.out)} />
            </div>
          </ChromeFrame>
        </div>
      </AbsoluteFill>
    </Stage>
  );
};
