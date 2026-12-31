import type { ResolvedTheme } from '../../state/appearance/themeStorage';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HslColor {
  h: number;
  s: number;
  l: number;
}

export interface WaveSeed {
  offsetX: number;
  offsetY: number;
  angle: number;
  scale: number;
}

export interface InPlaceScrambleSample {
  /** Smooth transition blend in [0, 1] (0 = previous wave, 1 = next wave). */
  morphMix: number;
  /** Gentle in-place scramble intensity peaking mid-transition and settling to 0. */
  scrambleIntensity: number;
}

export const DEFAULT_WAVE_SEED: WaveSeed = {
  offsetX: 0,
  offsetY: 0,
  angle: 0,
  scale: 1,
};

export function createRandomWaveSeed(prev?: WaveSeed): WaveSeed {
  const baseAngle = prev?.angle ?? Math.random() * Math.PI * 2;
  const angle = (baseAngle + 1.15 + Math.random() * 1.9) % (Math.PI * 2);
  const offsetX = (Math.random() * 2 - 1) * 11.5;
  const offsetY = (Math.random() * 2 - 1) * 11.5;
  const scale = 0.88 + Math.random() * 0.3;
  return { offsetX, offsetY, angle, scale };
}

export function computeInPlaceScramble(progress: number): InPlaceScrambleSample {
  const p = clamp01(progress);
  if (p >= 1) {
    return { morphMix: 1, scrambleIntensity: 0 };
  }
  const morphMix = smoothstep(0, 1, p);
  const scrambleIntensity = Math.sin(p * Math.PI) * 0.55;
  return {
    morphMix,
    scrambleIntensity: clamp01(scrambleIntensity),
  };
}

const DEFAULT_RGB: RgbColor = { r: 240, g: 162, b: 60 };

export function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function parseHexRgb(hex: string, fallback: RgbColor = DEFAULT_RGB): RgbColor {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16),
    };
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  return fallback;
}

export function lerpRgb(from: RgbColor, to: RgbColor, t: number): RgbColor {
  const k = clamp01(t);
  return {
    r: from.r + (to.r - from.r) * k,
    g: from.g + (to.g - from.g) * k,
    b: from.b + (to.b - from.b) * k,
  };
}

export function rgbToHsl(rgb: RgbColor): HslColor {
  const r = clamp01(rgb.r / 255);
  const g = clamp01(rgb.g / 255);
  const b = clamp01(rgb.b / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;

  if (max === min) {
    return { h: 0, s: 0, l };
  }

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) {
    h = (g - b) / d + (g < b ? 6 : 0);
  } else if (max === g) {
    h = (b - r) / d + 2;
  } else {
    h = (r - g) / d + 4;
  }
  return { h: h / 6, s, l };
}

function hueToChannel(p: number, q: number, t: number): number {
  let u = t;
  if (u < 0) u += 1;
  if (u > 1) u -= 1;
  if (u < 1 / 6) return p + (q - p) * 6 * u;
  if (u < 1 / 2) return q;
  if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
  return p;
}

export function hslToRgb(hsl: HslColor): RgbColor {
  const h = ((hsl.h % 1) + 1) % 1;
  const s = clamp01(hsl.s);
  const l = clamp01(hsl.l);

  if (s === 0) {
    const gray = Math.round(l * 255);
    return { r: gray, g: gray, b: gray };
  }

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return {
    r: Math.round(hueToChannel(p, q, h + 1 / 3) * 255),
    g: Math.round(hueToChannel(p, q, h) * 255),
    b: Math.round(hueToChannel(p, q, h - 1 / 3) * 255),
  };
}

/**
 * Calibrates an agent's accent color so both vivid hues and pale/neutral grays
 * remain crisp on frosted light surfaces and vibrant on deep obsidian dark surfaces.
 */
export function calibrateAccentForTheme(
  accentHex: string,
  theme: ResolvedTheme
): RgbColor {
  const raw = parseHexRgb(accentHex);
  const hsl = rgbToHsl(raw);

  if (theme === 'light') {
    const isNeutral = hsl.s < 0.14;
    const targetL = isNeutral
      ? Math.min(hsl.l, 0.34)
      : Math.min(Math.max(hsl.l, 0.32), 0.44);
    const targetS = isNeutral ? hsl.s : Math.max(hsl.s, 0.85);
    return hslToRgb({ h: hsl.h, s: targetS, l: targetL });
  }

  const isNeutral = hsl.s < 0.14;
  const targetL = isNeutral
    ? Math.max(hsl.l, 0.68)
    : Math.min(Math.max(hsl.l, 0.56), 0.68);
  const targetS = isNeutral ? hsl.s : Math.max(hsl.s, 0.86);
  return hslToRgb({ h: hsl.h, s: targetS, l: targetL });
}

