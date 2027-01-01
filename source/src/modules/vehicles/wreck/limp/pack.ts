
import type { Part } from '../../model.ts';

export const LEVELS = 127, SWINGS = 31;
export const COARSE = 1048576;

export function packCorner(bend: number, flat: number, swing: number, coarse = false) {
  const b = Math.round(Math.min(1, Math.max(0, bend)) * LEVELS), f = Math.round(Math.min(1, Math.max(0, flat)) * LEVELS);
  if (!b && !f) return 0;
  const s = Math.round(Math.min(1, Math.max(-1, swing)) * SWINGS);
  return b + 128 * f + 16384 * (s < 0 ? 64 + s : s) + (coarse && f ? COARSE : 0);
}

export const SAG = 0.14;
export const RIM = 0.79;

const known = new WeakMap<readonly Part[], boolean>();

export function coarseWheels(parts: readonly Part[]) {
  let c = known.get(parts);
  if (c !== undefined) return c;
  let all = 0, ring = 0;
  for (const p of parts) {
    const P = p.geo?.attributes.position, Q = p.geo?.attributes.rig;
    if (!P || !Q) continue;
    for (let i = 0; i < Q.count && ring < 16; i++) {
      const code = Q.getW(i);
      if (code !== 2 || Q.getX(i) > -0.3) continue;
      const R = Q.getY(i), r = Math.hypot(P.getY(i) - R, P.getZ(i) - Q.getZ(i)) / R;
      all++;
      if (r > 0.5 && r < RIM + 0.06) ring++;
    }
  }
  known.set(parts, (c = all > 0 && ring < 16));
  return c;
}
