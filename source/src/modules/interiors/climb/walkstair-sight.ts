
import type { Stair } from '../furnish.ts';
import type { Cut, Plan, Wall } from '../plan.ts';
import { beyondSide, bothSides, type Beyond, type Both } from './walkstair-both.ts';
import { laidOn, type Laid } from './walkstair-plan.ts';
import { aheadOf, isWalking, sideOf, walksOf } from './walkstair-spec.ts';

type P3 = { x: number; y: number; z: number };
type Far = Both['live'];
type Either = Beyond & { also?: Far };

export function walkedCut(p: Plan, w: Wall, c: Cut): Laid | null {
  if (c.kind !== 'open' || c.y0 >= 0.1) return null;
  const t = (c.t0 + c.t1) / 2, x = w.a[0] + w.dx * t, z = w.a[1] + w.dz * t;
  for (const l of laidOn(p)) {
    const a = aheadOf(l, x, z), s = Math.abs(sideOf(l, x, z));
    if (Math.abs(w.dx * l.n[0] + w.dz * l.n[1]) > 0.6 || s > l.w.width / 2 + 0.15) continue;
    if (l.w.level ? a >= -0.35 && a <= 0.85 : Math.abs(a) <= 0.35) return l;
  }
  return null;
}

export function walkedNow(p: Plan, l: Laid) {
  const b = bothSides();
  if (!b || (b.live.plan !== p && b.also?.plan !== p)) return false;
  return walksOf(b.hero.spec).some((w) => w.hop.id === l.w.id && isWalking(w.hop));
}

export function floorsBeyond(p: Plan): (Far & { stairs: Stair[] })[] {
  const b: Either | null = beyondSide();
  if (!b) return [];
  const out = b.also ? [b.live, b.also] : [b.live];
  return out.some((f) => f.plan === p) ? [] : out.filter((f): f is Far & { stairs: Stair[] } => 'stairs' in f);
}

export function spanIn(o: P3, d: P3, lo: number, hi: number, max: number): [number, number] | null {
  if (Math.abs(d.y) < 1e-9) return o.y >= lo && o.y <= hi ? [0, max] : null;
  const a = (lo - o.y) / d.y, b = (hi - o.y) / d.y, t0 = Math.max(0, Math.min(a, b)), t1 = Math.min(max, Math.max(a, b));
  return t1 > t0 ? [t0, t1] : null;
}
