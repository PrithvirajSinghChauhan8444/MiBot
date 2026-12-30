import React, { useEffect, useRef, type CSSProperties } from 'react';
import { useReducedMotion } from 'framer-motion';
import { useWorkspace } from '../../state/WorkspaceContext';

interface VoiceBlobHaloProps {
  className?: string;
  accent?: string;
}

/**
 * Glassy circular blob behind an agent avatar. It breathes gently at rest and
 * scales/brightens with live microphone or speech output levels.
 */
export const VoiceBlobHalo: React.FC<VoiceBlobHaloProps> = ({
  className = '',
  accent,
}) => {
  const { voice } = useWorkspace();
  const prefersReducedMotion = useReducedMotion();
  const blobRef = useRef<HTMLDivElement | null>(null);
  const energyRef = useRef(0);
  const { status, liveMode, levelsRef } = voice;
  const active = status !== 'idle' || liveMode;

  useEffect(() => {
    const el = blobRef.current;
    if (!el) return;
    let raf = 0;
    const reduced = Boolean(prefersReducedMotion);

    const applyLevel = (level: number) => {
      const clamped = Math.max(0, Math.min(1, level));
      el.style.setProperty('--voice-level', clamped.toFixed(3));
      el.style.setProperty('--voice-scale', (1 + clamped * 0.16).toFixed(3));
    };

    const readTarget = (now: number): number => {
      const raw = levelsRef.current;
      if (status === 'listening' || status === 'transcribing') {
        const fresh = now - raw.inputAt < 240 && raw.input > 0.005;
        return fresh ? raw.input : 0.16 + 0.06 * Math.sin(now / 360);
      }
      if (status === 'speaking') {
        const fresh = now - raw.outputAt < 220 && raw.output > 0.005;
        return fresh
          ? raw.output
          : 0.36 + 0.14 * Math.sin(now / 140) + 0.05 * Math.sin(now / 73);
      }
      if (status === 'thinking' || status === 'connecting') {
        return 0.24 + 0.1 * Math.sin(now / 260);
      }
      if (liveMode) {
        return 0.14 + 0.05 * Math.sin(now / 420);
      }
      return 0.05 + 0.02 * Math.sin(now / 1100);
    };

    const update = () => {
      const now =
        typeof performance !== 'undefined' ? performance.now() : Date.now();
      const target = readTarget(now);
      energyRef.current += (target - energyRef.current) * (reduced ? 1 : 0.18);
      applyLevel(energyRef.current);
    };

    update();
    if (reduced) return;

    const tick = () => {
      update();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [status, liveMode, levelsRef, prefersReducedMotion]);

  return (
    <>
      <svg
        width="0"
        height="0"
        aria-hidden="true"
        style={{ position: 'absolute', pointerEvents: 'none' }}
      >
        <defs>
          <filter
            id="me2-voice-blob-lens"
            x="-20%"
            y="-20%"
            width="140%"
            height="140%"
            colorInterpolationFilters="sRGB"
          >
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.012 0.016"
              numOctaves="2"
              seed="7"
              result="noise"
            />
            <feGaussianBlur in="noise" stdDeviation="1.2" result="soft" />
            <feDisplacementMap
              in="SourceGraphic"
              in2="soft"
              scale="16"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </defs>
      </svg>
      <div
        ref={blobRef}
        aria-hidden="true"
        data-voice-status={status}
        style={accent ? ({ '--blob-accent': accent } as CSSProperties) : undefined}
        className={`me2-voice-blob${active ? ' me2-voice-blob--active' : ''}${
          className ? ` ${className}` : ''
        }`}
      />
    </>
  );
};
