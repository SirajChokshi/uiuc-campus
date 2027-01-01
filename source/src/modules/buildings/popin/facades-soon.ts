
import type { AheadRange, AheadSpot, Heading, Kept } from '../popin-ahead.ts';
import { distToRing } from '../poly.ts';

const BEGINS = 5, ENDS = 3;
const SECONDS = 6, MOST = 0.75;
const BESIDE = 0.8;
const RAISE = 0.7, HOLD = 0.9;

export interface SoonHost<S extends AheadSpot> {
  begun(s: S): boolean | undefined;
  extra(s: S): number;
}

export function passing(m: AheadSpot['m'], x: number, z: number, dx: number, dz: number, len: number) {
  const ring = m.poly[0], b = m.box;
  let best = Math.min(distToRing(ring, x, z), distToRing(ring, x + dx * len, z + dz * len));
  for (const [px, pz] of ring) {
    const u = (px - x) * dx + (pz - z) * dz;
    if (u > 0 && u < len) best = Math.min(best, Math.abs((px - x) * dz - (pz - z) * dx));
  }
  if (best > 0 && Math.max(b.maxX - b.minX, b.maxZ - b.minZ) > 30) {
    const u = Math.min(len, Math.max(0, (m.c[0] - x) * dx + (m.c[1] - z) * dz));
    best = Math.min(best, distToRing(ring, x + dx * u, z + dz * u));
  }
  return best;
}

export class FacadeSoon<S extends AheadSpot> {
  private raised = new Set<S>();
  private driving = false;
  private at = [NaN, NaN];
  private range: AheadRange; private way: Heading; private host: SoonHost<S>;
  private owed: number;

  constructor(range: AheadRange, owed: number, way: Heading, host: SoonHost<S>) { this.range = range; this.owed = owed; this.way = way; this.host = host; }

  plan(x: number, z: number, kept: Kept<S>[], spent: number) {
    const { full, far, tris } = this.range, W = this.way, H = this.host;
    if (full <= 0) return;
    const mx = x - this.at[0], mz = z - this.at[1], moved = Math.hypot(mx, mz);
    this.at = [x, z];
    let dx = W.dx, dz = W.dz;
    if (moved > 2 && moved < 40 && mx * dx + mz * dz > 0) { dx = mx / moved; dz = mz / moved; }
    this.driving = W.speed > (this.driving ? ENDS : BEGINS);
    if (!this.driving && !this.raised.size) return;
    const len = Math.min(far * MOST, Math.max(W.speed * SECONDS, full)), next = new Set<S>();
    let used = spent;
    for (const k of kept) {
      const s = k.s, begun = H.begun(s), held = this.raised.has(s) && begun === true;
      if (k.near) { if (held) next.add(s); continue; }
      if (begun === undefined) continue;
      if (!held) {
        if (!this.driving || (s.m.c[0] - x) * dx + (s.m.c[1] - z) * dz <= 0) continue;
        if (passing(s.m, x, z, dx, dz, len) >= this.owed * (begun ? 1 : BESIDE)) continue;
      }
      const more = H.extra(s);
      if (used + more > tris * (held || begun ? HOLD : RAISE)) continue;
      used += more; k.near = true; next.add(s);
    }
    this.raised = next;
  }
}
