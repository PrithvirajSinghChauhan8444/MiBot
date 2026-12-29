import React, { useEffect, useRef } from 'react';
import type { ResolvedTheme } from '../../state/appearance/themeStorage';
import {
  bayerThreshold8x8,
  calibrateAccentForTheme,
  computeInPlaceScramble,
  createRandomWaveSeed,
  evaluateDitherRibbonField,
  lerpRgb,
  type RgbColor,
  type WaveSeed,
} from './halftoneWaveField';

interface WelcomeHalftoneBackdropProps {
  accentColor: string;
  theme: ResolvedTheme;
  agentKey?: string;
}

const MAX_DPR = 1.5;
const CELL_SIZE_CSS_PX = 3.0;
const MAX_FIELD_WIDTH = 480;
const MAX_FIELD_HEIGHT = 360;
const STEADY_FRAME_INTERVAL_MS = 50;
const TRANSITION_FRAME_INTERVAL_MS = 32;
const SCRAMBLE_DURATION_SEC = 1.25;
const DESKTOP_SIDEBAR_PAD_PX = 64;

const VERT_SHADER = `
  attribute vec2 a_pos;
  void main() {
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;

// Pass 1: evaluate the fluid ribbon density field on a compact offscreen grid.
const FIELD_FRAG_SHADER = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif

  uniform vec2 u_fieldResolution;
  uniform float u_time;
  uniform float u_centerOffsetX;
  uniform vec4 u_prevSeed;
  uniform vec4 u_nextSeed;
  uniform float u_morphMix;

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm3(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 3; i++) {
      v += amp * noise2(p);
      p = rot * p * 2.03 + vec2(7.13, 11.71);
      amp *= 0.5;
    }
    return v;
  }

  float evalRibbon(vec2 basePos, vec4 seed, float t) {
    float c = cos(seed.z);
    float s = sin(seed.z);
    vec2 scaled = basePos * seed.w;
    vec2 p = vec2(scaled.x * c - scaled.y * s, scaled.x * s + scaled.y * c) + seed.xy;

    vec2 q = vec2(
      fbm3(p + vec2(t * 0.7, -t * 0.4)),
      fbm3(p + vec2(5.2, 1.3) + vec2(-t * 0.5, t * 0.6))
    );
    vec2 r = vec2(
      fbm3(p + 2.6 * q + vec2(1.7, 9.2) + vec2(t * 0.4, t * 0.5)),
      fbm3(p + 2.6 * q + vec2(8.3, 2.8) + vec2(-t * 0.6, -t * 0.3))
    );
    float n = fbm3(p + 2.8 * r);

    float bandA = 1.0 - abs(sin((n * 3.1 + r.x * 0.9) * 3.14159));
    float bandB = smoothstep(0.36, 0.68, n);
    return smoothstep(0.54, 0.94, 0.58 * bandA + 0.46 * bandB) * 0.60;
  }

  void main() {
    float minDim = max(min(u_fieldResolution.x, u_fieldResolution.y), 1.0);
    float maxDim = max(max(u_fieldResolution.x, u_fieldResolution.y), 1.0);
    float refScale = mix(minDim, maxDim, 0.3);

    vec2 aspectPos = vec2(
      (gl_FragCoord.x - 0.5 * u_fieldResolution.x) / refScale,
      (gl_FragCoord.y - 0.5 * u_fieldResolution.y) / refScale
    );

    vec2 baseP = aspectPos * 2.85;
    float t = u_time * 0.055;

    float density = 0.0;
    if (u_morphMix > 0.001) {
      density = evalRibbon(baseP, u_nextSeed, t);
    }
    if (u_morphMix < 0.999) {
      float oldDensity = evalRibbon(baseP, u_prevSeed, t);
      density = mix(oldDensity, density, u_morphMix);
    }

    // Center calm zone scales gently across phone, portrait tablet, and desktop.
    vec2 normPos = gl_FragCoord.xy / max(u_fieldResolution, vec2(1.0));
    vec2 calmDelta = vec2(
      (normPos.x - (0.5 + u_centerOffsetX)) * 1.15,
      (normPos.y - 0.52) * 1.35
    );
    float calmDist = length(calmDelta);
    float centerCalm = 0.08 + 0.92 * smoothstep(0.20, 0.64, calmDist);
    density *= centerCalm;

    gl_FragColor = vec4(density, 0.0, 0.0, 1.0);
  }
`;

