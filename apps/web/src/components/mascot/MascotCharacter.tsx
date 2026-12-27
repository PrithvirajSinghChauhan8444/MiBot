import React, { useEffect, useState } from 'react';
import type { MascotBodyShape, MascotEyeStyle } from '../../types/agent';
import { MASCOT_COLORS, MASCOT_VARIANTS } from './mascotPresets';
import './mascot-character.css';

export type MascotVariant = MascotBodyShape;
export type { MascotEyeStyle };
export { MASCOT_COLORS, MASCOT_VARIANTS };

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
  eyesX: 0,
  eyesY: 0,
  limbsX: 0,
  limbsY: 0,
  limbsRotation: 0,
  leftHandX: 0,
  leftHandY: 0,
  leftHandRotation: 0,
  rightHandX: 0,
  rightHandY: 0,
  rightHandRotation: 0,
  leftFootY: 0,
  rightFootY: 0,
  bodyY: 0,
  bodyScaleX: 1,
  bodyScaleY: 1,
};

const randomBetween = (min: number, max: number) =>
  min + Math.random() * (max - min);

const BODY_PATHS: Record<MascotBodyShape, React.ReactNode> = {
  circle: (
    <path
      className="me2-mascot__shell"
      d="M81 27c17 0 34 8 42 24 9 17 5 42-4 56-10 14-31 19-49 15-18-4-34-16-38-34-4-17 1-37 14-49 9-9 22-13 35-12Z"
    />
  ),
  rectangle: (
    <path
      className="me2-mascot__shell"
      d="M61 31c15-3 35 2 49 11 11 7 14 18 13 34-1 19 0 35-13 43-12 8-34 5-50 3-17-2-26-11-27-28-1-18 2-40 8-51 4-7 11-10 20-12Z"
    />
  ),
  pill: (
    <path
      className="me2-mascot__shell"
      d="M80 25c18-1 31 8 37 24 5 12 3 27 4 42 1 18-7 31-22 35-15 5-36 1-48-9-12-10-11-25-10-42 1-15 1-30 10-40 7-7 17-10 29-10Z"
    />
  ),
  wedge: (
    <path
      className="me2-mascot__shell"
      d="M80 28c7 0 12 6 17 13l31 42c7 10 5 21-3 29-10 10-26 10-43 10-18 0-37 1-47-10-8-9-7-19 0-29l29-41c5-8 10-14 16-14Z"
    />
  ),
  hex: (
    <path
      className="me2-mascot__shell"
      d="M52 45c8-12 20-13 30-9 10-9 26-5 32 5 15-2 23 7 21 20 10 9 7 23-2 30 3 15-9 25-22 24-9 12-23 12-33 4-14 7-29 1-32-12-14-2-21-14-15-27-9-12-3-27 9-35-1-8 4-15 12-17Z"
    />
  ),
  pebble: (
    <path
      className="me2-mascot__shell"
      d="M78 36c21-2 43 7 49 26 6 18 1 42-13 53-14 11-39 10-58 6-18-4-29-18-28-38 1-18 10-35 25-42 8-4 16-5 25-5Z"
    />
  ),
  cloud: (
    <path
      className="me2-mascot__shell"
      d="M55 41c7-11 22-14 33-7 9-9 25-6 31 6 12 2 18 14 13 26 8 10 5 27-7 35-4 13-18 20-32 17-9 7-23 6-31-2-15 3-28-7-28-22-9-10-8-26 2-35-1-10 8-19 19-18Z"
    />
  ),
  sprout: (
    <path
      className="me2-mascot__shell"
      d="M78 33c-3-11-14-15-21-10-4 3-2 10 7 13-18 6-30 22-30 43 0 23 16 41 44 43 27 2 47-14 48-38 1-22-12-40-31-47 9-2 14-9 10-14-5-5-17-2-23 9-1 1-3 2-4 1Z"
    />
  ),
  droplet: (
    <path
      className="me2-mascot__shell"
      d="M80 22c10 0 18 13 27 27 12 19 20 34 15 51-5 18-23 26-43 25-20-1-37-11-41-29-4-17 5-33 17-50 9-13 16-24 25-24Z"
    />
  ),
  cat: (
    <path
      className="me2-mascot__shell"
      d="M42 30c6-4 14 2 20 11 11-4 25-4 36 0 6-9 14-15 20-11 6 4 6 16 4 27 6 10 8 24 4 38-5 18-22 28-46 28-24 0-41-10-46-28-4-14-2-28 4-38-2-11-2-23 4-27Z"
    />
  ),
  star: (
    <path
      className="me2-mascot__shell"
      d="M80 23c8 0 12 13 18 19 7 5 22 4 26 12 4 8-6 18-7 27-1 8 8 20 3 27-6 8-20 4-28 8-8 3-13 12-21 10-8-2-11-12-19-16-8-4-22-1-25-9-3-9 8-19 8-28 0-8-9-19-4-26 5-8 20-4 27-10 7-6 13-14 22-14Z"
    />
  ),
  twin: (
    <path
      className="me2-mascot__shell"
      d="M80 28c19 0 34 11 35 27 0 8-3 14-6 19 10 7 16 17 15 29-2 16-18 23-44 23s-42-7-44-23c-1-12 5-22 15-29-3-5-6-11-6-19 1-16 16-27 35-27Z"
    />
  ),
};

