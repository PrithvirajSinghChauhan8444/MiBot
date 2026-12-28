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
}

export interface ScrambleRippleSample {
  /** Expanding wave pulse intensity in [0, 1] along the scramble wavefront. */
  rippleIntensity: number;
  /** Transition progress in [0, 1] (0 = new state behind front, 1 = old state ahead). */
  aheadFactor: number;
}

export const DEFAULT_WAVE_SEED: WaveSeed = {
  offsetX: 0,
  offsetY: 0,
  angle: 0,
};

export function createRandomWaveSeed(prev?: WaveSeed): WaveSeed {
  const angle = (prev?.angle ?? 0) + (0.65 + Math.random() * 1.45);
  const jumpX = (Math.random() > 0.5 ? 1 : -1) * (1.8 + Math.random() * 3.4);
  const jumpY = (Math.random() > 0.5 ? 1 : -1) * (1.8 + Math.random() * 3.4);
  return {
    offsetX: ((prev?.offsetX ?? 0) + jumpX) % 24,
    offsetY: ((prev?.offsetY ?? 0) + jumpY) % 24,
    angle: angle % (Math.PI * 2),
  };
}

export function computeScrambleRipple(
  progress: number,
  distFromCenter: number
): ScrambleRippleSample {
  const p = clamp01(progress);
  if (p >= 1) {
    return { rippleIntensity: 0, aheadFactor: 0 };
  }
  const frontRadius = p * 1.65 - 0.1;
  const aheadFactor = smoothstep(frontRadius - 0.28, frontRadius + 0.08, distFromCenter);
  const envelope = smoothstep(0, 0.12, p) * (1 - smoothstep(0.55, 1, p));
  const delta = (distFromCenter - frontRadius) / 0.17;
  const band = Math.exp(-delta * delta);
  return {
    rippleIntensity: clamp01(band * envelope),
    aheadFactor,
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
      ? Math.min(hsl.l, 0.42)
      : Math.min(Math.max(hsl.l, 0.38), 0.52);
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
  return 0.22 + 0.78 * smoothstep(0.18, 0.62, dist);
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

function hash2(ix: number, iy: number): number {
  const dot = ix * 127.1 + iy * 311.7;
  const s = Math.sin(dot) * 43758.5453123;
  return s - Math.floor(s);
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
    px = nx * 2.03 + 17.1;
    py = ny * 2.03 + 31.7;
    amp *= 0.5;
  }
  return v;
}

/**
 * Evaluates a swirling double-domain-warped fluid ribbon density field in `[0, 0.84]`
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
  const rawX = (nx - 0.5) * 2.85;
  const rawY = (ny - 0.5) * 2.85;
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
  let density = smoothstep(0.48, 0.92, 0.58 * bandA + 0.46 * bandB) * 0.78;

  if (centerFocus) {
    density *= computeCenterCalmFactor(nx, ny, centerOffsetX);
  }

  return clamp01(density);
}
