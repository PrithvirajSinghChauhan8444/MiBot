import { Easing } from "remotion";

export const theme = {
  colors: {
    bg: "#F5F5F7",
    bgCool: "#EEF3FA",
    panel: "rgba(255,255,255,0.72)",
    panelStrong: "rgba(255,255,255,0.9)",
    panelSolid: "#FFFFFF",
    ink: "#0B0F19",
    inkDim: "#556070",
    inkFaint: "#8A93A3",
    line: "rgba(15,23,42,0.09)",
    lineStrong: "rgba(15,23,42,0.16)",
    primary: "#0A84FF",
    primaryDeep: "#0062D6",
    primarySoft: "rgba(10,132,255,0.12)",
    green: "#30D158",
    greenDeep: "#0E9F45",
    purple: "#BF5AF2",
    red: "#FF453A",
    yellow: "#FFD60A",
    // Me2 mascot colors (light, cool, no orange hero)
    boss: "#4169D8",
    busy: "#2EC4A6",
    sniff: "#6C8CFF",
    tabby: "#FF7E6B",
    gremlin: "#A4D63C",
    brain: "#F48FB9",
    nosy: "#6AB7CC",
    hubby: "#B8C0CC",
    clicky: "#5BB8FF",
    chatty: "#2AABEE",
    tweak: "#A58BFF",
    shorty: "#D4D4D4",
  },
  fonts: {
    display: "'Inter', system-ui, -apple-system, sans-serif",
    body: "'Inter', system-ui, -apple-system, sans-serif",
    brand: "'Outfit', 'Inter', sans-serif",
  },
  ease: {
    out: Easing.bezier(0.16, 1, 0.3, 1),
    inOut: Easing.bezier(0.4, 0, 0.6, 1),
    in: Easing.bezier(0.7, 0, 0.84, 0),
    softOut: Easing.bezier(0.22, 1, 0.36, 1),
  },
  spring: {
    smooth: { damping: 22, stiffness: 110, mass: 1 },
    snappy: { damping: 16, stiffness: 170, mass: 0.72 },
    bouncy: { damping: 11, stiffness: 170, mass: 0.65 },
    soft: { damping: 28, stiffness: 90, mass: 1 },
  },
  shadow: {
    glass: "0 40px 90px -30px rgba(20,40,90,0.28), 0 18px 40px -20px rgba(20,40,90,0.16), 0 2px 6px rgba(15,23,42,0.06)",
    card: "0 24px 50px -24px rgba(20,40,90,0.25), 0 8px 18px -10px rgba(20,40,90,0.12)",
    soft: "0 12px 30px -16px rgba(20,40,90,0.28)",
  },
} as const;

export const FPS = 30;
export const WIDTH = 1920;
export const HEIGHT = 1080;

export const sec = (s: number) => Math.round(s * FPS);
export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
