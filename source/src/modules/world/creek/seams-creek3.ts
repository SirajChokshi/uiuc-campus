import type { Item } from '../props.ts';
import type { Creek } from './build.ts';
import { footing } from './seams-creek2.ts';
import type { PiledFace } from './seams-creek2-rim.ts';

export function rowsOf(nu: number, nv: number, at: (t: number, v: number) => number[]): number[][][] {
  return Array.from({ length: nu + 1 }, (_, i) => Array.from({ length: nv + 1 }, (_, j) => at(i / nu, j / nv)));
}

export function footingOver(c: Creek, nu: number, nv: number, at: (t: number, v: number) => number[]) {
  footing(c, rowsOf(nu, nv, at));
}

export interface WallNode { s: number; x: number; z: number; ox: number; oz: number; L: number; top: number; rim: number; bank: number; u: number }

export function faceAlong(at: (s: number) => WallNode, right: boolean, seed: number): PiledFace {
  const n0 = at(0), g = right ? 1 : -1;
  return {
    path: { at: (u) => { const n = at(u); return { x: n.x, z: n.z, nx: -n.ox, nz: -n.oz, tx: n.oz * g, tz: -n.ox * g }; } },
    water: (u) => at(u).L, top: (u) => at(u).top, crest: (u) => at(u).rim, bank: (u) => at(u).bank,
    seed, base: n0.u - n0.s,
  };
}

export function openRuns(i0: number, i1: number, open: (i: number) => boolean): [number, number][] {
  const out: [number, number][] = [];
  for (let i = i0; i < i1; i++) {
    if (!open(i)) continue;
    const last = out[out.length - 1];
    if (last && last[1] === i) last[1] = i + 1; else out.push([i, i + 1]);
  }
  return out;
}

export function itemsIn(c: Creek, x0: number, z0: number, x1: number, z1: number): Item[] {
  return c.M.F.items.filter((it) => !it.fixed && it.x > x0 && it.x < x1 && it.z > z0 && it.z < z1);
}
