import React, { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import { useWorkspace } from '../../state/WorkspaceContext';

interface AsciiAvatarRingProps {
  className?: string;
  chars?: number;
  accent?: string;
}

const ASCII_RAMP = '.:-=+*#%@';

export const AsciiAvatarRing: React.FC<AsciiAvatarRingProps> = ({
  className = '',
  accent,
}) => {
  const { voice } = useWorkspace();
  const prefersReducedMotion = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { status, liveMode, levelsRef } = voice;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let color = 'rgb(56, 189, 248)';
    let raf = 0;
    let lastDraw = 0;
    let smoothLevel = 0;
    const prefersReduced = Boolean(prefersReducedMotion);

    const readColor = () => {
      const computed = window.getComputedStyle(canvas).color;
      if (computed) color = computed;
    };

    const draw = (timeMs: number) => {
      if (width <= 0 || height <= 0) return;
      const cx = width / 2;
      const cy = height / 2;
      const outer = (Math.min(width, height) / 2) * 0.98;
      const inner = outer * 0.67;
      const fontSize = Math.max(8.5, Math.min(14, outer * 0.16));
      const rowStep = fontSize * 0.82;
      const thickness = outer - inner;
      const rowCount = Math.max(2, Math.round(thickness / rowStep));

      ctx.clearRect(0, 0, width, height);
      ctx.font = `700 ${fontSize}px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;

      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const raw = levelsRef.current;
      const active =
        status === 'listening' ||
        status === 'speaking' ||
        status === 'transcribing' ||
        status === 'thinking' ||
        status === 'connecting' ||
        liveMode;

      let targetLevel = 0.08 + 0.03 * Math.sin(now / 800);
      let speed = 0.0009;
      if (status === 'listening' || status === 'transcribing') {
        const fresh = now - raw.inputAt < 240 && raw.input > 0.005;
        targetLevel = fresh ? raw.input : 0.18 + 0.06 * Math.sin(now / 360);
        speed = 0.0028;
      } else if (status === 'speaking') {
        const fresh = now - raw.outputAt < 220 && raw.output > 0.005;
        targetLevel = fresh
          ? raw.output
          : 0.36 + 0.14 * Math.sin(now / 140) + 0.05 * Math.sin(now / 73);
        speed = 0.004;
      } else if (status === 'thinking' || status === 'connecting') {
        targetLevel = 0.28 + 0.12 * Math.sin(now / 260);
        speed = 0.0022;
      } else if (liveMode) {
        targetLevel = 0.18 + 0.06 * Math.sin(now / 420);
        speed = 0.0017;
      }
      smoothLevel += (targetLevel - smoothLevel) * (prefersReduced ? 1 : 0.22);
      const level = smoothLevel;

      if (prefersReduced) {
        ctx.globalAlpha = 0.82;
        for (let row = 0; row < rowCount; row += 1) {
          const t = rowCount === 1 ? 0.5 : row / (rowCount - 1);
          const radius = inner + t * thickness;
          const cols = Math.max(14, Math.floor((2 * Math.PI * radius) / (fontSize * 0.54)));
          for (let col = 0; col < cols; col += 1) {
            const angle = (col / cols) * Math.PI * 2;
            const field = 0.5 + 0.5 * Math.sin(angle * 5 + t * 4);
            const index = Math.max(
              1,
              Math.min(
                ASCII_RAMP.length - 1,
                Math.round((0.3 + field * 0.55) * (ASCII_RAMP.length - 1))
              )
            );
            ctx.globalAlpha = 0.4 + field * 0.45;
            ctx.fillText(
              ASCII_RAMP[index] ?? '.',
              cx + Math.cos(angle) * radius,
              cy + Math.sin(angle) * radius
            );
          }
        }
        ctx.globalAlpha = 1;
        return;
      }

      for (let row = 0; row < rowCount; row += 1) {
        const t = rowCount === 1 ? 0.5 : row / (rowCount - 1);
        const radius = inner + t * thickness;
        const cols = Math.max(14, Math.floor((2 * Math.PI * radius) / (fontSize * 0.54)));
        const swirl = timeMs * speed * 0.45 * (0.55 + t * 0.8);
        const sweepAngle = timeMs * speed * 0.9 * (active ? 1.4 : 1);

        for (let col = 0; col < cols; col += 1) {
          const baseAngle = (col / cols) * Math.PI * 2;
          const angle = baseAngle - swirl;
          const x = cx + Math.cos(angle) * radius;
          const y = cy + Math.sin(angle) * radius;

          const waveA = Math.sin(
            baseAngle * 5 + radius * 0.11 - timeMs * speed + t * 2.4
          );
          const waveB = Math.sin(
            baseAngle * 9 - radius * 0.17 + timeMs * speed * 0.72 + 1.9
          );
          const waveC = Math.sin(
            baseAngle * 3 + radius * 0.07 + timeMs * speed * 0.45 + t * 5.1
          );
          const field =
            0.28 +
            0.46 * (0.5 + 0.5 * waveA) * (0.55 + 0.45 * (0.5 + 0.5 * waveB)) +
            0.18 * (0.5 + 0.5 * waveC);
          const sweep = Math.pow(
            Math.max(0, Math.cos(baseAngle - sweepAngle)),
            4
          );
          const intensity = Math.max(
            0.08,
            Math.min(1, field * (0.78 + level * 0.5) + sweep * (0.13 + level * 0.28))
          );
          const rampIndex = Math.min(
            ASCII_RAMP.length - 1,
            Math.floor(intensity * ASCII_RAMP.length)
          );
          const glyph = ASCII_RAMP[rampIndex] ?? '.';
          ctx.globalAlpha = 0.24 + intensity * 0.76;
          ctx.fillText(glyph, x, y);
        }
      }
      ctx.globalAlpha = 1;
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      readColor();
      if (prefersReduced) {
        draw(0);
      }
    };

    resize();
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => resize())
        : null;
    resizeObserver?.observe(canvas);
    const themeObserver =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            readColor();
            if (prefersReduced) draw(0);
          })
        : null;
    themeObserver?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'class', 'style'],
    });

    if (prefersReduced) {
      draw(0);
      return () => {
        resizeObserver?.disconnect();
        themeObserver?.disconnect();
      };
    }

    const frameInterval = 1000 / 30;
    const loop = (time: number) => {
      if (time - lastDraw >= frameInterval) {
        lastDraw = time;
        draw(time);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver?.disconnect();
      themeObserver?.disconnect();
    };
  }, [status, liveMode, levelsRef, prefersReducedMotion, accent]);

  const style = accent
    ? ({ '--ring-accent': accent } as React.CSSProperties)
    : undefined;

  return (
    <div
      className={`me2-ascii-ring${
        status !== 'idle' || liveMode ? ' me2-ascii-ring--active' : ''
      } ${className}`}
      aria-hidden="true"
      style={style}
    >
      <canvas ref={canvasRef} className="me2-ascii-ring__canvas" />
    </div>
  );
};