// Pass 2: sample the precomputed field texture and apply crisp 8x8 Bayer dithering.
const COMPOSITE_FRAG_SHADER = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif

  uniform sampler2D u_fieldTex;
  uniform vec2 u_resolution;
  uniform float u_dpr;
  uniform float u_time;
  uniform vec3 u_color;
  uniform vec3 u_prevColor;
  uniform float u_isLight;
  uniform float u_scramble;
  uniform float u_morphMix;

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float bayer2(vec2 p) {
    vec2 c = floor(mod(p, 2.0));
    return mod(2.0 * c.x + 3.0 * c.y, 4.0) / 4.0;
  }

  float bayer8(vec2 cell) {
    float b0 = bayer2(cell);
    float b1 = bayer2(floor(cell * 0.5));
    float b2 = bayer2(floor(cell * 0.25));
    return b0 + b1 * 0.25 + b2 * 0.0625 + (0.5 / 64.0);
  }

  void main() {
    float cellPx = ${CELL_SIZE_CSS_PX.toFixed(1)} * u_dpr;
    vec2 cellCoord = floor(gl_FragCoord.xy / cellPx);
    vec2 cellCenter = (cellCoord + 0.5) * cellPx;
    vec2 cellLocal = fract(gl_FragCoord.xy / cellPx) - 0.5;

    vec2 fieldUv = cellCenter / max(u_resolution, vec2(1.0));
    float density = texture2D(u_fieldTex, fieldUv).r;

    float threshold = bayer8(cellCoord);
    if (u_scramble > 0.005) {
      float tick = floor(u_time * 8.0);
      float cellNoise = hash21(cellCoord + vec2(tick * 1.37, tick * 2.91));
      float jitter = hash21(cellCoord * 1.7 + vec2(tick * 0.83, tick * 1.61));
      density = mix(density, density * (0.65 + 0.45 * cellNoise), u_scramble * 0.45);
      threshold = mix(threshold, jitter, u_scramble * 0.3);
    }

    float lit = step(threshold, density);
    float dotMask = 1.0 - smoothstep(0.34, 0.52, length(cellLocal));
    float mask = lit * dotMask;

    if (mask <= 0.001) {
      gl_FragColor = vec4(0.0);
      return;
    }

    vec3 activeColor = mix(u_prevColor, u_color, u_morphMix);
    float highlight = max(
      smoothstep(0.56, 0.84, density),
      u_scramble * 0.16
    );
    vec3 dotColor = mix(
      activeColor,
      vec3(1.0),
      (u_isLight > 0.5 ? 0.12 : 0.22) * highlight
    );
    float alpha = (u_isLight > 0.5 ? 0.58 : 0.76) * mask;

    gl_FragColor = vec4(dotColor * alpha, alpha);
  }
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function linkProgram(
  gl: WebGLRenderingContext,
  vs: WebGLShader,
  fsSource: string
): { program: WebGLProgram; fs: WebGLShader } | null {
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  const program = gl.createProgram();
  if (!fs || !program) {
    if (fs) gl.deleteShader(fs);
    if (program) gl.deleteProgram(program);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    gl.deleteShader(fs);
    return null;
  }
  return { program, fs };
}

function colorsClose(a: RgbColor, b: RgbColor, tolerance = 0.6): boolean {
  return (
    Math.abs(a.r - b.r) < tolerance &&
    Math.abs(a.g - b.g) < tolerance &&
    Math.abs(a.b - b.b) < tolerance
  );
}

function cpuHash(x: number, y: number, tick: number): number {
  const p3x = (x * 0.1031 + tick * 0.071) % 1;
  const p3y = (y * 0.1031 + tick * 0.113) % 1;
  const p3z = ((x + y) * 0.1031) % 1;
  const d = p3x * (p3y + 33.33) + p3y * (p3z + 33.33) + p3z * (p3x + 33.33);
  const val = (p3x + p3y) * (p3z + d);
  return val - Math.floor(val);
}

