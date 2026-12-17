export type MascotAnimState = 'idle' | 'wave' | 'thinking' | 'alert';

export interface BoneDef {
  id: string;
  parent: string | null;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  radius: number;
}

export interface BonePose {
  rot: number;
  sx?: number;
  sy?: number;
  tx?: number;
  ty?: number;
}

export interface MeshData {
  cols: number;
  rows: number;
  restPos: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array;
  boneIndices: Uint8Array;
  boneWeights: Float32Array;
}

/** 2D skeleton mapped to A-pose pip-base.png normalized [0..1] coordinates. */
export const PIP_BONES: BoneDef[] = [
  { id: 'feet', parent: null, ax: 0.50, ay: 0.85, bx: 0.50, by: 0.74, radius: 0.14 },
  { id: 'torso', parent: 'feet', ax: 0.50, ay: 0.73, bx: 0.50, by: 0.50, radius: 0.14 },
  { id: 'head', parent: 'torso', ax: 0.50, ay: 0.46, bx: 0.50, by: 0.23, radius: 0.21 },
  { id: 'earL', parent: 'head', ax: 0.38, ay: 0.24, bx: 0.33, by: 0.18, radius: 0.075 },
  { id: 'earR', parent: 'head', ax: 0.62, ay: 0.24, bx: 0.67, by: 0.18, radius: 0.075 },
  { id: 'armL', parent: 'torso', ax: 0.38, ay: 0.52, bx: 0.30, by: 0.64, radius: 0.065 },
  { id: 'armR', parent: 'torso', ax: 0.62, ay: 0.52, bx: 0.70, by: 0.64, radius: 0.065 },
  { id: 'tail', parent: 'feet', ax: 0.35, ay: 0.77, bx: 0.19, by: 0.66, radius: 0.095 },
];

const BONE_INDEX_MAP = new Map(PIP_BONES.map((b, i) => [b.id, i]));

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

/** Builds a 2D triangle grid with top-4 linear blend skinning weights per vertex. */
export function buildSkinnedMesh(cols = 28, rows = 28): MeshData {
  const vertCount = (cols + 1) * (rows + 1);
  const restPos = new Float32Array(vertCount * 2);
  const uvs = new Float32Array(vertCount * 2);
  const boneIndices = new Uint8Array(vertCount * 4);
  const boneWeights = new Float32Array(vertCount * 4);

  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const idx = r * (cols + 1) + c;
      restPos[idx * 2] = u;
      restPos[idx * 2 + 1] = v;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;

      const scored = PIP_BONES.map((bone, bi) => {
        const d = distToSegment(u, v, bone.ax, bone.ay, bone.bx, bone.by);
        const w = Math.exp(-(d * d) / (2 * bone.radius * bone.radius));
        return { bi, w };
      }).sort((a, b) => b.w - a.w);

      let sum = 0;
      for (let k = 0; k < 4; k++) sum += scored[k].w;
      const inv = sum > 1e-6 ? 1 / sum : 1;
      for (let k = 0; k < 4; k++) {
        boneIndices[idx * 4 + k] = scored[k].bi;
        boneWeights[idx * 4 + k] = sum > 1e-6 ? scored[k].w * inv : k === 0 ? 1 : 0;
      }
    }
  }

  const indices = new Uint16Array(cols * rows * 6);
  let ptr = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i0 = r * (cols + 1) + c;
      const i1 = i0 + 1;
      const i2 = i0 + (cols + 1);
      const i3 = i2 + 1;
      indices[ptr++] = i0;
      indices[ptr++] = i1;
      indices[ptr++] = i2;
      indices[ptr++] = i1;
      indices[ptr++] = i3;
      indices[ptr++] = i2;
    }
  }

  return { cols, rows, restPos, uvs, indices, boneIndices, boneWeights };
}

/** 2x3 affine matrix: [a, b, c, d, tx, ty] mapping (x,y) -> (a*x + c*y + tx, b*x + d*y + ty) */
type Mat2D = [number, number, number, number, number, number];

