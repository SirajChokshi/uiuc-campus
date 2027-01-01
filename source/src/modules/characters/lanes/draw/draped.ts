import type { Animator } from '../../motion.ts';
import { fore, thigh, upper } from '../../rig.ts';

const draped = new WeakSet<Animator>();

export function drape(a: Animator, on: boolean) { if (on) draped.add(a); else draped.delete(a); }
export const isDraped = (a: Animator) => draped.has(a);

const ease = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export function restOnLap(W: Float32Array, pos: Float32Array, carry: readonly number[], x: number, y: number, z: number) {
  const K = carry.length, arms = [upper(0), fore(0), upper(1), fore(1)].map((b) => carry.indexOf(b)), left = carry.indexOf(thigh(0)), right = carry.indexOf(thigh(1));
  for (let v = 0; v * 3 < pos.length; v++) {
    const t = ease(0.25, 0.08, pos[v * 3 + 1] - y) * ease(0, 0.15, z - pos[v * 3 + 2]);
    if (t <= 0) continue;
    const o = v * K, side = ease(-0.08, 0.08, pos[v * 3] - x);
    let moved = 0;
    for (const k of arms) { moved += W[o + k] * t; W[o + k] *= 1 - t; }
    W[o + left] += moved * (1 - side); W[o + right] += moved * side;
  }
}
