import type { Part } from '../model.ts';

type P3 = readonly [number, number, number];

export const OPEN = 0, FRONT = 1, BACK = 2, GLASS = 3;
export interface Look { d: number; what: number;   paint?: boolean;   seen: number }

export interface Survey {
  ahead: number;
  roof: number; floor: number; walls: number;
  dash: number;
  backs: number;
  room: number;
  up: number; fore: number;
  screen: number; left: number; right: number; rear: number;
  painted: number;
  gaps: number;
}

export function gather(parts: readonly Part[], e: P3, reach = 3.2) {
  let n = 0;
  for (const q of parts) n += (q.geo.index?.count ?? 0) / 3;
  const P = new Float32Array(n * 9), K = new Uint8Array(n), T = new Uint8Array(n);
  let k = 0;
  for (const q of parts) {
    const a = q.geo.attributes.position as { array: ArrayLike<number>; data?: { stride: number }; offset?: number } | undefined, I = q.geo.index?.array;
    if (!a || !I) continue;
    const b = a.array, st = a.data?.stride ?? 3, off = a.offset ?? 0, kind = q.glass ? 2 : q.skin?.double ? 1 : 0, sf = q.geo.attributes.surf;
    for (let i = 0; i < I.length; i += 3) {
      const A = I[i] * st + off, B = I[i + 1] * st + off, C = I[i + 2] * st + off;
      const az = b[A + 2] - e[2], bz = b[B + 2] - e[2], cz = b[C + 2] - e[2];
      if ((az < -reach && bz < -reach && cz < -reach) || (az > reach && bz > reach && cz > reach)) continue;
      const o = k * 9;
      P[o] = b[A] - e[0]; P[o + 1] = b[A + 1] - e[1]; P[o + 2] = az;
      P[o + 3] = b[B] - e[0]; P[o + 4] = b[B + 1] - e[1]; P[o + 5] = bz;
      P[o + 6] = b[C] - e[0]; P[o + 7] = b[C + 1] - e[1]; P[o + 8] = cz;
      T[k] = sf && !q.glass && sf.getZ(I[i]) > 1.5 ? 1 : 0;
      K[k++] = kind;
    }
  }
  const B = new Float32Array(k * 4);
  for (let t = 0, o = 0, q = 0; t < k; t++, o += 9, q += 4) {
    const x = (P[o] + P[o + 3] + P[o + 6]) / 3, y = (P[o + 1] + P[o + 4] + P[o + 7]) / 3, z = (P[o + 2] + P[o + 5] + P[o + 8]) / 3;
    let r = 0;
    for (let i = o; i < o + 9; i += 3) { const a = P[i] - x, b = P[i + 1] - y, c = P[i + 2] - z, d = a * a + b * b + c * c; if (d > r) r = d; }
    B[q] = x; B[q + 1] = y; B[q + 2] = z; B[q + 3] = r * 1.001 + 1e-6;
  }
  return { P, K, T, B, n: k };
}
export type Soup = ReturnType<typeof gather>;