function mulMat(m1: Mat2D, m2: Mat2D): Mat2D {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function localBoneMatrix(bone: BoneDef, pose: BonePose): Mat2D {
  const cos = Math.cos(pose.rot);
  const sin = Math.sin(pose.rot);
  const sx = pose.sx ?? 1;
  const sy = pose.sy ?? 1;
  const a = cos * sx;
  const b = sin * sx;
  const c = -sin * sy;
  const d = cos * sy;
  const px = bone.ax;
  const py = bone.ay;
  const tx = px + (pose.tx ?? 0) - (a * px + c * py);
  const ty = py + (pose.ty ?? 0) - (b * px + d * py);
  return [a, b, c, d, tx, ty];
}

/** Computes procedural bone poses for the given time (seconds), state, and cursor offset [-1..1]. */
export function evaluatePoses(
  t: number,
  state: MascotAnimState,
  lookX = 0,
  lookY = 0
): Record<string, BonePose> {
  const poses: Record<string, BonePose> = {
    feet: { rot: 0 },
    torso: { rot: 0 },
    head: { rot: 0 },
    earL: { rot: 0 },
    earR: { rot: 0 },
    armL: { rot: 0 },
    armR: { rot: 0 },
    tail: { rot: 0 },
  };

  if (state === 'idle') {
    const breath = Math.sin(t * 2.4);
    poses.torso = { rot: Math.sin(t * 1.2) * 0.02, sx: 1 + breath * 0.015, sy: 1 - breath * 0.018, ty: breath * 0.003 };
    poses.head = { rot: Math.sin(t * 1.2 - 0.5) * 0.05 + lookX * 0.09, ty: breath * 0.002 + lookY * 0.008 };
    poses.earL = { rot: Math.sin(t * 2.4 - 0.4) * 0.06 };
    poses.earR = { rot: -Math.sin(t * 2.4 - 0.2) * 0.06 };
    poses.armL = { rot: -0.06 + Math.sin(t * 2.4 + 0.5) * 0.08 };
    poses.armR = { rot: 0.06 - Math.sin(t * 2.4 + 0.5) * 0.08 };
    poses.tail = { rot: Math.sin(t * 3.8) * 0.16 };
  } else if (state === 'wave') {
    const bounce = Math.abs(Math.sin(t * 5.2));
    poses.torso = { rot: -0.04 + Math.sin(t * 2.6) * 0.035, sx: 1 + (1 - bounce) * 0.025, sy: 1 - (1 - bounce) * 0.02, ty: -bounce * 0.012 };
    poses.head = { rot: -0.08 + Math.sin(t * 2.6) * 0.06 + lookX * 0.08, ty: -bounce * 0.005 };
    poses.earL = { rot: 0.08 + Math.sin(t * 5.2) * 0.07 };
    poses.earR = { rot: -0.08 - Math.sin(t * 5.2) * 0.07 };
    poses.armL = { rot: 0.1 + Math.sin(t * 5.2) * 0.08 };
    poses.armR = { rot: -0.95 + Math.sin(t * 9.5) * 0.35 };
    poses.tail = { rot: Math.sin(t * 8.5) * 0.26 };
  } else if (state === 'thinking') {
    const sway = Math.sin(t * 1.6);
    poses.torso = { rot: -0.04 + sway * 0.03, sx: 1 + Math.sin(t * 2) * 0.014, sy: 1 - Math.sin(t * 2) * 0.014 };
    poses.head = { rot: 0.14 + sway * 0.04 + lookX * 0.06, ty: -0.005 + lookY * 0.006 };
    poses.earL = { rot: -0.1 + Math.sin(t * 3.2) * 0.04 };
    poses.earR = { rot: 0.08 };
    poses.armL = { rot: 0.12 };
    poses.armR = { rot: -0.28 + Math.sin(t * 2.2) * 0.06, ty: -0.015 };
    poses.tail = { rot: Math.sin(t * 2.0) * 0.08 };
  } else if (state === 'alert') {
    const perk = Math.sin(t * 7.5);
    poses.torso = { rot: Math.sin(t * 3.5) * 0.03, sx: 0.97, sy: 1.03, ty: -0.01 };
    poses.head = { rot: Math.sin(t * 3.8) * 0.1 + lookX * 0.1, ty: -0.008 };
    poses.earL = { rot: -0.14 + perk * 0.08 };
    poses.earR = { rot: 0.14 - perk * 0.08 };
    poses.armL = { rot: 0.16 };
    poses.armR = { rot: -0.16 };
    poses.tail = { rot: -0.2 + Math.sin(t * 10) * 0.12 };
  }

  return poses;
}

/** Deforms all mesh vertices and returns world bone endpoints for optional debug overlay. */
export function deformMesh(
  mesh: MeshData,
  poses: Record<string, BonePose>,
  outPos: Float32Array
): { ax: number; ay: number; bx: number; by: number }[] {
  const worldMats: Mat2D[] = new Array(PIP_BONES.length);
  const worldSegments: { ax: number; ay: number; bx: number; by: number }[] = new Array(PIP_BONES.length);

  for (let i = 0; i < PIP_BONES.length; i++) {
    const bone = PIP_BONES[i];
    const local = localBoneMatrix(bone, poses[bone.id] ?? { rot: 0 });
    const parentIdx = bone.parent ? BONE_INDEX_MAP.get(bone.parent) : undefined;
    const mat = parentIdx !== undefined ? mulMat(worldMats[parentIdx], local) : local;
    worldMats[i] = mat;
    worldSegments[i] = {
      ax: mat[0] * bone.ax + mat[2] * bone.ay + mat[4],
      ay: mat[1] * bone.ax + mat[3] * bone.ay + mat[5],
      bx: mat[0] * bone.bx + mat[2] * bone.by + mat[4],
      by: mat[1] * bone.bx + mat[3] * bone.by + mat[5],
    };
  }

  const vertCount = mesh.restPos.length / 2;
  for (let v = 0; v < vertCount; v++) {
    const rx = mesh.restPos[v * 2];
    const ry = mesh.restPos[v * 2 + 1];
    let dx = 0;
    let dy = 0;
    for (let k = 0; k < 4; k++) {
      const w = mesh.boneWeights[v * 4 + k];
      if (w <= 0) continue;
      const m = worldMats[mesh.boneIndices[v * 4 + k]];
      dx += w * (m[0] * rx + m[2] * ry + m[4]);
      dy += w * (m[1] * rx + m[3] * ry + m[5]);
    }
    outPos[v * 2] = dx;
    outPos[v * 2 + 1] = dy;
  }

  return worldSegments;
}
