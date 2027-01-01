import { pt2 } from '../mesh.ts';
import type { Mass, Run } from '../model.ts';
import type { Edge } from '../poly.ts';



type Ground = (x: number, z: number) => number;
const grounds = new WeakMap<Mass, Ground>();

export function keepGround(q: Mass, ground: Ground) { if (!grounds.has(q)) grounds.set(q, ground); }

export function spoutFoot(q: Mass, e: Edge, r: Run, s: number) {
  const mean = (r.g0 + r.g1) / 2, ground = grounds.get(q);
  if (!ground || r.g1 - r.g0 < 0.1) return mean;
  const y = ground(...pt2(e, s, 0.4));
  return Number.isFinite(y) ? y : mean;
}

export function splashTilt(q: Mass, e: Edge, s: number, out: number) {
  const ground = grounds.get(q);
  if (!ground) return 0;
  const d = ground(...pt2(e, s, out + 0.6)) - ground(...pt2(e, s, out));
  return Math.abs(d) > 0.03 ? Math.max(-0.3, Math.min(0.3, d)) : 0;
}
