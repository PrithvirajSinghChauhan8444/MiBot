import type { MascotEyeStyle } from '../../types/agent';

export type Vec2 = readonly [number, number];

export interface EyeShapeSource {
  key: string;
  anchor: Vec2;
  points: Vec2[];
  closed: boolean;
}

function verticalCapsule(
  halfWidth: number,
  halfHeight: number,
  capSegments = 8,
): Vec2[] {
  const radius = halfWidth;
  const capCenterY = halfHeight - radius;
  const points: Vec2[] = [];
  for (let i = 0; i <= capSegments; i++) {
    const angle = Math.PI + (Math.PI * i) / capSegments;
    points.push([Math.cos(angle) * radius, -capCenterY + Math.sin(angle) * radius]);
  }
  for (let i = 0; i <= capSegments; i++) {
    const angle = (Math.PI * i) / capSegments;
    points.push([Math.cos(angle) * radius, capCenterY + Math.sin(angle) * radius]);
  }
  return points;
}

function ellipsePoints(rx: number, ry: number, segments = 28): Vec2[] {
  const points: Vec2[] = [];
  for (let i = 0; i < segments; i++) {
    const angle = (Math.PI * 2 * i) / segments;
    points.push([Math.cos(angle) * rx, Math.sin(angle) * ry]);
  }
  return points;
}

function sampleCubic(
  p0: Vec2,
  p1: Vec2,
  p2: Vec2,
  p3: Vec2,
  segments = 14,
): Vec2[] {
  const points: Vec2[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const mt = 1 - t;
    const x =
      mt * mt * mt * p0[0] +
      3 * mt * mt * t * p1[0] +
      3 * mt * t * t * p2[0] +
      t * t * t * p3[0];
    const y =
      mt * mt * mt * p0[1] +
      3 * mt * mt * t * p1[1] +
      3 * mt * t * t * p2[1] +
      t * t * t * p3[1];
    points.push([x, y]);
  }
  return points;
}

function subdividePolygon(vertices: Vec2[], perEdge = 3): Vec2[] {
  const points: Vec2[] = [];
  for (let i = 0; i < vertices.length; i++) {
    const from = vertices[i];
    const to = vertices[(i + 1) % vertices.length];
    for (let step = 0; step < perEdge; step++) {
      const t = step / perEdge;
      points.push([
        from[0] + (to[0] - from[0]) * t,
        from[1] + (to[1] - from[1]) * t,
      ]);
    }
  }
  return points;
}

function offsetFrom(anchor: Vec2, points: Vec2[]): Vec2[] {
  return points.map(([x, y]) => [x - anchor[0], y - anchor[1]] as Vec2);
}

function strokeOutline(
  centerline: Vec2[],
  halfWidth: number,
  capSegments = 8,
): Vec2[] {
  const count = centerline.length;
  const normals: Vec2[] = [];
  for (let i = 0; i < count; i++) {
    const previous = centerline[Math.max(0, i - 1)];
    const next = centerline[Math.min(count - 1, i + 1)];
    const tx = next[0] - previous[0];
    const ty = next[1] - previous[1];
    const length = Math.hypot(tx, ty) || 1;
    normals.push([-ty / length, tx / length]);
  }

  const outline: Vec2[] = [];
  for (let i = 0; i < count; i++) {
    outline.push([
      centerline[i][0] + normals[i][0] * halfWidth,
      centerline[i][1] + normals[i][1] * halfWidth,
    ]);
  }

  const end = centerline[count - 1];
  const endAngle = Math.atan2(normals[count - 1][1], normals[count - 1][0]);
  for (let i = 1; i < capSegments; i++) {
    const angle = endAngle - (Math.PI * i) / capSegments;
    outline.push([
      end[0] + Math.cos(angle) * halfWidth,
      end[1] + Math.sin(angle) * halfWidth,
    ]);
  }

  for (let i = count - 1; i >= 0; i--) {
    outline.push([
      centerline[i][0] - normals[i][0] * halfWidth,
      centerline[i][1] - normals[i][1] * halfWidth,
    ]);
  }

  const start = centerline[0];
  const startAngle =
    Math.atan2(normals[0][1], normals[0][0]) + Math.PI;
  for (let i = 1; i < capSegments; i++) {
    const angle = startAngle - (Math.PI * i) / capSegments;
    outline.push([
      start[0] + Math.cos(angle) * halfWidth,
      start[1] + Math.sin(angle) * halfWidth,
    ]);
  }
  return outline;
}

