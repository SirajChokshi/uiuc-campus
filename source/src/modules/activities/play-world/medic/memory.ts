import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';
import type { Rng, Roads, Stop } from '../../packs/jobs/roads.ts';

export interface Standing { id: string; stop: Stop }
export interface Surroundings {
  tents(): Standing[];
  seen(p: XZ): boolean;
}

const known = new WeakMap<Roads, Surroundings>();
export const surround = (roads: Roads, s: Surroundings) => { known.set(roads, s); };

export const spotKey = (p: XZ) => `${Math.round(p[0])},${Math.round(p[1])}`;
export const tentKey = (s: Stop) => `medic:tent:${spotKey(s.center)}`;
export const callKey = (c: { kind: string; stop: Stop }) => `medic:${c.kind}:${spotKey(c.stop.center)}`;
export const isTent = (d: { name: string }) => /tent$/.test(d.name);

export function standingTent(roads: Roads, id: string, from: XZ, keep: XZ[], way: (p: XZ) => number, far = 520): Stop | null {
  let best: Stop | null = null, low = far;
  for (const t of known.get(roads)?.tents() ?? []) {
    if (t.id !== id || keep.some((k) => dist(k, t.stop.center) <= 80)) continue;
    const d = way(t.stop.center);
    if (d < low && dist(from, t.stop.center) > 60) { low = d; best = { ...t.stop }; }
  }
  return best;
}

export const watched = (roads: Roads) => known.has(roads);
export const exposed = (roads: Roads, p: XZ) => (known.get(roads)?.seen(p) ? 1 : 0);

export function mark(rng: Rng): { id: number; rng: Rng } {
  const id = rng();
  let first = true;
  return { id, rng: () => { if (first) { first = false; return id; } return rng(); } };
}

interface Tried { id: number; from: XZ; level: number; plan: unknown; live: unknown; failed: boolean }
const tried = new WeakMap<Roads, Tried[]>();

export function remember(roads: Roads, id: number, from: XZ, level: number, plan: unknown, live: unknown) {
  const l = (tried.get(roads) ?? []).filter((t) => t.id !== id);
  l.push({ id, from: [from[0], from[1]], level, plan, live, failed: false });
  tried.set(roads, l.slice(-4));
}
export function ended(roads: Roads, plan: unknown, won: boolean) { for (const t of tried.get(roads) ?? []) if (t.live === plan) t.failed = !won; }
export function again<P>(roads: Roads, id: number, from: XZ, level: number): P | null {
  const t = tried.get(roads)?.find((q) => q.failed && q.id === id && q.level === level && dist(q.from, from) < 1);
  return t ? (t.plan as P) : null;
}
