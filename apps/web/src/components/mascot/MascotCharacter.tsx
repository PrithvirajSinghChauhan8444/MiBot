import React, { useEffect, useState } from 'react';
import type { HelperId } from '../../types/agent';
import './mascot-character.css';

export type MascotVariant = 'circle' | 'rectangle' | 'pill' | 'wedge' | 'hex';

export const MASCOT_VARIANTS: Record<HelperId, MascotVariant> = {
  auto: 'circle',
  productivity: 'rectangle',
  research: 'pill',
  browser: 'wedge',
  system: 'hex',
  memory: 'circle',
  curiosity: 'wedge',
  github: 'rectangle',
  config: 'hex',
  summarizer: 'pill',
};

export const MASCOT_COLORS: Record<MascotVariant, string> = {
  circle: '#D98218',
  rectangle: '#009E88',
  pill: '#4169D8',
  wedge: '#D95442',
  hex: '#83B51A',
};

type MotionPose = {
  eyesX: number;
  eyesY: number;
  limbsX: number;
  limbsY: number;
  limbsRotation: number;
  leftHandX: number;
  leftHandY: number;
  leftHandRotation: number;
  rightHandX: number;
  rightHandY: number;
  rightHandRotation: number;
  leftFootY: number;
  rightFootY: number;
  bodyY: number;
  bodyScaleX: number;
  bodyScaleY: number;
};

const REST_POSE: MotionPose = {
  eyesX: 0, eyesY: 0, limbsX: 0, limbsY: 0, limbsRotation: 0,
  leftHandX: 0, leftHandY: 0, leftHandRotation: 0, rightHandX: 0,
  rightHandY: 0, rightHandRotation: 0, leftFootY: 0, rightFootY: 0,
  bodyY: 0, bodyScaleX: 1, bodyScaleY: 1,
};

const randomBetween = (min: number, max: number) => min + Math.random() * (max - min);

interface MascotCharacterProps {
  variant?: MascotVariant;
  color?: string;
  className?: string;
  motionEnabled?: boolean;
  isActive?: boolean;
  alt?: string;
}

export function MascotCharacter({
  variant = 'circle',
  color = MASCOT_COLORS[variant],
  className = '',
  motionEnabled = false,
  isActive = false,
  alt,
}: MascotCharacterProps) {
  const [pose, setPose] = useState(REST_POSE);

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!motionEnabled || reducedMotion.matches) {
      setPose(REST_POSE);
      return;
    }

    let timeoutId = 0;
    const pickPose = () => {
      setPose({
        eyesX: randomBetween(-9, 9),
        eyesY: randomBetween(-7, 7),
        limbsX: randomBetween(-2, 2),
        limbsY: randomBetween(-3, 2),
        limbsRotation: randomBetween(-3, 3),
        leftHandX: randomBetween(-3, 3),
        leftHandY: randomBetween(-4, 3),
        leftHandRotation: randomBetween(-18, 18),
        rightHandX: randomBetween(-3, 3),
        rightHandY: randomBetween(-4, 3),
        rightHandRotation: randomBetween(-18, 18),
        leftFootY: randomBetween(-3, 3),
        rightFootY: randomBetween(-3, 3),
        bodyY: isActive ? randomBetween(-11, 1) : 0,
        bodyScaleX: isActive ? randomBetween(.97, 1.04) : 1,
        bodyScaleY: isActive ? randomBetween(.96, 1.04) : 1,
      });
      timeoutId = window.setTimeout(pickPose, randomBetween(550, 1250));
    };
    timeoutId = window.setTimeout(pickPose, randomBetween(250, 900));

    const handleMotionPreference = () => {
      window.clearTimeout(timeoutId);
      setPose(REST_POSE);
      if (!reducedMotion.matches) timeoutId = window.setTimeout(pickPose, 250);
    };
    reducedMotion.addEventListener('change', handleMotionPreference);

    return () => {
      window.clearTimeout(timeoutId);
      reducedMotion.removeEventListener('change', handleMotionPreference);
    };
  }, [isActive, motionEnabled]);

  const bodies: Record<MascotVariant, React.ReactNode> = {
    circle: <path className="me2-mascot__shell" d="M81 27c17 0 34 8 42 24 9 17 5 42-4 56-10 14-31 19-49 15-18-4-34-16-38-34-4-17 1-37 14-49 9-9 22-13 35-12Z" />,
    rectangle: <path className="me2-mascot__shell" d="M61 31c15-3 35 2 49 11 11 7 14 18 13 34-1 19 0 35-13 43-12 8-34 5-50 3-17-2-26-11-27-28-1-18 2-40 8-51 4-7 11-10 20-12Z" />,
    pill: <path className="me2-mascot__shell" d="M80 25c18-1 31 8 37 24 5 12 3 27 4 42 1 18-7 31-22 35-15 5-36 1-48-9-12-10-11-25-10-42 1-15 1-30 10-40 7-7 17-10 29-10Z" />,
    wedge: <path className="me2-mascot__shell" d="M80 28c7 0 12 6 17 13l31 42c7 10 5 21-3 29-10 10-26 10-43 10-18 0-37 1-47-10-8-9-7-19 0-29l29-41c5-8 10-14 16-14Z" />,
    hex: <path className="me2-mascot__shell" d="M52 45c8-12 20-13 30-9 10-9 26-5 32 5 15-2 23 7 21 20 10 9 7 23-2 30 3 15-9 25-22 24-9 12-23 12-33 4-14 7-29 1-32-12-14-2-21-14-15-27-9-12-3-27 9-35-1-8 4-15 12-17Z" />,
  };

  return (
    <svg
      className={`me2-mascot ${className}`}
      viewBox="14 18 132 133"
      role={alt ? 'img' : undefined}
      aria-label={alt}
      aria-hidden={alt ? undefined : true}
    >
      <ellipse className="me2-mascot__shadow" cx="80" cy="145" rx="35" ry="5" />
      <g className="me2-mascot__limbs" style={{
        color,
        transform: `translate(${pose.limbsX}px, ${pose.limbsY}px) rotate(${pose.limbsRotation}deg)`,
      }}>
        <rect className="me2-mascot__hand" x="22" y="86" width="11" height="14" rx="5.5" style={{ transform: `translate(${pose.leftHandX}px, ${pose.leftHandY}px) rotate(${pose.leftHandRotation}deg)` }} />
        <rect className="me2-mascot__hand" x="127" y="86" width="11" height="14" rx="5.5" style={{ transform: `translate(${pose.rightHandX}px, ${pose.rightHandY}px) rotate(${pose.rightHandRotation}deg)` }} />
        <ellipse className="me2-mascot__foot" cx="63" cy="135" rx="10" ry="5" style={{ transform: `translateY(${pose.leftFootY}px)` }} />
        <ellipse className="me2-mascot__foot" cx="97" cy="135" rx="10" ry="5" style={{ transform: `translateY(${pose.rightFootY}px)` }} />
      </g>
      <g className="me2-mascot__body" style={{
        color,
        transform: `translateY(${pose.bodyY}px) scale(${pose.bodyScaleX}, ${pose.bodyScaleY})`,
      }}>
        {bodies[variant]}
        <g className="me2-mascot__eyes" style={{ transform: `translate(${pose.eyesX}px, ${pose.eyesY}px)` }}>
          <rect className="me2-mascot__eye" x="58" y="63" width="10" height="21" rx="5" />
          <rect className="me2-mascot__eye" x="92" y="63" width="10" height="21" rx="5" />
        </g>
        <path className="me2-mascot__smile" d="M73 96c4 5 10 5 14 0" />
      </g>
    </svg>
  );
}