/**
 * Computes radial attenuation around the centered hero block so title text and
 * starter cards stay cleanly readable while dithered swirls frame the viewport.
 */
export function computeCenterCalmFactor(
  nx: number,
  ny: number,
  centerOffsetX = 0
): number {
  const dx = (nx - (0.5 + centerOffsetX)) * 1.1;
  const dy = (ny - 0.48) * 1.32;
  const dist = Math.hypot(dx, dy);
  return 0.08 + 0.92 * smoothstep(0.20, 0.64, dist);
}

function bayer2(x: number, y: number): number {
  const cx = ((Math.floor(x) % 2) + 2) % 2;
  const cy = ((Math.floor(y) % 2) + 2) % 2;
  return ((2 * cx + 3 * cy) % 4) / 4;
}

/**
 * Returns the normalized 8x8 ordered Bayer dithering threshold in `(0, 1)`.
 */
export function bayerThreshold8x8(cellX: number, cellY: number): number {
  const x = Math.floor(cellX);
  const y = Math.floor(cellY);
  const b0 = bayer2(x, y);
  const b1 = bayer2(Math.floor(x / 2), Math.floor(y / 2));
  const b2 = bayer2(Math.floor(x / 4), Math.floor(y / 4));
  return b0 + b1 * 0.25 + b2 * 0.0625 + 0.5 / 64;
}

function fract(x: number): number {
  return x - Math.floor(x);
}

function hash2(ix: number, iy: number): number {
  const p3x = fract(ix * 0.1031);
  const p3y = fract(iy * 0.1031);
  const p3z = fract(ix * 0.1031);
  const d = p3x * (p3y + 33.33) + p3y * (p3z + 33.33) + p3z * (p3x + 33.33);
  return fract((p3x + p3y) * (p3z + d));
}

function valueNoise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm3(x: number, y: number): number {
  let v = 0;
  let amp = 0.5;
  let px = x;
  let py = y;
  for (let i = 0; i < 3; i += 1) {
    v += amp * valueNoise2(px, py);
    const nx = 0.8 * px + 0.6 * py;
    const ny = -0.6 * px + 0.8 * py;
    px = nx * 2.03 + 7.13;
    py = ny * 2.03 + 11.71;
    amp *= 0.5;
  }
  return v;
}

/**
 * Evaluates a swirling double-domain-warped fluid ribbon density field in `[0, 0.78]`
 * for Bayer ordered dithering.
 */
export function evaluateDitherRibbonField(
  nx: number,
  ny: number,
  timeSec: number,
  centerFocus = true,
  centerOffsetX = 0,
  seed: WaveSeed = DEFAULT_WAVE_SEED
): number {
  const rawX = (nx - 0.5) * 2.85 * seed.scale;
  const rawY = (ny - 0.5) * 2.85 * seed.scale;
  const cosA = Math.cos(seed.angle);
  const sinA = Math.sin(seed.angle);
  const px = rawX * cosA - rawY * sinA + seed.offsetX;
  const py = rawX * sinA + rawY * cosA + seed.offsetY;
  const t = timeSec * 0.055;

  const qx = fbm3(px + t * 0.7, py - t * 0.4);
  const qy = fbm3(px + 5.2 - t * 0.5, py + 1.3 + t * 0.6);

  const rx = fbm3(px + 2.6 * qx + 1.7 + t * 0.4, py + 2.6 * qy + 9.2 + t * 0.5);
  const ry = fbm3(px + 2.6 * qx + 8.3 - t * 0.6, py + 2.6 * qy + 2.8 - t * 0.3);

  const n = fbm3(px + 2.8 * rx, py + 2.8 * ry);
  const bandA = 1 - Math.abs(Math.sin((n * 3.1 + rx * 0.9) * Math.PI));
  const bandB = smoothstep(0.36, 0.68, n);
  let density = smoothstep(0.54, 0.94, 0.58 * bandA + 0.46 * bandB) * 0.60;

  if (centerFocus) {
    density *= computeCenterCalmFactor(nx, ny, centerOffsetX);
  }

  return clamp01(density);
}
