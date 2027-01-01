import type { V3 } from '../../../core/physics.ts';

const CATCH = 4;

export function carryOn(v: V3, lx: number, lz: number, share: number) {
  const s = Math.hypot(lx, lz);
  if (s < 2) return;
  const ux = lx / s, uz = lz / s, has = v.x * ux + v.z * uz, want = Math.min(14, s * share);
  if (has < want) { v.x += ux * (want - has); v.z += uz * (want - has); }
}

export function rein(c: V3, x: number, z: number, vx: number, vz: number, most: number, out: { x: number; z: number }) {
  let ex = (x - c.x) * 6, ez = (z - c.z) * 6;
  const e = Math.hypot(ex, ez);
  if (e > CATCH) { ex *= CATCH / e; ez *= CATCH / e; }
  out.x = vx + ex; out.z = vz + ez;
  const s = Math.hypot(out.x, out.z), cap = Math.max(most, CATCH);
  if (s > cap) { out.x *= cap / s; out.z *= cap / s; }
  return out;
}
