import { variantAllowed } from '../peaceful-friendly/variants.ts';
import type { XZ } from '../../../core/data.ts';
import { dist, type Path } from '../graph.ts';

export type MomentKind = 'grab' | 'hops' | 'fans' | 'sprint';
export const MOMENTS: readonly MomentKind[] = ['grab', 'hops', 'fans', 'sprint'];

export const SPAN: Record<MomentKind, number> = { grab: 12, hops: 36, fans: 14, sprint: 50 };
export const LEAD = 40, RUNOUT = 34;
export const HOP_GAP = 15, HOPS = 3;

export const TOSS = { min: 6.5, max: 22, speed: 6, sweet: [11, 17] as const };
export const GRAB = { reach: 11, speed: 4 };
export const FANS_REACH = 26;

export const canToss = (d: number, speed: number, closing: number) => d > TOSS.min && d < TOSS.max && speed >= TOSS.speed && closing > speed * 0.35;
export const sweetToss = (d: number) => d >= TOSS.sweet[0] && d <= TOSS.sweet[1];
export const tossArc = (d: number) => ({ len: 0.45 + d * 0.03, arc: 0.6 + d * 0.09 });

export const sprintTime = (len: number, cruise = 10.5, sprint = 14) => Math.round((len / (cruise + (sprint - cruise) * 0.4) + 0.3) * 10) / 10;

export const clears = (airborne: boolean, since: number) => airborne || since < 0.45;

export class Streak {
  n = 0; best = 0; moves = 0;
  hit(base: number) { this.n++; this.moves++; this.best = Math.max(this.best, this.n); return base + Math.min(3, this.n - 1); }
  drop() { const lost = this.n >= 2; this.n = 0; return lost; }
}

export interface Stretch { kind: MomentKind; from: number; to: number }

export function rotation(leg: number, round: number, canHop = true, used: readonly MomentKind[] = []): MomentKind[] {
  const list = MOMENTS.filter((k) => (canHop || k !== 'hops') && variantAllowed('errands-mail', k)), times = (k: MomentKind) => used.filter((u) => u === k).length + (used.at(-1) === k ? 10 : 0);
  return list.map((_k, i) => list[(leg + round + i) % list.length]).sort((a, b) => times(a) - times(b));
}

export function findStretch(way: Path, at: number, kinds: readonly MomentKind[], fits: (p: XZ) => boolean, until = way.length - RUNOUT): Stretch | null {
  const first = at + LEAD;
  for (const kind of kinds) {
    const span = SPAN[kind], last = until - span;
    if (last < first) continue;
    const mid = (first + last) / 2, tries: number[] = [];
    for (let s = first; s <= last; s += 6) tries.push(s);
    tries.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
    for (const s of tries) if (straight(way, s, span, kind === 'hops' || kind === 'sprint' ? 2.5 : 4) && usable(way, s, span, fits)) return { kind, from: s, to: s + span };
  }
  return null;
}

function straight(way: Path, s: number, span: number, bend: number) {
  const a = way.sample(s - 10).at, b = way.sample(s + span + 4).at, len = span + 14;
  if (dist(a, b) < len * 0.95) return false;
  for (let k = 8; k < len; k += 8) if (segDist(way.sample(s - 10 + k).at, a, b) > bend) return false;
  return true;
}
function usable(way: Path, s: number, span: number, fits: (p: XZ) => boolean) {
  for (let k = 0; k <= span; k += 4) if (!fits(way.sample(s + k).at)) return false;
  return fits(way.sample(s + span).at);
}

export function segDist(p: XZ, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz;
  const t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l)) : 0;
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
}

export function offPath(way: Path, s: number, side: number): XZ {
  const q = way.sample(s);
  return [q.at[0] - q.dz * side, q.at[1] + q.dx * side];
}