function drawCpuFallback(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  timeSec: number,
  rgb: RgbColor,
  prevRgb: RgbColor,
  theme: ResolvedTheme,
  seed: WaveSeed,
  prevSeed: WaveSeed,
  scrambleProgress: number
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const stepPx = 6;
  const cols = Math.max(1, Math.ceil(width / stepPx));
  const rows = Math.max(1, Math.ceil(height / stepPx));
  if (canvas.width !== cols || canvas.height !== rows) {
    canvas.width = cols;
    canvas.height = rows;
  }

  const image = ctx.createImageData(cols, rows);
  const data = image.data;
  const minDim = Math.max(Math.min(cols, rows), 1);
  const maxDim = Math.max(Math.max(cols, rows), 1);
  const refScale = minDim + (maxDim - minDim) * 0.3;
  const aspectX = cols / refScale;
  const aspectY = rows / refScale;
  const centerOffsetX =
    width >= 1024 ? (DESKTOP_SIDEBAR_PAD_PX * 0.5 / width) : 0;
  const alphaByte = theme === 'light' ? 148 : 194;
  const tick = Math.floor(timeSec * 8);
  const { morphMix, scrambleIntensity } = computeInPlaceScramble(scrambleProgress);
  const blended = lerpRgb(prevRgb, rgb, morphMix);
  const r = Math.round(blended.r);
  const g = Math.round(blended.g);
  const b = Math.round(blended.b);

  let offset = 0;
  for (let y = 0; y < rows; y += 1) {
    const ny = 0.5 + (y / rows - 0.5) * aspectY;
    for (let x = 0; x < cols; x += 1) {
      const nx = 0.5 + (x / cols - 0.5) * aspectX;

      let density =
        morphMix > 0.001
          ? evaluateDitherRibbonField(nx, ny, timeSec, true, centerOffsetX, seed)
          : 0;
      if (morphMix < 0.999) {
        const oldDensity = evaluateDitherRibbonField(
          nx,
          ny,
          timeSec,
          true,
          centerOffsetX,
          prevSeed
        );
        density = oldDensity * (1 - morphMix) + density * morphMix;
      }

      let threshold = bayerThreshold8x8(x, y);
      if (scrambleIntensity > 0.005) {
        const hash = cpuHash(x, y, tick);
        density *= 1 - scrambleIntensity * 0.35 + scrambleIntensity * 0.45 * hash;
        threshold =
          threshold * (1 - scrambleIntensity * 0.3) + hash * (scrambleIntensity * 0.3);
      }

      if (density > threshold) {
        data[offset] = r;
        data[offset + 1] = g;
        data[offset + 2] = b;
        data[offset + 3] = alphaByte;
      }
      offset += 4;
    }
  }

  ctx.putImageData(image, 0, 0);
}

