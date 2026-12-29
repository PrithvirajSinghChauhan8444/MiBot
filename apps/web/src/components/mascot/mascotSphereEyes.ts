import type { MascotEyeStyle } from '../../types/agent';
import { EYE_SHAPE_SOURCES, type EyeShapeSource, type Vec2 } from './mascotEyeShapes.ts';

export interface MascotEyePath {
  key: string;
  d: string;
}

type Vec3 = { x: number; y: number; z: number };

/**
 * Virtual head sphere in mascot viewBox units. Eyes are anchored on this
 * sphere at their rest positions and projected orthographically, matching
 * the Grok Bot avatar approach rather than transforming flat shapes.
 */
const FACE_CENTER_X = 80;
const FACE_CENTER_Y = 76;
const FACE_RADIUS = 38;

const WORLD_UP: Vec3 = { x: 0, y: 1, z: 0 };

interface PreparedShape {
  key: string;
  closed: boolean;
  base: Vec3;
  right: Vec3;
  up: Vec3;
  points: Vec2[];
}

const add3 = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.x + b.x,
  y: a.y + b.y,
  z: a.z + b.z,
});

const scale3 = (v: Vec3, s: number): Vec3 => ({
  x: v.x * s,
  y: v.y * s,
  z: v.z * s,
});

const cross3 = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});

const normalize3 = (v: Vec3): Vec3 => {
  const length = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / length, y: v.y / length, z: v.z / length };
};

function prepareShape(source: EyeShapeSource): PreparedShape {
  const nx = (source.anchor[0] - FACE_CENTER_X) / FACE_RADIUS;
  const ny = (FACE_CENTER_Y - source.anchor[1]) / FACE_RADIUS;
  const nz = Math.sqrt(Math.max(0.0001, 1 - nx * nx - ny * ny));
  const base = normalize3({ x: nx, y: ny, z: nz });
  const right = normalize3(cross3(WORLD_UP, base));
  const up = normalize3(cross3(base, right));
  return {
    key: source.key,
    closed: source.closed,
    base,
    right,
    up,
    points: source.points,
  };
}

const PREPARED_EYES = Object.fromEntries(
  Object.entries(EYE_SHAPE_SOURCES).map(([style, shapes]) => [
    style,
    shapes.map(prepareShape),
  ]),
) as Record<MascotEyeStyle, PreparedShape[]>;

function mapToSphere(shape: PreparedShape, localX: number, localY: number): Vec3 {
  const thetaX = localX / FACE_RADIUS;
  const thetaY = -localY / FACE_RADIUS;
  const angle = Math.hypot(thetaX, thetaY);
  if (angle < 1e-6) return shape.base;

  const tangent = add3(
    scale3(shape.right, thetaX),
    scale3(shape.up, thetaY),
  );
  const sinc = Math.sin(angle) / angle;
  return add3(
    scale3(shape.base, Math.cos(angle)),
    scale3(tangent, sinc),
  );
}

function rotateHead(point: Vec3, yaw: number, pitch: number): Vec3 {
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);

  const y = point.y * cosPitch - point.z * sinPitch;
  const z = point.y * sinPitch + point.z * cosPitch;
  return {
    x: point.x * cosYaw + z * sinYaw,
    y,
    z: -point.x * sinYaw + z * cosYaw,
  };
}

function horizonIntersection(from: Vec3, to: Vec3): Vec3 {
  const t = from.z / (from.z - to.z);
  const x = from.x + (to.x - from.x) * t;
  const y = from.y + (to.y - from.y) * t;
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length, z: 0 };
}

function clipClosedToFront(points: Vec3[]): Vec3[] {
  const clipped: Vec3[] = [];
  for (let i = 0; i < points.length; i++) {
    const current = points[i];
    const next = points[(i + 1) % points.length];
    const currentFront = current.z > 0;
    const nextFront = next.z > 0;
    if (currentFront) clipped.push(current);
    if (currentFront !== nextFront) {
      clipped.push(horizonIntersection(current, next));
    }
  }
  return clipped;
}

function clipOpenToFront(points: Vec3[]): Vec3[][] {
  const runs: Vec3[][] = [];
  let run: Vec3[] = [];
  for (let i = 0; i < points.length; i++) {
    const current = points[i];
    const previous = points[i - 1];
    if (i === 0) {
      if (current.z > 0) run = [current];
      continue;
    }
    const previousFront = previous.z > 0;
    const currentFront = current.z > 0;
    if (previousFront && currentFront) {
      run.push(current);
    } else if (previousFront && !currentFront) {
      run.push(horizonIntersection(previous, current));
      if (run.length > 1) runs.push(run);
      run = [];
    } else if (!previousFront && currentFront) {
      run = [horizonIntersection(previous, current), current];
    }
  }
  if (run.length > 1) runs.push(run);
  return runs;
}

const formatCoord = (value: number) => Math.round(value * 100) / 100;

function toScreenPath(points: Vec3[], closed: boolean): string {
  if (points.length < (closed ? 3 : 2)) return '';
  let d = '';
  points.forEach((point, index) => {
    const x = formatCoord(FACE_CENTER_X + point.x * FACE_RADIUS);
    const y = formatCoord(FACE_CENTER_Y - point.y * FACE_RADIUS);
    d += `${index === 0 ? 'M' : 'L'}${x} ${y}`;
  });
  return closed ? `${d}Z` : d;
}

function projectShape(shape: PreparedShape, yaw: number, pitch: number): string {
  const projected = shape.points.map(([localX, localY]) =>
    rotateHead(mapToSphere(shape, localX, localY), yaw, pitch),
  );

  if (shape.closed) {
    const clipped = clipClosedToFront(projected);
    return toScreenPath(clipped, true);
  }

  return clipOpenToFront(projected)
    .map((run) => toScreenPath(run, false))
    .join('');
}

/**
 * Projects every eye shape for a gaze offset (in mascot viewBox pixels)
 * onto the virtual face sphere and returns SVG path data.
 */
export function projectMascotEyes(
  style: MascotEyeStyle,
  gazeX: number,
  gazeY: number,
): MascotEyePath[] {
  const prepared = PREPARED_EYES[style] ?? PREPARED_EYES.pill;
  const yaw = gazeX / FACE_RADIUS;
  const pitch = gazeY / FACE_RADIUS;
  return prepared.map((shape) => ({
    key: shape.key,
    d: projectShape(shape, yaw, pitch),
  }));
}
