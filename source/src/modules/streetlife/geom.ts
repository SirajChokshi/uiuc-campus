import type { Bounds, XZ } from '../../core/data.ts';

export interface Rect { x: number; z: number; ux: number; uz: number; hw: number; hd: number }

export const rect = (x: number, z: number, yaw: number, w: number, d: number): Rect => ({ x, z, ux: Math.cos(yaw), uz: -Math.sin(yaw), hw: w / 2, hd: d / 2 });

export const reachOf = (r: Rect) => Math.hypot(r.hw, r.hd);

export function boxOf(r: Rect, pad = 0): Bounds {
  const ex = Math.abs(r.ux) * r.hw + Math.abs(r.uz) * r.hd + pad, ez = Math.abs(r.uz) * r.hw + Math.abs(r.ux) * r.hd + pad;
  return { minX: r.x - ex, minZ: r.z - ez, maxX: r.x + ex, maxZ: r.z + ez };
}

export const onRect = (r: Rect, u: number, f: number): XZ => [r.x + r.ux * u + r.uz * f, r.z + r.uz * u - r.ux * f];

export function overlap(a: Rect, b: Rect, pad = 0) {
  const dx = b.x - a.x, dz = b.z - a.z, c = Math.abs(a.ux * b.ux + a.uz * b.uz), s = Math.abs(a.ux * b.uz - a.uz * b.ux);
  return Math.abs(dx * a.ux + dz * a.uz) < a.hw + pad + b.hw * c + b.hd * s && Math.abs(dz * a.ux - dx * a.uz) < a.hd + pad + b.hw * s + b.hd * c
    && Math.abs(dx * b.ux + dz * b.uz) < b.hw + pad + a.hw * c + a.hd * s && Math.abs(dz * b.ux - dx * b.uz) < b.hd + pad + a.hw * s + a.hd * c;
}

export function gapTo(r: Rect, x: number, z: number) {
  const dx = x - r.x, dz = z - r.z;
  return Math.hypot(Math.max(0, Math.abs(dx * r.ux + dz * r.uz) - r.hw), Math.max(0, Math.abs(dz * r.ux - dx * r.uz) - r.hd));
}

export function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, t = l ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

export function segGap(r: Rect, ax: number, az: number, bx: number, bz: number) {
  const lx = (x: number, z: number) => (x - r.x) * r.ux + (z - r.z) * r.uz, lz = (x: number, z: number) => (z - r.z) * r.ux - (x - r.x) * r.uz;
  const x0 = lx(ax, az), z0 = lz(ax, az), x1 = lx(bx, bz), z1 = lz(bx, bz), dx = x1 - x0, dz = z1 - z0;
  let t0 = 0, t1 = 1;
  const clip = (p: number, q: number) => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  if (clip(-dx, x0 + r.hw) && clip(dx, r.hw - x0) && clip(-dz, z0 + r.hd) && clip(dz, r.hd - z0)) return 0;
  let d = Math.min(gapTo(r, ax, az), gapTo(r, bx, bz));
  for (let i = 0; i < 4; i++) {
    const cu = i & 1 ? r.hw : -r.hw, cv = i & 2 ? r.hd : -r.hd;
    d = Math.min(d, segDist(cu, cv, x0, z0, x1, z1));
  }
  return d;
}

export function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function random(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Rng = () => number;
export const pick = <T>(R: Rng, list: readonly T[]): T => list[Math.floor(R() * list.length) % list.length];
