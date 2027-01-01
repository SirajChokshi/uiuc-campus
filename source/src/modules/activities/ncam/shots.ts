import type { XZ } from '../../../core/data.ts';
import type { V3 } from '../../../core/physics.ts';

export type ShotKind = 'shoulder' | 'pair' | 'single' | 'aside';
export interface Body { x: number; y: number; z: number;   eyes: number }
export interface Shot { kind: ShotKind; side: number; from: V3; at: V3; fov: number;   across: number }
export interface Scene {
  me: Body;
  them: Body;
  others: XZ[];
  aspect: number;
  clear(a: V3, b: V3): boolean;
}

const DEG = Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const flat = (b: Body): XZ => [b.x, b.z];
const face = (b: Body): V3 => ({ x: b.x, y: b.y + b.eyes, z: b.z });

const lens = (span: number, d: number) => clamp((2 * Math.atan(span / 2 / Math.max(d, 0.3))) / DEG, 20, 55);

export function aim(from: V3, p: V3, fov: number, aspect: number, sx: number, sy: number): V3 {
  const dx = p.x - from.x, dy = p.y - from.y, dz = p.z - from.z, d = Math.hypot(dx, dz) || 1e-3;
  const t = Math.tan((fov * DEG) / 2);
  const yaw = Math.atan2(dx, dz) + Math.atan(sx * t * aspect), pitch = Math.atan2(dy, d) - Math.atan(sy * t);
  return { x: from.x + Math.sin(yaw) * d, y: from.y + Math.tan(pitch) * d, z: from.z + Math.cos(yaw) * d };
}

function pass(p: XZ, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1e-6;
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l;
  return { t, off: Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]) };
}

export function offFace(eye: XZ, me: XZ, them: XZ) {
  const ax = me[0] - them[0], az = me[1] - them[1], bx = eye[0] - them[0], bz = eye[1] - them[1];
  return Math.acos(clamp((ax * bx + az * bz) / ((Math.hypot(ax, az) * Math.hypot(bx, bz)) || 1), -1, 1)) / DEG;
}

const AROUND: Record<Exclude<ShotKind, 'shoulder'>, [number, number, number][]> = {
  pair: [[0, 62, -0.05], [0, 52, -0.05], [0, 70, 0.05], [-0.5, 58, 0]],
  single: [[1.9, 32, -0.04], [1.7, 42, -0.04], [2.3, 26, 0], [1.5, 50, 0.05], [2.4, 45, 0.1]],
  aside: [[1.9, 40, -0.04], [1.7, 50, -0.04], [2.4, 30, 0], [2.6, 24, 0.05]],
};
const BEHIND: [number, number, number][] = [[1.15, 0.5, 0.04], [1.4, 0.62, 0.06], [0.95, 0.7, 0.1], [1.7, 0.55, 0.12], [1.2, 0.9, 0.05]];

export const UP = 0.3;

function candidates(s: Scene, kind: ShotKind, side: number): Shot[] {
  const { me, them, aspect } = s;
  let ux = them.x - me.x, uz = them.z - me.z;
  const gap = Math.max(0.6, Math.hypot(ux, uz)), l = Math.hypot(ux, uz) || 1;
  if (Math.hypot(ux, uz) < 1e-3) { ux = 0; uz = -1; } else { ux /= l; uz /= l; }
  const rx = -uz * side, rz = ux * side, f = face(them), out: Shot[] = [];
  const put = (from: V3, span: number, across: number) => {
    const fov = lens(span, Math.hypot(f.x - from.x, f.y - from.y, f.z - from.z));
    out.push({ kind, side, from, fov, across, at: aim(from, f, fov, aspect, across, UP) });
  };
  if (kind === 'shoulder') {
    if (gap > 4.5) return out;
    for (const [back, by, up] of BEHIND) {
      const o = (by * (gap + back)) / gap;
      put({ x: me.x - ux * back + rx * o, y: Math.max(me.y + me.eyes, f.y) + up, z: me.z - uz * back + rz * o }, 1.25, 0.3 * side);
    }
    return out;
  }
  for (const [r, deg, up] of AROUND[kind]) {
    const a = deg * DEG, ex = -ux * Math.cos(a) + rx * Math.sin(a), ez = -uz * Math.cos(a) + rz * Math.sin(a);
    if (kind === 'pair') {
      if (gap > 5) return out;
      const wide = gap * Math.sin(a) + 1.5, span = Math.max(1.7, wide / aspect), d = Math.max(1.8, (span / 2) / Math.tan(19 * DEG) + r);
      const mx = (me.x + them.x) / 2, mz = (me.z + them.z) / 2;
      const from = { x: mx + ex * d, y: (me.y + me.eyes + f.y) / 2 + up, z: mz + ez * d };
      const fov = lens(span, d), mid = { x: mx, y: (me.y + me.eyes + f.y) / 2, z: mz };
      out.push({ kind, side, from, fov, across: NaN, at: aim(from, mid, fov, aspect, 0, UP) });
    } else put({ x: them.x + ex * r, y: f.y + up, z: them.z + ez * r }, kind === 'aside' ? 1.5 : 1.05, (kind === 'aside' ? 0.74 : 0.28) * side);
  }
  return out;
}

export function sees(s: Scene, shot: Shot) {
  const { me, them } = s, eye: XZ = [shot.from.x, shot.from.z], to = flat(them), f = face(them);
  const mine = pass(flat(me), eye, to);
  if (Math.hypot(me.x - eye[0], me.z - eye[1]) < 0.7) return false;
  if (mine.t > 0 && mine.t < 1 && mine.off < 0.42) return false;
  for (const o of s.others) {
    if (Math.hypot(o[0] - eye[0], o[1] - eye[1]) < 0.8) return false;
    const q = pass(o, eye, to);
    if (q.t > 0 && q.t < 1 && q.off < 0.5) return false;
    if (shot.kind === 'pair') { const w = pass(o, eye, flat(me)); if (w.t > 0 && w.t < 1 && w.off < 0.45) return false; }
  }
  const d = Math.hypot(to[0] - eye[0], to[1] - eye[1]) || 1, nx = (-(to[1] - eye[1]) / d) * 0.22, nz = ((to[0] - eye[0]) / d) * 0.22;
  const e = shot.from;
  if (!s.clear(f, e) || !s.clear({ x: f.x, y: f.y - 0.45, z: f.z }, e)) return false;
  if (!s.clear(f, { x: e.x + nx, y: e.y, z: e.z + nz }) || !s.clear(f, { x: e.x - nx, y: e.y, z: e.z - nz })) return false;
  return shot.kind !== 'pair' || s.clear(face(me), e);
}

const ORDER: Record<ShotKind, ShotKind[]> = {
  shoulder: ['shoulder', 'single', 'pair'],
  pair: ['pair', 'shoulder', 'single'],
  single: ['single', 'shoulder', 'pair'],
  aside: ['aside', 'single', 'shoulder'],
};

export function choose(s: Scene, kind: ShotKind, side: number, avoid?: ShotKind): Shot | null {
  const order = [...ORDER[kind].filter((k) => k !== avoid), ...ORDER[kind].filter((k) => k === avoid)];
  for (const sd of [side, -side]) for (const k of order) for (const c of candidates(s, k, sd)) if (sees(s, c)) return c;
  return null;
}
