import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';

interface TypewriterTextProps {
  text: string;
  className?: string;
  /** Total reveal window in milliseconds; short strings finish faster. */
  durationMs?: number;
  caret?: boolean;
}

/**
 * Reveals short transient labels (status notes, activity text) character by
 * character with a spring-pulsing caret. Long strings reveal in chunks so the
 * effect never delays reading. Reduced motion shows the full text instantly.
 */
export const TypewriterText: React.FC<TypewriterTextProps> = ({
  text,
  className = '',
  durationMs = 420,
  caret = true,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [visibleCount, setVisibleCount] = useState(
    prefersReducedMotion ? text.length : 0
  );
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    if (prefersReducedMotion || !text) {
      setVisibleCount(text.length);
      return;
    }

    const startedAt = performance.now();
    const step = Math.max(1, Math.ceil(text.length / Math.max(1, Math.round(durationMs / 16))));

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / durationMs);
      setVisibleCount(Math.min(text.length, Math.ceil(text.length * progress)));
      if (progress < 1) {
        frameRef.current = requestAnimationFrame(tick);
      }
    };

    setVisibleCount(Math.min(step, text.length));
    frameRef.current = requestAnimationFrame(tick);

    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
  }, [text, durationMs, prefersReducedMotion]);

  const shown = prefersReducedMotion ? text : text.slice(0, visibleCount);
  const isComplete = visibleCount >= text.length || prefersReducedMotion;

  return (
    <span className={className}>
      <span aria-hidden="true">{shown}</span>
      {caret && !isComplete && (
        <span className="me2-type-caret" aria-hidden="true" />
      )}
      <span className="sr-only">{text}</span>
    </span>
  );
};