function calmEyePoints(): Vec2[] {
  const radius = 8;
  const arcSegments = 16;
  const points: Vec2[] = [];
  for (let i = 0; i <= arcSegments; i++) {
    const angle = Math.PI * (1 - i / arcSegments);
    points.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
  }
  for (let i = 1; i < arcSegments; i++) {
    points.push([radius - (radius * 2 * i) / arcSegments, 0]);
  }
  return points;
}

function squintEyePoints(origin: Vec2, anchor: Vec2): Vec2[] {
  const centerline = sampleCubic(
    origin,
    [origin[0] + 3.5, origin[1] - 6.5],
    [origin[0] + 11.5, origin[1] - 6.5],
    [origin[0] + 15, origin[1]],
  );
  return offsetFrom(anchor, strokeOutline(centerline, 1.7));
}

const PILL_CAPSULE = verticalCapsule(5, 10.5);
const VISOR_CAPSULE = verticalCapsule(6.5, 28).map(
  ([x, y]) => [-y, x] as Vec2,
);
const DOT_CIRCLE = ellipsePoints(6.5, 6.5, 24);
const WIDE_ELLIPSE = ellipsePoints(8, 11.5, 28);
const STAR_POLYGON = subdividePolygon(
  [
    [0, -9.5],
    [2.6, -2.7],
    [9.5, 0],
    [2.6, 2.7],
    [0, 9.5],
    [-2.6, 2.7],
    [-9.5, 0],
    [-2.6, -2.7],
  ],
  3,
);
const CALM_EYE = calmEyePoints();

function buildShapeSources(): Record<MascotEyeStyle, EyeShapeSource[]> {
  const pillLeft: Vec2 = [63, 73.5];
  const pillRight: Vec2 = [97, 73.5];
  const dotLeft: Vec2 = [63, 73];
  const dotRight: Vec2 = [97, 73];
  const wideLeft: Vec2 = [63, 73];
  const wideRight: Vec2 = [97, 73];
  const squintLeft: Vec2 = [62.5, 73];
  const squintRight: Vec2 = [97.5, 73];
  const starLeft: Vec2 = [63, 72.5];
  const starRight: Vec2 = [97, 72.5];
  const calmLeft: Vec2 = [63, 72];
  const calmRight: Vec2 = [97, 72];
  const visor: Vec2 = [80, 73.5];

  return {
    pill: [
      { key: 'left', anchor: pillLeft, points: PILL_CAPSULE, closed: true },
      { key: 'right', anchor: pillRight, points: PILL_CAPSULE, closed: true },
    ],
    dot: [
      { key: 'left', anchor: dotLeft, points: DOT_CIRCLE, closed: true },
      { key: 'right', anchor: dotRight, points: DOT_CIRCLE, closed: true },
    ],
    wide: [
      { key: 'left', anchor: wideLeft, points: WIDE_ELLIPSE, closed: true },
      { key: 'right', anchor: wideRight, points: WIDE_ELLIPSE, closed: true },
    ],
    squint: [
      {
        key: 'left',
        anchor: squintLeft,
        points: squintEyePoints([55, 75], squintLeft),
        closed: true,
      },
      {
        key: 'right',
        anchor: squintRight,
        points: squintEyePoints([90, 75], squintRight),
        closed: true,
      },
    ],
    star: [
      { key: 'left', anchor: starLeft, points: STAR_POLYGON, closed: true },
      { key: 'right', anchor: starRight, points: STAR_POLYGON, closed: true },
    ],
    visor: [
      { key: 'visor', anchor: visor, points: VISOR_CAPSULE, closed: true },
    ],
    calm: [
      { key: 'left', anchor: calmLeft, points: CALM_EYE, closed: true },
      { key: 'right', anchor: calmRight, points: CALM_EYE, closed: true },
    ],
  };
}

export const EYE_SHAPE_SOURCES = buildShapeSources();
