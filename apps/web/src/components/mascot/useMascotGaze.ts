import { useEffect, useRef, type RefObject } from 'react';
import type { MascotEyeStyle } from '../../types/agent';
import { computeCursorGaze } from './mascotGazeMath.ts';
import { projectMascotEyes } from './mascotSphereEyes';

interface MascotGazeOptions {
  eyes: MascotEyeStyle;
  motionEnabled: boolean;
  followCursor: boolean;
  reactToKeys: boolean;
  avatarRef: RefObject<SVGSVGElement | null>;
  eyePathRefs: RefObject<Array<SVGPathElement | null>>;
  mouthRef?: RefObject<SVGPathElement | null>;
  reactionRef: RefObject<SVGGElement | null>;
  fallbackGazeX: number;
  fallbackGazeY: number;
}

const CURSOR_SMOOTH_TAU = 0.065;
const WANDER_SMOOTH_TAU = 0.16;
const KEY_ENERGY_DECAY = 8;
const GAZE_SETTLE_DISTANCE = 0.008;
const REACTION_ENERGY_FLOOR = 0.004;

const IGNORED_KEYS = new Set([
  'Shift',
  'Control',
  'Alt',
  'Meta',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'Tab',
  'Escape',
  'ContextMenu',
  'Dead',
  'Process',
  'Unidentified',
]);

const formatTransformNumber = (value: number) =>
  Math.round(value * 100) / 100;

/**
 * Drives mascot eye paths imperatively with a single rAF loop. Random gaze
 * comes from `fallbackGaze`, cursor tracking overrides it while the pointer is
 * inside the window, and keystrokes add decaying bounce energy.
 */
