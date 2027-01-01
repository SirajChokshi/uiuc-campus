import type { TreeInfo } from '../../../../nature/api.ts';
import { SPECIES } from '../../../../nature/species.ts';
import type { V3 } from '../api.ts';

export interface Foliage { x: number; z: number; lo: number; hi: number; r: number;   waist: number; cone: number; trunk: number; foot: number }

const SHAPES = new Map<string, { clear: number; waist: number; cone: number }>(SPECIES.map((s) => [s.id, { clear: s.clear, waist: s.form.waist, cone: s.form.cone }]));

export function foliage(t: Pick<TreeInfo, 'x' | 'y' | 'z' | 'height' | 'radius'> & Partial<TreeInfo>): Foliage {
  const s = SHAPES.get(t.species ?? '') ?? (t.evergreen ? { clear: 0.06, waist: 0.15, cone: 1 } : { clear: 0.24, waist: 0.42, cone: 0 });
  return { x: t.x, z: t.z, foot: t.y, lo: t.y + t.height * s.clear, hi: t.y + t.height, r: t.radius, waist: s.waist, cone: s.cone, trunk: t.trunk || 0.3 };
}

function reach(k: Foliage, y: number) {
  const u = (y - k.lo) / (k.hi - k.lo);
  if (u <= 0 || u >= 1) return 0;
  if (u < k.waist) { const d = (k.waist - u) / k.waist; return Math.sqrt(Math.max(0, 1 - d * d * 0.8)); }
  const d = (u - k.waist) / (1 - k.waist);
  return (1 - k.cone) * Math.sqrt(1 - d * d) + k.cone * (1 - d);
}

export function depth(k: Foliage, x: number, y: number, z: number) {
  const d = Math.hypot(x - k.x, z - k.z);
  if (d < k.trunk + 0.15 && y > k.foot && y < k.hi) return 1;
  if (d >= k.r) return 0;
  const r = k.r * reach(k, y);
  return d < r ? 1 - d / r : 0;
}

export function veiled(list: readonly Foliage[], eye: V3, to: V3) {
  const dx = to.x - eye.x, dy = to.y - eye.y, dz = to.z - eye.z, L2 = dx * dx + dz * dz || 1, L = Math.sqrt(L2), end = 1 - 0.8 / L;
  let thick = 0;
  for (const k of list) {
    const m = ((k.x - eye.x) * dx + (k.z - eye.z) * dz) / L2, span = k.r / L;
    if (m + span < 0 || m - span > end) continue;
    const c = Math.max(0, Math.min(1, m));
    if (Math.hypot(eye.x + dx * c - k.x, eye.z + dz * c - k.z) >= k.r) continue;
    const step = 0.75 / L;
    for (let u = Math.max(0, m - span), b = Math.min(end, m + span); u <= b; u += step) {
      const v = depth(k, eye.x + dx * u, eye.y + dy * u, eye.z + dz * u);
      if (v > 0.15) { thick += 0.75 * Math.min(1, (v - 0.15) * 3); if (thick >= 2) return 1; }
    }
  }
  return thick / 2;
}