export function look(S: Soup, x: number, y: number, z: number, out: Look = { d: Infinity, what: OPEN, seen: Infinity }) {
  const { P, K, B } = S;
  let d = Infinity, what = OPEN, seen = Infinity, glass = Infinity, paint = false;
  for (let t = 0, o = 0; t < S.n; t++, o += 9) {
    const q = t * 4, bx = B[q], by = B[q + 1], bz = B[q + 2], br = B[q + 3], along = bx * x + by * y + bz * z;
    if (bx * bx + by * by + bz * bz - along * along > br || (along < 0 && along * along > br)) continue;
    const ax = P[o], ay = P[o + 1], az = P[o + 2];
    const ux = P[o + 3] - ax, uy = P[o + 4] - ay, uz = P[o + 5] - az, vx = P[o + 6] - ax, vy = P[o + 7] - ay, vz = P[o + 8] - az;
    const px = y * vz - z * vy, py = z * vx - x * vz, pz = x * vy - y * vx, det = ux * px + uy * py + uz * pz;
    if (det > -1e-10 && det < 1e-10) continue;
    const inv = 1 / det, u = -(ax * px + ay * py + az * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = uy * az - uz * ay, qy = uz * ax - ux * az, qz = ux * ay - uy * ax;
    const v = (x * qx + y * qy + z * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const s = (vx * qx + vy * qy + vz * qz) * inv;
    if (s <= 0.02) continue;
    if (K[t] === 2) { if (s < glass) glass = s; continue; }
    const front = det > 0 || K[t] === 1;
    if (front && s < seen) seen = s;
    if (s < d) { d = s; what = front ? FRONT : BACK; paint = S.T[t] === 1; }
  }
  if (what === OPEN && glass < Infinity) { what = GLASS; d = glass; }
  out.d = d; out.what = what; out.seen = seen; out.paint = paint;
  return out;
}

const solid = (l: Look) => l.what === FRONT || l.what === BACK;

export function survey(parts: readonly Part[], e: P3, S = gather(parts, e)): Survey {
  const l: Look = { d: 0, what: 0, seen: 0 };
  let all = 0, backs = 0, room = Infinity;
  const cast = (yaw: number, pitch: number) => {
    const c = Math.cos(pitch);
    look(S, -Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c, l);
    all++;
    if (l.what === BACK && l.seen - l.d > 0.08) backs++;
    if (solid(l) && l.d < room) room = l.d;
    return l;
  };
  const share = (yaws: number[], pitches: number[], f: (l: Look) => boolean) => {
    let n = 0, k = 0;
    for (const y of yaws) for (const p of pitches) { n++; if (f(cast(y, p))) k++; }
    return k / n;
  };
  const side = e[0] > 0.1 ? -1 : 1, inward = (a: number[]) => a.map((y) => y * side);
  const ahead = share(inward([-0.4, -0.2, -0.07, 0.07, 0.22]), [-0.05, 0.06], (q) => !solid(q) || q.d > 3);
  const roof = share([0, 2.1, -2.1], [1.25], solid);
  const floor = share(inward([-0.2, -1.3, -2]), [-0.8, -1.1], solid);
  const walls = share([1.3, 1.9, -1.3, -1.9], [-0.5], solid);
  const dash = share(inward([-0.5, -0.25, 0.2]), [-0.4], solid);
  const far = (yaw: number, pitch: number) => { const q = cast(yaw, pitch); return solid(q) ? q.d : Infinity; };
  const up = far(0, Math.PI / 2), fore = Math.min(far(-0.45 * side, -0.4), far(-0.7 * side, -0.45));
  const gap = (s: number) => [-1.3, -1.6, -1.9].filter((y) => { const q = look(S, -Math.sin(y * s) * Math.cos(0.55), -Math.sin(0.55), -Math.cos(y * s) * Math.cos(0.55), l); return !solid(q); }).length >= 2;
  const gaps = (gap(-1) ? 1 : 0) | (gap(1) ? 2 : 0);
  const left = far(1.57, -0.6), right = far(-1.57, -0.6);
  const near = room, rear = far(Math.PI, -0.3);
  room = near;
  const screen = look(S, 0, 0, -1, l).d;
  let painted = 0, n = 0;
  for (const y of [1.5, 0.6, 0, -0.5, -1.2, -1.8]) for (const p of [0.5, -0.3, -0.55]) {
    const c = Math.cos(p), q = look(S, -Math.sin(y * side) * c, Math.sin(p), -Math.cos(y * side) * c, l);
    n++; if (q.what === FRONT && q.paint && q.d < (p > 0 ? 1.2 : 1.5)) painted++;
  }
  return { ahead, roof, floor, walls, dash, backs: backs / all, room, up, fore, screen, left, right, rear, painted: painted / n, gaps };
}
