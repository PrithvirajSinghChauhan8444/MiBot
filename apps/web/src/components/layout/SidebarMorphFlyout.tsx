import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  computeFlyoutMorphGeometry,
  FLYOUT_SPECS,
  type FlyoutKind,
  type FlyoutMorphGeometry,
} from './sidebarMorphGeometry';

interface SidebarMorphFlyoutProps {
  flyoutKind: FlyoutKind;
  flyoutState: 'open' | 'closing';
  direction: -1 | 0 | 1;
  asideRef: React.RefObject<HTMLElement | null>;
  anchorElement: HTMLElement | null;
  shellRef: React.RefObject<HTMLDivElement | null>;
  onPointerEnter: (event: React.PointerEvent<HTMLDivElement>) => void;
  onPointerLeave: (event: React.PointerEvent<HTMLDivElement>) => void;
  children: React.ReactNode;
}

const SURFACE_BORDER_PX = 2;

const SHELL_SPRING = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 32,
  mass: 0.8,
};

export const SidebarMorphFlyout: React.FC<SidebarMorphFlyoutProps> = ({
  flyoutKind,
  flyoutState,
  direction,
  asideRef,
  anchorElement,
  shellRef,
  onPointerEnter,
  onPointerLeave,
  children,
}) => {
  const sizerRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useReducedMotion();
  const [geometry, setGeometry] = useState<FlyoutMorphGeometry | null>(null);

  const measure = useCallback(() => {
    const aside = asideRef.current;
    const sizer = sizerRef.current;
    if (!aside || !anchorElement || !sizer) return;

    const asideRect = aside.getBoundingClientRect();
    const anchorRect = anchorElement.getBoundingClientRect();
    const contentHeight = sizer.offsetHeight + SURFACE_BORDER_PX;

    const next = computeFlyoutMorphGeometry({
      kind: flyoutKind,
      asideTop: asideRect.top,
      asideHeight: asideRect.height,
      anchorRect: {
        top: anchorRect.top,
        bottom: anchorRect.bottom,
        height: anchorRect.height,
      },
      contentHeight,
    });

    setGeometry((prev) => {
      if (
        prev &&
        prev.shellY === next.shellY &&
        prev.shellWidth === next.shellWidth &&
        prev.shellHeight === next.shellHeight &&
        prev.borderRadius === next.borderRadius
      ) {
        return prev;
      }
      return next;
    });
  }, [asideRef, anchorElement, flyoutKind]);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useEffect(() => {
    const sizer = sizerRef.current;
    const aside = asideRef.current;
    if (!sizer || !aside) return;

    const observer = new ResizeObserver(() => {
      measure();
    });
    observer.observe(sizer);
    observer.observe(aside);
    window.addEventListener('resize', measure);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [asideRef, flyoutKind, measure]);

  const spec = FLYOUT_SPECS[flyoutKind];
  const isClosing = flyoutState === 'closing';

  const targetWidth = geometry?.shellWidth ?? spec.width;
  const targetHeight = geometry?.shellHeight ?? 120;
  const targetY = geometry?.shellY ?? 46;
  const targetRadius = geometry?.borderRadius ?? spec.radius;
  const collapsedWidth = Math.max(48, Math.round(targetWidth * 0.42));

  const shellTransition = prefersReducedMotion
    ? { duration: 0 }
    : isClosing
    ? { duration: 0.18, ease: [0.4, 0, 0.2, 1] as const }
    : SHELL_SPRING;

  return (
    <motion.div
      ref={shellRef}
      className="me2-sidebar__morph-shell"
      data-kind={flyoutKind}
      data-state={flyoutState}
      initial={
        geometry
          ? {
              x: -10,
              y: targetY,
              width: collapsedWidth,
              height: targetHeight,
              borderRadius: targetRadius,
              opacity: 0,
            }
          : { opacity: 0 }
      }
      animate={
        geometry
          ? isClosing
            ? {
                x: -10,
                y: targetY,
                width: collapsedWidth,
                height: targetHeight,
                borderRadius: targetRadius,
                opacity: 0,
              }
            : {
                x: 0,
                y: targetY,
                width: targetWidth,
                height: targetHeight,
                borderRadius: targetRadius,
                opacity: 1,
              }
          : { opacity: 0 }
      }
      transition={shellTransition}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      <div className="me2-sidebar__morph-inner">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={flyoutKind}
            ref={sizerRef}
            className="me2-sidebar__morph-content"
            style={{ width: `${spec.width - 1}px` }}
            initial={
              prefersReducedMotion
                ? { opacity: 1 }
                : {
                    opacity: 0,
                    y: direction * 12,
                    filter: 'blur(2px)',
                  }
            }
            animate={{
              opacity: 1,
              y: 0,
              filter: 'blur(0px)',
            }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : {
                    opacity: 0,
                    y: direction * -8,
                    filter: 'blur(2px)',
                  }
            }
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
            }
          >
            {children}
          </motion.div>
        </AnimatePresence>
      </div>
    </motion.div>
  );
};