export const WelcomeHalftoneBackdrop: React.FC<WelcomeHalftoneBackdropProps> = ({
  accentColor,
  theme,
  agentKey,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const initialRgb = calibrateAccentForTheme(accentColor, theme);
  const initialSeedRef = useRef<WaveSeed | null>(null);
  if (initialSeedRef.current === null) {
    initialSeedRef.current = createRandomWaveSeed();
  }
  const targetRgbRef = useRef<RgbColor>(initialRgb);
  const currentRgbRef = useRef<RgbColor>(initialRgb);
  const prevRgbRef = useRef<RgbColor>(initialRgb);
  const prevSeedRef = useRef<WaveSeed>(initialSeedRef.current);
  const nextSeedRef = useRef<WaveSeed>(initialSeedRef.current);
  const scrambleProgressRef = useRef<number>(1);
  const themeRef = useRef<ResolvedTheme>(theme);
  const mountedAgentRef = useRef<{ agentKey?: string; accentColor: string }>({
    agentKey,
    accentColor,
  });
  const wakeLoopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const nextRgb = calibrateAccentForTheme(accentColor, theme);
    const agentChanged =
      mountedAgentRef.current.agentKey !== agentKey ||
      mountedAgentRef.current.accentColor !== accentColor;

    if (agentChanged) {
      prevRgbRef.current = { ...currentRgbRef.current };
      prevSeedRef.current = { ...nextSeedRef.current };
      nextSeedRef.current = createRandomWaveSeed(nextSeedRef.current);
      scrambleProgressRef.current = 0;
    }

    mountedAgentRef.current = { agentKey, accentColor };
    targetRgbRef.current = nextRgb;
    themeRef.current = theme;
    wakeLoopRef.current?.();
  }, [accentColor, theme, agentKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    });

    let vs: WebGLShader | null = null;
    let fieldPass: { program: WebGLProgram; fs: WebGLShader } | null = null;
    let compositePass: { program: WebGLProgram; fs: WebGLShader } | null = null;
    let quadBuf: WebGLBuffer | null = null;
    let fieldTex: WebGLTexture | null = null;
    let fieldFbo: WebGLFramebuffer | null = null;
    let fieldAttrPos = -1;
    let compAttrPos = -1;
    let fResolution: WebGLUniformLocation | null = null;
    let fTime: WebGLUniformLocation | null = null;
    let fCenterOffsetX: WebGLUniformLocation | null = null;
    let fPrevSeed: WebGLUniformLocation | null = null;
    let fNextSeed: WebGLUniformLocation | null = null;
    let fMorphMix: WebGLUniformLocation | null = null;
    let cFieldTex: WebGLUniformLocation | null = null;
    let cResolution: WebGLUniformLocation | null = null;
    let cDpr: WebGLUniformLocation | null = null;
    let cTime: WebGLUniformLocation | null = null;
    let cColor: WebGLUniformLocation | null = null;
    let cPrevColor: WebGLUniformLocation | null = null;
    let cIsLight: WebGLUniformLocation | null = null;
    let cScramble: WebGLUniformLocation | null = null;
    let cMorphMix: WebGLUniformLocation | null = null;
    let useWebGl = false;

    if (gl) {
      vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SHADER);
      if (vs) {
        fieldPass = linkProgram(gl, vs, FIELD_FRAG_SHADER);
        compositePass = linkProgram(gl, vs, COMPOSITE_FRAG_SHADER);
      }
      if (fieldPass && compositePass) {
        quadBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
          gl.STATIC_DRAW
        );

        fieldTex = gl.createTexture();
        fieldFbo = gl.createFramebuffer();
        if (quadBuf && fieldTex && fieldFbo) {
          gl.bindTexture(gl.TEXTURE_2D, fieldTex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            64,
            64,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            null
          );

          gl.bindFramebuffer(gl.FRAMEBUFFER, fieldFbo);
          gl.framebufferTexture2D(
            gl.FRAMEBUFFER,
            gl.COLOR_ATTACHMENT0,
            gl.TEXTURE_2D,
            fieldTex,
            0
          );

          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
            fieldAttrPos = gl.getAttribLocation(fieldPass.program, 'a_pos');
            fResolution = gl.getUniformLocation(fieldPass.program, 'u_fieldResolution');
            fTime = gl.getUniformLocation(fieldPass.program, 'u_time');
            fCenterOffsetX = gl.getUniformLocation(fieldPass.program, 'u_centerOffsetX');
            fPrevSeed = gl.getUniformLocation(fieldPass.program, 'u_prevSeed');
            fNextSeed = gl.getUniformLocation(fieldPass.program, 'u_nextSeed');
            fMorphMix = gl.getUniformLocation(fieldPass.program, 'u_morphMix');

            compAttrPos = gl.getAttribLocation(compositePass.program, 'a_pos');
            cFieldTex = gl.getUniformLocation(compositePass.program, 'u_fieldTex');
            cResolution = gl.getUniformLocation(compositePass.program, 'u_resolution');
            cDpr = gl.getUniformLocation(compositePass.program, 'u_dpr');
            cTime = gl.getUniformLocation(compositePass.program, 'u_time');
            cColor = gl.getUniformLocation(compositePass.program, 'u_color');
            cPrevColor = gl.getUniformLocation(compositePass.program, 'u_prevColor');
            cIsLight = gl.getUniformLocation(compositePass.program, 'u_isLight');
            cScramble = gl.getUniformLocation(compositePass.program, 'u_scramble');
            cMorphMix = gl.getUniformLocation(compositePass.program, 'u_morphMix');
            useWebGl = true;
          }
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        }
      }
    }

    const motionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reducedMotion = motionQuery?.matches ?? false;
    let isIntersecting = true;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let fieldW = 64;
    let fieldH = 64;
    let rafId: number | null = null;
    let lastTimestamp = performance.now();
    let elapsedSec = Math.random() * 24;

    const syncCanvasSize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(rect.width, 1);
      height = Math.max(rect.height, 1);
      dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);

      if (!useWebGl || !gl || !fieldTex) return;

      const pixelW = Math.round(width * dpr);
      const pixelH = Math.round(height * dpr);
      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }

      const nextFieldW = Math.min(
        Math.max(Math.ceil(width / CELL_SIZE_CSS_PX), 1),
        MAX_FIELD_WIDTH
      );
      const nextFieldH = Math.min(
        Math.max(Math.ceil(height / CELL_SIZE_CSS_PX), 1),
        MAX_FIELD_HEIGHT
      );
      if (nextFieldW !== fieldW || nextFieldH !== fieldH) {
        fieldW = nextFieldW;
        fieldH = nextFieldH;
        gl.bindTexture(gl.TEXTURE_2D, fieldTex);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          fieldW,
          fieldH,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          null
        );
      }
    };

    const drawFrame = (timeSec: number) => {
      if (width <= 0 || height <= 0) return;
      const curRgb = currentRgbRef.current;
      const prevRgb = prevRgbRef.current;
      const curTheme = themeRef.current;
      const progress = reducedMotion ? 1 : scrambleProgressRef.current;
      const { morphMix, scrambleIntensity } = computeInPlaceScramble(progress);

      if (useWebGl && gl && fieldPass && compositePass && fieldFbo && fieldTex) {
        const centerOffsetX =
          width >= 1024 ? (DESKTOP_SIDEBAR_PAD_PX * 0.5) / width : 0;
        const prevSeed = prevSeedRef.current;
        const nextSeed = nextSeedRef.current;

        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);

        // Pass 1: evaluate FBM ribbons on compact field grid.
        gl.bindFramebuffer(gl.FRAMEBUFFER, fieldFbo);
        gl.viewport(0, 0, fieldW, fieldH);
        gl.useProgram(fieldPass.program);
        gl.enableVertexAttribArray(fieldAttrPos);
        gl.vertexAttribPointer(fieldAttrPos, 2, gl.FLOAT, false, 0, 0);
        gl.uniform2f(fResolution, fieldW, fieldH);
        gl.uniform1f(fTime, timeSec);
        gl.uniform1f(fCenterOffsetX, centerOffsetX);
        gl.uniform4f(
          fPrevSeed,
          prevSeed.offsetX,
          prevSeed.offsetY,
          prevSeed.angle,
          prevSeed.scale
        );
        gl.uniform4f(
          fNextSeed,
          nextSeed.offsetX,
          nextSeed.offsetY,
          nextSeed.angle,
          nextSeed.scale
        );
        gl.uniform1f(fMorphMix, morphMix);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        // Pass 2: sample precomputed density and render crisp micro-dots.
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(compositePass.program);
        gl.enableVertexAttribArray(compAttrPos);
        gl.vertexAttribPointer(compAttrPos, 2, gl.FLOAT, false, 0, 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, fieldTex);
        gl.uniform1i(cFieldTex, 0);
        gl.uniform2f(cResolution, canvas.width, canvas.height);
        gl.uniform1f(cDpr, dpr);
        gl.uniform1f(cTime, timeSec);
        gl.uniform3f(
          cColor,
          curRgb.r / 255,
          curRgb.g / 255,
          curRgb.b / 255
        );
        gl.uniform3f(
          cPrevColor,
          prevRgb.r / 255,
          prevRgb.g / 255,
          prevRgb.b / 255
        );
        gl.uniform1f(cIsLight, curTheme === 'light' ? 1.0 : 0.0);
        gl.uniform1f(cScramble, scrambleIntensity);
        gl.uniform1f(cMorphMix, morphMix);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        return;
      }

      drawCpuFallback(
        canvas,
        width,
        height,
        timeSec,
        curRgb,
        prevRgb,
        curTheme,
        nextSeedRef.current,
        prevSeedRef.current,
        progress
      );
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const canAnimate = () => !document.hidden && isIntersecting;

    const step = (now: number) => {
      rafId = null;
      if (!canAnimate()) return;

      const elapsedSinceDraw = now - lastTimestamp;
      const isScrambling = !reducedMotion && scrambleProgressRef.current < 1;
      const needsColorSettle = !colorsClose(
        currentRgbRef.current,
        targetRgbRef.current
      );
      const intervalMs =
        isScrambling || needsColorSettle
          ? TRANSITION_FRAME_INTERVAL_MS
          : STEADY_FRAME_INTERVAL_MS;

      if (elapsedSinceDraw < intervalMs) {
        if (!reducedMotion || isScrambling || needsColorSettle) {
          rafId = window.requestAnimationFrame(step);
        }
        return;
      }

      const dtSec = Math.min(Math.max(elapsedSinceDraw / 1000, 0), 0.1);
      lastTimestamp = now;

      const colorFollow = 1 - Math.exp(-dtSec / 0.28);
      currentRgbRef.current = lerpRgb(
        currentRgbRef.current,
        targetRgbRef.current,
        colorFollow
      );

      if (isScrambling) {
        scrambleProgressRef.current = Math.min(
          1,
          scrambleProgressRef.current + dtSec / SCRAMBLE_DURATION_SEC
        );
        if (scrambleProgressRef.current >= 1) {
          prevSeedRef.current = { ...nextSeedRef.current };
          prevRgbRef.current = { ...targetRgbRef.current };
        }
      } else if (reducedMotion) {
        scrambleProgressRef.current = 1;
        prevSeedRef.current = { ...nextSeedRef.current };
      }

      if (!reducedMotion) {
        elapsedSec += dtSec;
      }

      drawFrame(elapsedSec);

      const stillScrambling = !reducedMotion && scrambleProgressRef.current < 1;
      const stillSettling = !colorsClose(
        currentRgbRef.current,
        targetRgbRef.current
      );
      if ((!reducedMotion || stillSettling || stillScrambling) && canAnimate()) {
        rafId = window.requestAnimationFrame(step);
      } else if (!stillSettling) {
        currentRgbRef.current = targetRgbRef.current;
        drawFrame(elapsedSec);
      }
    };

    const startLoop = () => {
      if (!canAnimate() || rafId !== null) return;
      lastTimestamp = performance.now();
      rafId = window.requestAnimationFrame(step);
    };

    wakeLoopRef.current = () => {
      if (reducedMotion) {
        scrambleProgressRef.current = 1;
        prevSeedRef.current = { ...nextSeedRef.current };
        startLoop();
      } else {
        startLoop();
      }
    };

    syncCanvasSize();
    drawFrame(elapsedSec);
    if (!reducedMotion) {
      startLoop();
    }

    const resizeObserver = new ResizeObserver(() => {
      syncCanvasSize();
      drawFrame(elapsedSec);
    });
    resizeObserver.observe(canvas);

    const intersectionObserver =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(
            (entries) => {
              isIntersecting = entries[0]?.isIntersecting ?? true;
              if (!isIntersecting) {
                stopLoop();
              } else {
                drawFrame(elapsedSec);
                if (!reducedMotion) startLoop();
              }
            },
            { threshold: 0.01 }
          )
        : null;
    intersectionObserver?.observe(canvas);

    const handleVisibility = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        drawFrame(elapsedSec);
        if (
          !reducedMotion ||
          !colorsClose(currentRgbRef.current, targetRgbRef.current)
        ) {
          startLoop();
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const handleMotionChange = () => {
      reducedMotion = motionQuery?.matches ?? false;
      if (reducedMotion) {
        stopLoop();
        scrambleProgressRef.current = 1;
        drawFrame(elapsedSec);
      } else {
        startLoop();
      }
    };
    motionQuery?.addEventListener('change', handleMotionChange);

    return () => {
      wakeLoopRef.current = null;
      stopLoop();
      resizeObserver.disconnect();
      intersectionObserver?.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
      motionQuery?.removeEventListener('change', handleMotionChange);
      if (gl) {
        if (fieldFbo) gl.deleteFramebuffer(fieldFbo);
        if (fieldTex) gl.deleteTexture(fieldTex);
        if (quadBuf) gl.deleteBuffer(quadBuf);
        if (fieldPass) {
          gl.deleteProgram(fieldPass.program);
          gl.deleteShader(fieldPass.fs);
        }
        if (compositePass) {
          gl.deleteProgram(compositePass.program);
          gl.deleteShader(compositePass.fs);
        }
        if (vs) gl.deleteShader(vs);
      }
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="me2-welcome-halftone pointer-events-none absolute inset-0 h-full w-full"
    />
  );
};
