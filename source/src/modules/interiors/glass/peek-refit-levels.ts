
import type { HeroLevel, HeroSpec } from '../hero-spec.ts';
import type { Anchor } from './peek-follow.ts';
import type { Back, Backing } from './peek-refit.ts';

const FLOOR = 1;

const gap = (a: Anchor, b: Anchor) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const r3 = (v: number) => Math.round(v * 1000) / 1000 + 0;

export const floorsOf = (spec: HeroSpec): [number, number][] => spec.levels.map((l) => [l.level, r3(l.y)]);

export function renumbered(b: Backing, was: Back[], now: Back[], levels: HeroLevel[], dy: number): Map<number, number> {
  const map = new Map<number, number>();
  for (const [l, y0] of b.floors ?? []) {
    const y = y0 + dy, off = (q: HeroLevel) => Math.abs(q.y - y), own = levels.find((q) => q.level === l);
    const near = [...levels].sort((p, q) => off(p) - off(q))[0];
    if (own && off(own) <= FLOOR) map.set(l, l);
    else if (near && off(near) <= FLOOR) map.set(l, near.level);
  }
  const votes = new Map<number, Map<number, number>>();
  for (const w of was) {
    if (map.has(w.level)) continue;
    let best: Back | undefined, d = 0.5;
    for (const q of now) { const g = gap(w.a, q.a); if (g < d && w.a[5] * q.a[5] + w.a[6] * q.a[6] > 0.9) { d = g; best = q; } }
    if (!best) continue;
    const v = votes.get(w.level) ?? votes.set(w.level, new Map()).get(w.level)!;
    v.set(best.level, (v.get(best.level) ?? 0) + 1);
  }
  for (const [l, v] of votes) {
    const [to, n] = [...v].sort((p, q) => q[1] - p[1])[0];
    if (to === l || (n >= 2 && !v.has(l)) || !levels.some((q) => q.level === l)) map.set(l, to);
  }
  return map;
}

export function guessedShift(own: number, drawn: number[], held: Map<number, number>, levels: HeroLevel[]): number | null {
  const set = [own, ...drawn.filter((l) => l !== own)], has = (l: number) => levels.some((q) => q.level === l);
  if (set.length < 2 || held.size < 2) return null;
  const fits = [...new Set([...held.keys()].flatMap((h) => set.map((l) => h - l)))].filter((k) => set.every((l) => has(l + k)) && [...held.keys()].every((h) => set.includes(h - k)));
  return fits.length === 1 ? fits[0] : null;
}