export function useMascotGaze({
  eyes,
  motionEnabled,
  followCursor,
  reactToKeys,
  avatarRef,
  eyePathRefs,
  mouthRef,
  reactionRef,
  fallbackGazeX,
  fallbackGazeY,
}: MascotGazeOptions) {
  const gazeRef = useRef({ x: 0, y: 0 });
  const fallbackRef = useRef({ x: fallbackGazeX, y: fallbackGazeY });
  const pointerRef = useRef({ active: false, x: 0, y: 0 });
  const energyRef = useRef(0);
  const avatarRectRef = useRef<DOMRect | null>(null);
  const wakeRef = useRef<() => void>(() => {});

  useEffect(() => {
    fallbackRef.current = { x: fallbackGazeX, y: fallbackGazeY };
    wakeRef.current();
  }, [fallbackGazeX, fallbackGazeY]);

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const avatar = avatarRef.current;
    let rafId = 0;
    let lastFrameTime = 0;
    let drawnX = Number.NaN;
    let drawnY = Number.NaN;

    const setReactionTransform = (value: string) => {
      const node = reactionRef.current;
      if (node && node.style.transform !== value) {
        node.style.transform = value;
      }
    };

    const drawGaze = (gazeX: number, gazeY: number) => {
      if (gazeX === drawnX && gazeY === drawnY) return;
      drawnX = gazeX;
      drawnY = gazeY;
      const projected = projectMascotEyes(eyes, gazeX, gazeY);
      eyePathRefs.current.forEach((node, index) => {
        if (node) node.setAttribute('d', projected[index]?.d ?? '');
      });
      const mouth = mouthRef?.current;
      if (mouth) {
        const mouthX = gazeX * 0.36;
        const mouthY = gazeY * 0.22;
        const mouthRotate = gazeX * 0.34;
        mouth.style.transform = `translate(${formatTransformNumber(mouthX)}px, ${formatTransformNumber(mouthY)}px) rotate(${formatTransformNumber(mouthRotate)}deg)`;
      }
    };

    const stopLoop = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      lastFrameTime = 0;
    };

    const applyRestState = () => {
      stopLoop();
      gazeRef.current = { x: 0, y: 0 };
      pointerRef.current.active = false;
      energyRef.current = 0;
      drawnX = Number.NaN;
      drawnY = Number.NaN;
      drawGaze(0, 0);
      setReactionTransform('');
    };

    if (!motionEnabled) {
      wakeRef.current = () => {};
      applyRestState();
      return;
    }

    function wake() {
      if (reducedMotion.matches || rafId) return;
      rafId = requestAnimationFrame(tick);
    }

    function tick(now: number) {
      rafId = 0;
      const dt = lastFrameTime
        ? Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000))
        : 1 / 60;
      lastFrameTime = now;

      const pointer = pointerRef.current;
      let targetX = fallbackRef.current.x;
      let targetY = fallbackRef.current.y;
      let usingCursor = false;

      if (followCursor && pointer.active && avatar) {
        const rect = avatarRectRef.current ?? avatar.getBoundingClientRect();
        avatarRectRef.current = rect;
        const cursorGaze = computeCursorGaze(rect, pointer.x, pointer.y);
        if (cursorGaze) {
          targetX = cursorGaze.x;
          targetY = cursorGaze.y;
          usingCursor = true;
        }
      } else {
        avatarRectRef.current = null;
      }

      const gaze = gazeRef.current;
      const tau = usingCursor ? CURSOR_SMOOTH_TAU : WANDER_SMOOTH_TAU;
      const alpha = 1 - Math.exp(-dt / tau);
      gaze.x += (targetX - gaze.x) * alpha;
      gaze.y += (targetY - gaze.y) * alpha;

      const settled =
        Math.abs(targetX - gaze.x) < GAZE_SETTLE_DISTANCE &&
        Math.abs(targetY - gaze.y) < GAZE_SETTLE_DISTANCE;
      if (settled) {
        gaze.x = targetX;
        gaze.y = targetY;
      }
      drawGaze(gaze.x, gaze.y);

      const currentEnergy = energyRef.current;
      const nextEnergy =
        currentEnergy > REACTION_ENERGY_FLOOR
          ? currentEnergy * Math.exp(-dt * KEY_ENERGY_DECAY)
          : 0;
      energyRef.current = nextEnergy;

      const sway = usingCursor ? gaze.x * 0.14 : 0;
      const wiggle =
        nextEnergy > 0 ? Math.sin(now * 0.045) * nextEnergy * 1.1 : 0;
      let transform = '';
      if (sway !== 0 || wiggle !== 0) {
        transform += `rotate(${formatTransformNumber(sway + wiggle)}deg)`;
      }
      if (nextEnergy > 0) {
        const lift = -3.4 * nextEnergy;
        const scaleX = 1 + nextEnergy * 0.028;
        const scaleY = 1 + nextEnergy * 0.018;
        transform += ` translateY(${formatTransformNumber(lift)}px) scale(${formatTransformNumber(scaleX)}, ${formatTransformNumber(scaleY)})`;
      }
      setReactionTransform(transform);

      if (!settled || nextEnergy > REACTION_ENERGY_FLOOR) {
        wake();
      } else {
        lastFrameTime = 0;
      }
    }

    wakeRef.current = wake;

    const cleanups: Array<() => void> = [];

    if (followCursor) {
      const handlePointerMove = (event: PointerEvent) => {
        if (event.pointerType === 'touch' || reducedMotion.matches) return;
        const pointer = pointerRef.current;
        if (
          pointer.active &&
          pointer.x === event.clientX &&
          pointer.y === event.clientY
        ) {
          return;
        }
        pointer.active = true;
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        avatarRectRef.current = null;
        wake();
      };
      const handlePointerOut = (event: PointerEvent) => {
        if (event.relatedTarget !== null) return;
        pointerRef.current.active = false;
        wake();
      };
      const handleWindowBlur = () => {
        pointerRef.current.active = false;
        wake();
      };
      const invalidateRect = () => {
        avatarRectRef.current = null;
        wake();
      };

      window.addEventListener('pointermove', handlePointerMove, { passive: true });
      window.addEventListener('pointerout', handlePointerOut, { passive: true });
      window.addEventListener('blur', handleWindowBlur);
      window.addEventListener('scroll', invalidateRect, {
        passive: true,
        capture: true,
      });
      window.addEventListener('resize', invalidateRect, { passive: true });
      cleanups.push(() => {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerout', handlePointerOut);
        window.removeEventListener('blur', handleWindowBlur);
        window.removeEventListener('scroll', invalidateRect, {
          capture: true,
        });
        window.removeEventListener('resize', invalidateRect);
      });

      if (avatar && typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(invalidateRect);
        observer.observe(avatar);
        cleanups.push(() => observer.disconnect());
      }
    }

    if (reactToKeys) {
      const handleKeyDown = (event: KeyboardEvent) => {
        if (reducedMotion.matches) return;
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        if (IGNORED_KEYS.has(event.key) || /^F\d+$/.test(event.key)) return;
        const baseBoost =
          event.key === 'Enter' ? 1.15 : event.key === ' ' ? 0.78 : 0.62;
        const boost = event.repeat ? baseBoost * 0.5 : baseBoost;
        energyRef.current = Math.min(1.3, energyRef.current + boost);
        wake();
      };
      window.addEventListener('keydown', handleKeyDown, { passive: true });
      cleanups.push(() =>
        window.removeEventListener('keydown', handleKeyDown),
      );
    }

    const handleMotionPreference = () => {
      if (reducedMotion.matches) {
        applyRestState();
      } else {
        wake();
      }
    };
    reducedMotion.addEventListener('change', handleMotionPreference);

    if (reducedMotion.matches) {
      applyRestState();
    } else {
      wake();
    }

    return () => {
      stopLoop();
      wakeRef.current = () => {};
      reducedMotion.removeEventListener('change', handleMotionPreference);
      cleanups.forEach((cleanup) => cleanup());
    };
  }, [
    avatarRef,
    eyePathRefs,
    mouthRef,
    eyes,
    followCursor,
    motionEnabled,
    reactToKeys,
    reactionRef,
  ]);
}
