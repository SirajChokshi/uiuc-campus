
import type { Entrance, XZ } from '../../../core/data.ts';
import type { Mass } from '../model.ts';

interface Run { pts: XZ[]; len: number }

const off = (p: XZ, a: XZ, b: XZ) => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / l;
};

export function bayAcross(bays: Entrance[], pts: XZ[]) {
  return bays.find((e) => [pts[0], pts[pts.length - 1]].some((p) => Math.hypot(p[0] - e.at[0], p[1] - e.at[1]) < 6) && pts.some((t, k) => k > 0 && off(e.at, pts[k - 1], t) < 2.5));
}

export function bayAlong(bays: Entrance[], masses: Mass[], runs: (q: Mass) => Run[], straight: (pts: XZ[]) => XZ[]) {
  if (!bays.length || masses.length < 2) return undefined;
  for (const q of masses) for (const run of runs(q)) {
    if (run.len < 0.8) continue;
    const bay = bayAcross(bays, straight(run.pts));
    if (bay) return bay;
  }
  return undefined;
}
