import type { CSSProperties } from "react";
import { Easing, interpolate, spring } from "remotion";
import { theme } from "../theme";

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export const EASE = theme.ease;

/** Clamped, eased interpolation between two frames. */
export const easeBetween = (
  frame: number,
  range: [number, number],
  values: [number, number],
  easing: (t: number) => number = EASE.out
) =>
  interpolate(frame, range, values, {
    easing,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

/** Piecewise eased interpolation across multiple keys. */
export const easeKeys = (
  frame: number,
  frames: number[],
  values: number[],
  easing: (t: number) => number = EASE.inOut
) => {
  if (frame <= frames[0]) return values[0];
  if (frame >= frames[frames.length - 1]) return values[values.length - 1];
  for (let i = 0; i < frames.length - 1; i++) {
    if (frame >= frames[i] && frame <= frames[i + 1]) {
      const t = (frame - frames[i]) / (frames[i + 1] - frames[i]);
      const eased = easing(t);
      return values[i] + (values[i + 1] - values[i]) * eased;
    }
  }
  return values[values.length - 1];
};

/** Spring 0..1 starting at delay frames. */
export const spr = (
  frame: number,
  fps: number,
  delay = 0,
  config: { damping?: number; stiffness?: number; mass?: number } = theme.spring.snappy
) =>
  spring({
    frame: frame - delay,
    fps,
    config: { damping: 16, stiffness: 170, mass: 0.72, ...config },
  });

/** 2 or 3 property entrance from a spring progress. */
export const enterStyle = (
  p: number,
  { y = 36, scaleFrom = 0.94, x = 0 }: { y?: number; scaleFrom?: number; x?: number } = {}
): CSSProperties => ({
  opacity: p,
  transform: `translate3d(${x * (1 - p)}px, ${y * (1 - p)}px, 0) scale(${scaleFrom + (1 - scaleFrom) * p})`,
});

export const fadeUp = (
  frame: number,
  fps: number,
  delay: number,
  config?: { damping?: number; stiffness?: number; mass?: number },
  opts?: { y?: number; scaleFrom?: number; x?: number }
) => enterStyle(spr(frame, fps, delay, config), opts);

export const exitTransform = (
  frame: number,
  start: number,
  end: number,
  { y = -36, scale = 1.02, blur = 8 } = {}
) => {
  const t = interpolate(frame, [start, end], [0, 1], {
    easing: EASE.in,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return {
    opacity: 1 - t,
    transform: `translateY(${y * t}px) scale(${1 + (scale - 1) * t})`,
    filter: blur > 0 ? `blur(${blur * t}px)` : undefined,
  };
};

export const blinkValue = (frame: number, fps: number, seed = 0) => {
  const cycle = fps * 3.3;
  const p = ((frame + seed * 29) % cycle + cycle) % cycle;
  const center = cycle * 0.72;
  const w = 3.2;
  const d = Math.abs(p - center);
  if (d < w) return 0.08 + 0.92 * (d / w) * (d / w);
  return 1;
};

export const EasingCubic = Easing;
