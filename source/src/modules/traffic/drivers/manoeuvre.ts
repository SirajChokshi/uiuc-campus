import { wrap } from '../path.ts';
import { Heap } from './nav.ts';
import { overlap, type Obstacle } from './pilot.ts';

export interface Arc { steer: number; dir: 1 | -1; len: number; x: number; z: number; yaw: number }

interface N { x: number; z: number; yaw: number; dir: number; steer: number; up: N | null; g: number; flips: number }

const STEP = 1.5, M = { x: 0, z: 0, yaw: 0 };

export function manoeuvre(from: { x: number; z: number; yaw: number }, hw: number, hl: number, obs: Obstacle[],
  goal: (x: number, z: number, fx: number, fz: number) => number, solid: (x: number, z: number) => boolean, budget = 900): Arc[] | null {
  const near = obs.filter((o) => Math.hypot(o.x - from.x, o.z - from.z) < 40 + o.hl);
  const free = (x: number, z: number, yaw: number, loose: boolean) => {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), m = loose ? 0.02 : 0.2;
    for (const o of near) if (overlap(x, z, fx, fz, hw + m, hl + m, o)) return false;
    return !solid(x + fx * hl, z + fz * hl) && !solid(x - fx * hl, z - fz * hl);
  };
  const heap = new Heap(), nodes: N[] = [], seen = new Set<number>();
  const key = (n: N) => ((Math.round((n.x - from.x) / 0.8) + 64) * 128 + Math.round((n.z - from.z) / 0.8) + 64) * 24 + (Math.floor(((n.yaw + Math.PI) / (2 * Math.PI)) * 24) % 24);
  const start: N = { x: from.x, z: from.z, yaw: from.yaw, dir: 0, steer: 0, up: null, g: 0, flips: 0 };
  nodes.push(start); heap.push(0, 0);
  let best: N | null = null, bestH = goal(from.x, from.z, -Math.sin(from.yaw), -Math.cos(from.yaw));
  const h0 = bestH;
  while (heap.size && budget-- > 0) {
    const n = nodes[heap.pop()], k = key(n);
    if (n.up && seen.has(k)) continue;
    seen.add(k);
    const h = goal(n.x, n.z, -Math.sin(n.yaw), -Math.cos(n.yaw));
    if (h <= 0 && n.dir > 0) { best = n; bestH = 0; break; }
    if (n.dir > 0 && h < bestH) { best = n; bestH = h; }
    for (const dir of [1, -1]) for (const steer of [0, 0.3, -0.3, 0.6, -0.6]) {
      const flip = n.dir !== 0 && dir !== n.dir;
      if (flip && n.flips >= 4) continue;
      M.x = n.x; M.z = n.z; M.yaw = n.yaw;
      arc(M, steer, dir * STEP, hl);
      const { x, z, yaw } = M;
      const loose = n.g < 4;
      if (!free((x + n.x) / 2, (z + n.z) / 2, n.yaw, loose) || !free(x, z, yaw, loose)) continue;
      const m: N = { x, z, yaw, dir, steer, up: n, flips: n.flips + (flip ? 1 : 0), g: n.g + STEP * (dir < 0 ? 1.8 : 1) + (flip ? 5 : 0) + Math.abs(steer - n.steer) };
      if (seen.has(key(m)) || m.g > 70) continue;
      heap.push(m.g + 1.6 * Math.max(0, goal(x, z, -Math.sin(yaw), -Math.cos(yaw))), nodes.length);
      nodes.push(m);
    }
  }
  if (!best || (bestH > 0 && bestH > h0 - 8)) return null;
  const out: Arc[] = [];
  for (let n = best; n.up; n = n.up) out.push({ steer: n.steer, dir: n.dir as 1 | -1, len: STEP, x: n.x, z: n.z, yaw: n.yaw });
  return out.reverse();
}

export function arc(p: { x: number; z: number; yaw: number }, steer: number, d: number, hl: number) {
  const wb = hl * 1.2, turn = (d * Math.tan(steer)) / wb, mid = p.yaw + turn / 2;
  const bx = p.x + Math.sin(p.yaw) * wb * 0.5 - Math.sin(mid) * d, bz = p.z + Math.cos(p.yaw) * wb * 0.5 - Math.cos(mid) * d;
  p.yaw = wrap(p.yaw + turn); p.x = bx - Math.sin(p.yaw) * wb * 0.5; p.z = bz - Math.cos(p.yaw) * wb * 0.5;
}
