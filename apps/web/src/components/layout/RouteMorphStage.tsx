import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { animate, useReducedMotion, type AnimationPlaybackControls } from 'framer-motion';
import {
  captureMorphRect,
  MORPH_SAFETY_RELEASE_MS,
  SPRING_MORPH,
  type MorphRect,
} from '../../lib/motion';

export interface RouteMorphRequest {
  id: number;
  targetKey: string;
  fromRect: MorphRect;
}

interface RouteMorphStageProps {
  morphRequest: RouteMorphRequest | null;
  stageRef: React.RefObject<HTMLDivElement | null>;
  onRelease: (requestId: number) => void;
  children: React.ReactNode;
}

function applyFrameRect(element: HTMLElement, rect: MorphRect): void {
  element.style.position = 'fixed';
  element.style.zIndex = '60';
  element.style.left = `${rect.left}px`;
  element.style.top = `${rect.top}px`;
  element.style.width = `${rect.width}px`;
  element.style.height = `${rect.height}px`;
  element.style.borderRadius = `${rect.borderRadius}px`;
  element.style.margin = '0';
}

function clearFrameRect(element: HTMLElement): void {
  element.style.position = '';
  element.style.zIndex = '';
  element.style.left = '';
  element.style.top = '';
  element.style.width = '';
  element.style.height = '';
  element.style.borderRadius = '';
  element.style.margin = '';
}

/**
 * Hosts the live destination page for a route change. When a click supplies an
 * origin rect, the real page itself becomes a fixed opaque `.route-morph-frame`
 * that expands with real CSS width/height (so flex/grid children reflow
 * responsively), then releases back into document flow without remounting.
 */
export const RouteMorphStage: React.FC<RouteMorphStageProps> = ({
  morphRequest,
  stageRef,
  onRelease,
  children,
}) => {
  const initialRequestRef = useRef(morphRequest);
  const request = initialRequestRef.current;
  const prefersReducedMotion = useReducedMotion();
  const shouldMorph = Boolean(request && !prefersReducedMotion);
  const [morphing, setMorphing] = useState(shouldMorph);
  const [settled, setSettled] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<AnimationPlaybackControls | null>(null);
  const releasedRef = useRef(false);
  const unmountedRef = useRef(false);

  const releaseMorph = useCallback(() => {
    if (!request || releasedRef.current || unmountedRef.current) return;
    releasedRef.current = true;
    animationRef.current?.stop();
    animationRef.current = null;
    const frame = frameRef.current;
    if (frame) {
      clearFrameRect(frame);
      const mainWindow = frame.closest<HTMLElement>('.me2-main-window');
      if (mainWindow?.dataset.routeMorphing === 'true') {
        delete mainWindow.dataset.routeMorphing;
      }
    }
    setMorphing(false);
    setSettled(true);
    onRelease(request.id);
  }, [onRelease, request]);

  useLayoutEffect(() => {
    if (!request || !shouldMorph) return;
    const frame = frameRef.current;
    const stage = stageRef.current;
    if (!frame || !stage) {
      releaseMorph();
      return;
    }

    unmountedRef.current = false;
    releasedRef.current = false;
    const mainWindow = frame.closest<HTMLElement>('.me2-main-window');
    if (mainWindow) {
      mainWindow.dataset.routeMorphing = 'true';
    }

    const fromRect = request.fromRect;
    applyFrameRect(frame, fromRect);

    const toRect = captureMorphRect(stage, 0);
    const controls = animate(
      frame,
      {
        left: [fromRect.left, toRect.left],
        top: [fromRect.top, toRect.top],
        width: [fromRect.width, toRect.width],
        height: [fromRect.height, toRect.height],
        borderRadius: [fromRect.borderRadius, toRect.borderRadius],
      },
      SPRING_MORPH
    );
    animationRef.current = controls;

    const safetyTimer = window.setTimeout(releaseMorph, MORPH_SAFETY_RELEASE_MS);
    controls.finished
      .then(() => {
        window.clearTimeout(safetyTimer);
        releaseMorph();
      })
      .catch(() => {
        // Stopped by cleanup (unmount or StrictMode re-run); nothing to release.
      });

    return () => {
      window.clearTimeout(safetyTimer);
      controls.stop();
      animationRef.current = null;
      if (mainWindow?.dataset.routeMorphing === 'true') {
        delete mainWindow.dataset.routeMorphing;
      }
    };
  }, [releaseMorph, request, shouldMorph, stageRef]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  useEffect(() => {
    if (request && prefersReducedMotion) {
      onRelease(request.id);
    }
  }, [onRelease, prefersReducedMotion, request]);

  const frameClasses = [
    'me2-view-frame flex min-w-0 flex-1 flex-col overflow-hidden',
    morphing ? 'route-morph-frame route-morph-frame--flush' : '',
    !request ? 'me2-animate-view' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={frameRef}
      className={frameClasses}
      data-route-morph-frame={morphing ? 'true' : undefined}
      data-route-morph-settled={settled ? 'true' : undefined}
    >
      {children}
    </div>
  );
};
