import React, { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { springOrInstant, SPRING_SNAPPY } from '../../lib/motion';
import type {
  VoiceControllerStatus,
  VoiceLevelState,
} from '../../state/voice/useVoiceController';

interface VoiceActivityPillProps {
  status: VoiceControllerStatus;
  liveMode: boolean;
  levelsRef: { current: VoiceLevelState };
}

const BAR_HEIGHTS = [9, 15, 22, 18, 24, 14, 8];
const BAR_SHAPES = [0.55, 0.8, 1, 0.75, 0.95, 0.65, 0.45];

function statusLabel(status: VoiceControllerStatus, liveMode: boolean): string {
  switch (status) {
    case 'connecting':
      return 'Connecting…';
    case 'listening':
      return liveMode ? 'Hearing you…' : 'Listening…';
    case 'transcribing':
      return 'Transcribing…';
    case 'thinking':
      return 'Thinking…';
    case 'speaking':
      return 'Speaking…';
    default:
      return liveMode ? 'Live' : '';
  }
}

export const VoiceActivityPill: React.FC<VoiceActivityPillProps> = ({
  status,
  liveMode,
  levelsRef,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const barRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const label = statusLabel(status, liveMode);

  useEffect(() => {
    const bars = barRefs.current.filter(
      (bar): bar is HTMLSpanElement => Boolean(bar)
    );
    if (bars.length === 0) return;

    if (prefersReducedMotion) {
      const staticLevel =
        status === 'speaking' || status === 'listening'
          ? 0.62
          : status === 'thinking' || status === 'connecting'
            ? 0.42
            : 0.25;
      bars.forEach((bar, index) => {
        const shape = BAR_SHAPES[index] ?? 0.5;
        bar.style.transform = `scaleY(${(staticLevel * shape).toFixed(2)})`;
        bar.style.opacity = '0.85';
      });
      return;
    }

    const smoothed = bars.map(() => 0.18);
    let raf = 0;
    const loop = (time: number) => {
      const raw = levelsRef.current;
      const now =
        typeof performance !== 'undefined' ? performance.now() : Date.now();
      const active =
        status === 'listening' ||
        status === 'transcribing' ||
        status === 'speaking' ||
        status === 'thinking' ||
        status === 'connecting' ||
        liveMode;
      let level = 0;

      if (status === 'listening' || status === 'transcribing') {
        const fresh = now - raw.inputAt < 240 && raw.input > 0.005;
        level = fresh ? raw.input : 0.12 + 0.04 * Math.sin(time / 360);
      } else if (status === 'speaking') {
        const fresh = now - raw.outputAt < 220 && raw.output > 0.005;
        level = fresh
          ? raw.output
          : 0.34 + 0.14 * Math.sin(time / 140) + 0.06 * Math.sin(time / 73);
      } else if (status === 'thinking' || status === 'connecting') {
        level = 0.24 + 0.1 * Math.sin(time / 300);
      } else if (liveMode) {
        level = 0.12 + 0.04 * Math.sin(time / 420);
      }

      bars.forEach((bar, index) => {
        const wave = 0.48 + 0.52 * Math.abs(Math.sin(time / 210 + index * 0.82));
        const edgeShape = index === 0 || index === bars.length - 1 ? 0.68 : 1;
        const target = active
          ? Math.max(0.08, Math.min(1, level * wave * edgeShape))
          : 0.08;
        smoothed[index] +=
          (target - smoothed[index]) * (status === 'listening' ? 0.28 : 0.24);
        bar.style.transform = `scaleY(${smoothed[index].toFixed(3)})`;
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status, liveMode, levelsRef, prefersReducedMotion]);

  return (
    <motion.div
      className={`me2-voice-pill me2-voice-pill--${status}${
        liveMode ? ' me2-voice-pill--live' : ''
      }`}
      role="status"
      aria-live="polite"
      aria-label={label}
      initial={
        prefersReducedMotion
          ? { opacity: 0 }
          : { opacity: 0, scale: 0.86, y: 6 }
      }
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={
        prefersReducedMotion
          ? { opacity: 0 }
          : { opacity: 0, scale: 0.88, y: 4 }
      }
      transition={springOrInstant(prefersReducedMotion, SPRING_SNAPPY)}
      style={{ transformOrigin: 'right center' }}
    >
      <span className="me2-voice-pill__orb" aria-hidden="true" />
      <span className="me2-voice-bars" aria-hidden="true">
        {BAR_HEIGHTS.map((height, index) => (
          <span
            key={index}
            ref={(node) => {
              barRefs.current[index] = node;
            }}
            className="me2-voice-bars__bar"
            style={{ height: `${height}px` }}
          />
        ))}
      </span>
      <span className="me2-voice-pill__label">{label}</span>
    </motion.div>
  );
};
