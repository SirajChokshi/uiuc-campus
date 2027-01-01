import type { Model } from '../model.ts';
import type { Solid } from '../realism/trails-fields.ts';
import type { Kit } from '../realism/trails-mesh.ts';

export interface Goal {
  x: number; y: number; z: number; yaw: number;
  w: number; h: number; top: number; depth: number; hockey: boolean;
  back: number;
  walls: { x: number; z: number }[];
}

const surveyed = new WeakMap<Model, Map<string, Goal>>();

export function noteGoal(M: Model, k: Kit, w: number, h: number, top: number, depth: number, hockey: boolean, nets: Solid[]) {
  let all = surveyed.get(M);
  if (!all) surveyed.set(M, (all = new Map()));
  const walls: Goal['walls'] = nets.map((q) => ({ x: q.x, z: q.z }));
  for (const s of [-1, 1]) { const p = k.P((s * w) / 2, 0, 0); walls.push({ x: p[0], z: p[2] }); }
  const v = Math.min(1, 1.1 / h), back = top > 0.1 ? depth + (top - depth) * v ** 1.5 : depth * (1 - v);
  all.set(`${k.ox.toFixed(2)},${k.oz.toFixed(2)}`, { x: k.ox, y: k.oy, z: k.oz, yaw: Math.atan2(k.sn, k.c), w, h, top, depth, hockey, back, walls });
}

export const goalsOf = (M: Model): Goal[] => [...(surveyed.get(M)?.values() ?? [])];
