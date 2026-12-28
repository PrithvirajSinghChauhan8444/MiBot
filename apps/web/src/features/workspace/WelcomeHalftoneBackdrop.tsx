import React, { useEffect, useRef } from 'react';
import type { ResolvedTheme } from '../../state/appearance/themeStorage';
import {
  bayerThreshold8x8,
  calibrateAccentForTheme,
  computeScrambleRipple,
  createRandomWaveSeed,
  DEFAULT_WAVE_SEED,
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
const FRAME_INTERVAL_MS = 32;
const SCRAMBLE_DURATION_SEC = 1.55;
const DESKTOP_SIDEBAR_PAD_PX = 64;

const VERT_SHADER = `
  attribute vec2 a_pos;
  void main() {
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;

const FRAG_SHADER = `
  precision highp float;

  uniform vec2 u_resolution;
  uniform float u_dpr;
  uniform float u_time;
  uniform vec3 u_color;
  uniform vec3 u_prevColor;
  uniform float u_isLight;
  uniform float u_centerOffsetX;
  uniform vec3 u_prevSeed;
  uniform vec3 u_nextSeed;
  uniform float u_scramble;
  uniform float u_frontRadius;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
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
      p = rot * p * 2.03 + vec2(17.1, 31.7);
      amp *= 0.5;
    }
    return v;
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

  float evalRibbon(vec2 basePos, vec3 seed, float t) {
    float c = cos(seed.z);
    float s = sin(seed.z);
    vec2 p = vec2(basePos.x * c - basePos.y * s, basePos.x * s + basePos.y * c) + seed.xy;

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
    return smoothstep(0.48, 0.92, 0.58 * bandA + 0.46 * bandB) * 0.78;
  }

  void main() {
    float cellPx = ${CELL_SIZE_CSS_PX.toFixed(1)} * u_dpr;
    vec2 cellCoord = floor(gl_FragCoord.xy / cellPx);
    vec2 cellCenter = (cellCoord + 0.5) * cellPx;
    vec2 cellLocal = fract(gl_FragCoord.xy / cellPx) - 0.5;

    float minDim = max(min(u_resolution.x, u_resolution.y), 1.0);
    vec2 aspectPos = vec2(
      (cellCenter.x - 0.5 * u_resolution.x) / minDim,
      (0.5 * u_resolution.y - cellCenter.y) / minDim
    );

    vec2 baseP = aspectPos * 2.85;
    float t = u_time * 0.055;

    float centerDist = length(aspectPos - vec2(u_centerOffsetX, -0.02));
    float aheadFactor = 0.0;
    float scrambleBand = 0.0;

    if (u_scramble > 0.001) {
      aheadFactor = smoothstep(u_frontRadius - 0.28, u_frontRadius + 0.08, centerDist);
      float delta = (centerDist - u_frontRadius) / 0.17;
      scrambleBand = exp(-(delta * delta)) * u_scramble;
    }

    float density = 0.0;
    if (aheadFactor < 0.999) {
      density = evalRibbon(baseP, u_nextSeed, t);
    }
    if (aheadFactor > 0.001) {
      float oldDensity = evalRibbon(baseP, u_prevSeed, t);
      density = mix(density, oldDensity, aheadFactor);
    }

    vec2 calmDelta = vec2(
      (aspectPos.x - u_centerOffsetX) * 1.1,
      (aspectPos.y + 0.02) * 1.32
    );
    float calmDist = length(calmDelta);
    float centerCalm = 0.22 + 0.78 * smoothstep(0.18, 0.62, calmDist);
    density *= centerCalm;

    float threshold = bayer8(cellCoord);
    if (scrambleBand > 0.005) {
      float tick = floor(u_time * 14.0);
      float cellNoise = hash21(cellCoord + vec2(tick * 1.37, tick * 2.91));
      float jitter = hash21(cellCoord * 1.7 + vec2(tick * 0.83, tick * 1.61));
      density = mix(density, cellNoise * 0.84, scrambleBand * 0.72);
      density = clamp(density + scrambleBand * 0.34, 0.0, 0.88);
      threshold = mix(threshold, jitter, scrambleBand * 0.7);
    }

    float lit = step(threshold, density);
    float dotMask = 1.0 - smoothstep(0.36, 0.52, length(cellLocal));
    float mask = lit * dotMask;

    if (mask <= 0.001) {
      gl_FragColor = vec4(0.0);
      return;
    }

    vec3 activeColor = mix(u_color, u_prevColor, aheadFactor);
    float highlight = max(
      smoothstep(0.56, 0.84, density),
      scrambleBand * 0.85
    );
    vec3 dotColor = mix(
      activeColor,
      vec3(1.0),
      (u_isLight > 0.5 ? 0.16 : 0.28) * highlight
    );
    float alpha = (u_isLight > 0.5 ? 0.72 : 0.84) * mask;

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

function colorsClose(a: RgbColor, b: RgbColor, tolerance = 0.6): boolean {
  return (
    Math.abs(a.r - b.r) < tolerance &&
    Math.abs(a.g - b.g) < tolerance &&
    Math.abs(a.b - b.b) < tolerance
  );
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

  const stepPx = 4;
  const cols = Math.max(1, Math.ceil(width / stepPx));
  const rows = Math.max(1, Math.ceil(height / stepPx));
  if (canvas.width !== cols || canvas.height !== rows) {
    canvas.width = cols;
    canvas.height = rows;
  }

  const image = ctx.createImageData(cols, rows);
  const data = image.data;
  const minDim = Math.max(Math.min(cols, rows), 1);
  const aspectX = cols / minDim;
  const aspectY = rows / minDim;
  const centerOffsetX =
    width >= 1024 ? (DESKTOP_SIDEBAR_PAD_PX * 0.5 / width) * aspectX : 0;
  const alphaByte = theme === 'light' ? 184 : 208;
  const tick = Math.floor(timeSec * 14);

  let offset = 0;
  for (let y = 0; y < rows; y += 1) {
    const ny = 0.5 + (y / rows - 0.5) * aspectY;
    for (let x = 0; x < cols; x += 1) {
      const nx = 0.5 + (x / cols - 0.5) * aspectX;
      const dist = Math.hypot(nx - (0.5 + centerOffsetX), ny - 0.48);
      const { rippleIntensity, aheadFactor } = computeScrambleRipple(
        scrambleProgress,
        dist
      );

      let density =
        aheadFactor < 0.999
          ? evaluateDitherRibbonField(nx, ny, timeSec, true, centerOffsetX, seed)
          : 0;
      if (aheadFactor > 0.001) {
        const oldDensity = evaluateDitherRibbonField(
          nx,
          ny,
          timeSec,
          true,
          centerOffsetX,
          prevSeed
        );
        density = density * (1 - aheadFactor) + oldDensity * aheadFactor;
      }

      let threshold = bayerThreshold8x8(x, y);
      if (rippleIntensity > 0.01) {
        const hash =
          Math.abs(Math.sin(x * 12.9898 + y * 78.233 + tick * 1.37) * 43758.5453) % 1;
        density = Math.min(0.88, density + rippleIntensity * 0.34);
        threshold = threshold * (1 - rippleIntensity * 0.7) + hash * (rippleIntensity * 0.7);
      }

      if (density > threshold) {
        const blended = lerpRgb(rgb, prevRgb, aheadFactor);
        data[offset] = Math.round(blended.r);
        data[offset + 1] = Math.round(blended.g);
        data[offset + 2] = Math.round(blended.b);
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
  const targetRgbRef = useRef<RgbColor>(initialRgb);
  const currentRgbRef = useRef<RgbColor>(initialRgb);
  const prevRgbRef = useRef<RgbColor>(initialRgb);
  const prevSeedRef = useRef<WaveSeed>(DEFAULT_WAVE_SEED);
  const nextSeedRef = useRef<WaveSeed>(DEFAULT_WAVE_SEED);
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
    });

    let program: WebGLProgram | null = null;
    let vs: WebGLShader | null = null;
    let fs: WebGLShader | null = null;
    let quadBuf: WebGLBuffer | null = null;
    let uResolution: WebGLUniformLocation | null = null;
    let uDpr: WebGLUniformLocation | null = null;
    let uTime: WebGLUniformLocation | null = null;
    let uColor: WebGLUniformLocation | null = null;
    let uPrevColor: WebGLUniformLocation | null = null;
    let uIsLight: WebGLUniformLocation | null = null;
    let uCenterOffsetX: WebGLUniformLocation | null = null;
    let uPrevSeed: WebGLUniformLocation | null = null;
    let uNextSeed: WebGLUniformLocation | null = null;
    let uScramble: WebGLUniformLocation | null = null;
    let uFrontRadius: WebGLUniformLocation | null = null;
    let useWebGl = false;

    if (gl) {
      vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SHADER);
      fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SHADER);
      program = gl.createProgram();
      if (vs && fs && program) {
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
          gl.useProgram(program);
          quadBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
          gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
            gl.STATIC_DRAW
          );
          const aPos = gl.getAttribLocation(program, 'a_pos');
          gl.enableVertexAttribArray(aPos);
          gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

          uResolution = gl.getUniformLocation(program, 'u_resolution');
          uDpr = gl.getUniformLocation(program, 'u_dpr');
          uTime = gl.getUniformLocation(program, 'u_time');
          uColor = gl.getUniformLocation(program, 'u_color');
          uPrevColor = gl.getUniformLocation(program, 'u_prevColor');
          uIsLight = gl.getUniformLocation(program, 'u_isLight');
          uCenterOffsetX = gl.getUniformLocation(program, 'u_centerOffsetX');
          uPrevSeed = gl.getUniformLocation(program, 'u_prevSeed');
          uNextSeed = gl.getUniformLocation(program, 'u_nextSeed');
          uScramble = gl.getUniformLocation(program, 'u_scramble');
          uFrontRadius = gl.getUniformLocation(program, 'u_frontRadius');
          useWebGl = true;
        }
      }
    }

    const motionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reducedMotion = motionQuery?.matches ?? false;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId: number | null = null;
    let lastTimestamp = performance.now();
    let elapsedSec = 0;

    const syncCanvasSize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(rect.width, 1);
      height = Math.max(rect.height, 1);
      dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);

      if (!useWebGl) return;

      const pixelW = Math.round(width * dpr);
      const pixelH = Math.round(height * dpr);
      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }
    };

    const drawFrame = (timeSec: number) => {
      if (width <= 0 || height <= 0) return;
      const curRgb = currentRgbRef.current;
      const prevRgb = prevRgbRef.current;
      const curTheme = themeRef.current;
      const progress = reducedMotion ? 1 : scrambleProgressRef.current;
      const { rippleIntensity } = computeScrambleRipple(progress, progress * 1.65 - 0.1);
      const scrambleWeight = progress < 1 ? rippleIntensity : 0;
      const frontRadius = progress * 1.65 - 0.1;

      if (useWebGl && gl && program) {
        const minDim = Math.max(Math.min(width, height), 1);
        const centerOffsetX =
          width >= 1024 ? (DESKTOP_SIDEBAR_PAD_PX * 0.5) / minDim : 0;
        const prevSeed = prevSeedRef.current;
        const nextSeed = nextSeedRef.current;

        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(uResolution, canvas.width, canvas.height);
        gl.uniform1f(uDpr, dpr);
        gl.uniform1f(uTime, timeSec);
        gl.uniform3f(
          uColor,
          curRgb.r / 255,
          curRgb.g / 255,
          curRgb.b / 255
        );
        gl.uniform3f(
          uPrevColor,
          prevRgb.r / 255,
          prevRgb.g / 255,
          prevRgb.b / 255
        );
        gl.uniform1f(uIsLight, curTheme === 'light' ? 1.0 : 0.0);
        gl.uniform1f(uCenterOffsetX, centerOffsetX);
        gl.uniform3f(uPrevSeed, prevSeed.offsetX, prevSeed.offsetY, prevSeed.angle);
        gl.uniform3f(uNextSeed, nextSeed.offsetX, nextSeed.offsetY, nextSeed.angle);
        gl.uniform1f(uScramble, scrambleWeight);
        gl.uniform1f(uFrontRadius, frontRadius);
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

    const step = (now: number) => {
      rafId = null;
      const elapsedSinceDraw = now - lastTimestamp;
      const isScrambling = !reducedMotion && scrambleProgressRef.current < 1;
      const needsColorSettle = !colorsClose(
        currentRgbRef.current,
        targetRgbRef.current
      );

      if (!isScrambling && !needsColorSettle && elapsedSinceDraw < FRAME_INTERVAL_MS) {
        if (!reducedMotion && !document.hidden) {
          rafId = window.requestAnimationFrame(step);
        }
        return;
      }

      const dtSec = Math.min(Math.max(elapsedSinceDraw / 1000, 0), 0.08);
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
      if ((!reducedMotion || stillSettling || stillScrambling) && !document.hidden) {
        rafId = window.requestAnimationFrame(step);
      } else if (!stillSettling) {
        currentRgbRef.current = targetRgbRef.current;
        drawFrame(elapsedSec);
      }
    };

    const startLoop = () => {
      if (document.hidden || rafId !== null) return;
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
      document.removeEventListener('visibilitychange', handleVisibility);
      motionQuery?.removeEventListener('change', handleMotionChange);
      if (gl) {
        if (quadBuf) gl.deleteBuffer(quadBuf);
        if (program) gl.deleteProgram(program);
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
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
