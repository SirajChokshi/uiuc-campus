import type { XZ } from '../../../core/data.ts';
import { clamp, rCenter, rd, rw, segDist } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { Door, PRoom, Plan, Wall } from '../plan.ts';
import { compass } from './spec.ts';

const HALF = 0.08;
export type Side = { w: Wall; n: XZ; off: number; len: number; at: (t: number, inset?: number) => XZ };
export interface Spot2 { x: number; z: number; n: XZ; w: Wall; t: number }

const into = (d: Door, i: number): XZ => (d.a === i ? d.n : [-d.n[0], -d.n[1]]);

export function wayIn(plan: Plan, r: PRoom): Door | undefined {
  const score = (d: Door) => { const o = plan.rooms[d.a === r.i ? d.b : d.a]; return (d.kind === 'exit' ? 100 : 0) + (o && isCirculation(o.kind) ? 20 : 0) + Math.min(d.w, 10) + (plan.exits.some((e) => e.door === d && e.out.main) ? 50 : 0); };
  return r.doors.reduce<Door | undefined>((m, d) => (!m || score(d) > score(m) ? d : m), undefined);
}
export function heading(plan: Plan, r: PRoom): XZ {
  const d = wayIn(plan, r);
  if (!d) return rw(r.inner) > rd(r.inner) ? [1, 0] : [0, 1];
  const n = into(d, r.i);
  return Math.abs(n[0]) > Math.abs(n[1]) ? [Math.sign(n[0]), 0] : [0, Math.sign(n[1])];
}

export function toward(plan: Plan, r: PRoom, on: string | undefined): XZ | null {
  const [fx, fz] = heading(plan, r);
  switch (on) {
    case 'opposite_entrance': return [fx, fz];
    case 'entrance': return [-fx, -fz];
    case 'right': return [-fz, fx];
    case 'left': return [fz, -fx];
  }
  const c = compass(on);
  if (!c) return null;
  const { c: k, s } = plan.frame;
  return [c[0] * k - c[1] * s, c[0] * s + c[1] * k];
}

export function sideOf(r: PRoom, w: Wall): Side {
  const sg = w.left === r.i ? 1 : -1, off = w.left < 0 || w.right < 0 ? 0 : HALF, n: XZ = [-w.dz * sg, w.dx * sg];
  return { w, n, off, len: w.len, at: (t, inset = 0) => [w.a[0] + w.dx * t + n[0] * (off + inset), w.a[1] + w.dz * t + n[1] * (off + inset)] };
}

export function sides(plan: Plan, r: PRoom, on: string | undefined, only?: (w: Wall) => boolean): Side[] {
  const d = toward(plan, r, on), [cx, cz] = rCenter(r.box);
  const list = r.walls.filter((w) => w.len > 0.8 && (!only || only(w))).map((w) => sideOf(r, w));
  if (!d) return list.sort((a, b) => b.len - a.len);
  const far = (s: Side) => { const m = s.at(s.len / 2); return (m[0] - cx) * d[0] + (m[1] - cz) * d[1]; };
  return list.filter((s) => -(s.n[0] * d[0] + s.n[1] * d[1]) > 0.7).sort((a, b) => far(b) * 0.5 + Math.min(b.len, 14) - far(a) * 0.5 - Math.min(a.len, 14));
}
export function accentWalls(plan: Plan, r: PRoom, on: string): Set<Wall> {
  const d = toward(plan, r, on), list = sides(plan, r, on);
  if (!d || !list.length) return new Set();
  const [cx, cz] = rCenter(r.box), far = (s: Side) => { const m = s.at(s.len / 2); return (m[0] - cx) * d[0] + (m[1] - cz) * d[1]; }, f0 = far(list[0]);
  return new Set(list.filter((s) => Math.abs(far(s) - f0) < 1.2).map((s) => s.w));
}

export function edge(r: PRoom, d: XZ, inset = 0): { at: XZ; n: XZ; span: number } {
  const [cx, cz] = rCenter(r.inner), alongX = Math.abs(d[0]) > Math.abs(d[1]);
  const half = (alongX ? rw(r.inner) : rd(r.inner)) / 2 - inset, k = Math.sign(alongX ? d[0] : d[1]) || 1;
  return alongX ? { at: [cx + k * half, cz], n: [-k, 0], span: rd(r.inner) } : { at: [cx, cz + k * half], n: [0, -k], span: rw(r.inner) };
}

export const clearAt = (w: Wall, t: number, half: number, y0 = 0, y1 = 99) => t - half >= -0.01 && t + half <= w.len + 0.01 && !w.cuts.some((c) => c.t0 < t + half && c.t1 > t - half && c.y0 < y1 && c.y1 > y0);

export function wallNear(list: Side[], goal: XZ, need: number, y0 = 0, y1 = 99, free: (p: XZ) => boolean = () => true): Spot2 | null {
  let best: Spot2 | null = null, bs = Infinity;
  for (const s of list) {
    if (s.len < need) continue;
    const t0 = clamp(segDist(goal[0], goal[1], s.w.a, s.w.b).t * s.len, need / 2, s.len - need / 2);
    const steps = Math.min(40, Math.ceil(s.len / 0.6));
    for (let i = 0; i <= steps * 2; i++) {
      const t = t0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.6;
      if (!clearAt(s.w, t, need / 2, y0, y1)) continue;
      const p = s.at(t), v = Math.hypot(p[0] - goal[0], p[1] - goal[1]);
      if (v < bs && free(p)) { bs = v; best = { x: p[0], z: p[1], n: s.n, w: s.w, t }; }
      if (v < bs + 0.01 && free(p)) break;
    }
  }
  return best;
}