function renderMascotEyes(style: MascotEyeStyle): React.ReactNode {
  switch (style) {
    case 'dot':
      return (
        <>
          <circle className="me2-mascot__eye" cx="63" cy="73" r="6.5" />
          <circle className="me2-mascot__eye" cx="97" cy="73" r="6.5" />
        </>
      );
    case 'wide':
      return (
        <>
          <ellipse className="me2-mascot__eye" cx="63" cy="73" rx="8" ry="11.5" />
          <ellipse className="me2-mascot__eye" cx="97" cy="73" rx="8" ry="11.5" />
        </>
      );
    case 'squint':
      return (
        <>
          <path
            className="me2-mascot__eye me2-mascot__eye--stroke"
            d="M55 75c3.5-6.5 11.5-6.5 15 0"
          />
          <path
            className="me2-mascot__eye me2-mascot__eye--stroke"
            d="M90 75c3.5-6.5 11.5-6.5 15 0"
          />
        </>
      );
    case 'star':
      return (
        <>
          <path
            className="me2-mascot__eye"
            d="M63 63l2.6 6.8 6.9 2.7-6.9 2.7L63 82l-2.6-6.8-6.9-2.7 6.9-2.7Z"
          />
          <path
            className="me2-mascot__eye"
            d="M97 63l2.6 6.8 6.9 2.7-6.9 2.7L97 82l-2.6-6.8-6.9-2.7 6.9-2.7Z"
          />
        </>
      );
    case 'visor':
      return (
        <rect
          className="me2-mascot__eye"
          x="52"
          y="67"
          width="56"
          height="13"
          rx="6.5"
        />
      );
    case 'calm':
      return (
        <>
          <path className="me2-mascot__eye" d="M55 72a8 8 0 0 0 16 0Z" />
          <path className="me2-mascot__eye" d="M89 72a8 8 0 0 0 16 0Z" />
        </>
      );
    case 'pill':
    default:
      return (
        <>
          <rect className="me2-mascot__eye" x="58" y="63" width="10" height="21" rx="5" />
          <rect className="me2-mascot__eye" x="92" y="63" width="10" height="21" rx="5" />
        </>
      );
  }
}

interface MascotCharacterProps {
  variant?: MascotVariant;
  color?: string;
  eyes?: MascotEyeStyle;
  className?: string;
  motionEnabled?: boolean;
  isActive?: boolean;
  alt?: string;
}

export function MascotShapeGlyph({
  variant = 'circle',
  className = '',
}: {
  variant?: MascotVariant;
  className?: string;
}) {
  return (
    <svg
      className={`block overflow-visible ${className}`}
      viewBox="24 20 112 110"
      aria-hidden="true"
    >
      {BODY_PATHS[variant] ?? BODY_PATHS.circle}
    </svg>
  );
}

export function MascotEyeGlyph({
  eyes = 'pill',
  className = '',
}: {
  eyes?: MascotEyeStyle;
  className?: string;
}) {
  return (
    <svg
      className={`me2-eye-glyph block overflow-visible ${className}`}
      viewBox="46 56 68 34"
      aria-hidden="true"
    >
      {renderMascotEyes(eyes)}
    </svg>
  );
}

export function MascotCharacter({
  variant = 'circle',
  color = MASCOT_COLORS[variant],
  eyes = 'pill',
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
        bodyScaleX: isActive ? randomBetween(0.97, 1.04) : 1,
        bodyScaleY: isActive ? randomBetween(0.96, 1.04) : 1,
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

  const shellNode = BODY_PATHS[variant] ?? BODY_PATHS.circle;

  return (
    <svg
      className={`me2-mascot ${className}`}
      viewBox="14 18 132 133"
      role={alt ? 'img' : undefined}
      aria-label={alt}
      aria-hidden={alt ? undefined : true}
    >
      <ellipse className="me2-mascot__shadow" cx="80" cy="145" rx="35" ry="5" />
      <g
        className="me2-mascot__limbs"
        style={{
          color,
          transform: `translate(${pose.limbsX}px, ${pose.limbsY}px) rotate(${pose.limbsRotation}deg)`,
        }}
      >
        <rect
          className="me2-mascot__hand"
          x="22"
          y="86"
          width="11"
          height="14"
          rx="5.5"
          style={{
            transform: `translate(${pose.leftHandX}px, ${pose.leftHandY}px) rotate(${pose.leftHandRotation}deg)`,
          }}
        />
        <rect
          className="me2-mascot__hand"
          x="127"
          y="86"
          width="11"
          height="14"
          rx="5.5"
          style={{
            transform: `translate(${pose.rightHandX}px, ${pose.rightHandY}px) rotate(${pose.rightHandRotation}deg)`,
          }}
        />
        <ellipse
          className="me2-mascot__foot"
          cx="63"
          cy="135"
          rx="10"
          ry="5"
          style={{ transform: `translateY(${pose.leftFootY}px)` }}
        />
        <ellipse
          className="me2-mascot__foot"
          cx="97"
          cy="135"
          rx="10"
          ry="5"
          style={{ transform: `translateY(${pose.rightFootY}px)` }}
        />
      </g>
      <g
        className="me2-mascot__body"
        style={{
          color,
          transform: `translateY(${pose.bodyY}px) scale(${pose.bodyScaleX}, ${pose.bodyScaleY})`,
        }}
      >
        {shellNode}
        <g
          className="me2-mascot__eyes"
          style={{ transform: `translate(${pose.eyesX}px, ${pose.eyesY}px)` }}
        >
          {renderMascotEyes(eyes)}
        </g>
        <path className="me2-mascot__smile" d="M73 96c4 5 10 5 14 0" />
      </g>
    </svg>
  );
}
