import type { XZ } from '../../../core/data.ts';
import { place, type Station } from '../fuel/plan.ts';
import { obb } from '../util.ts';

export interface CanopyFrame {
  c: XZ; u: XZ; v: XZ; hu: number; hv: number;
  rows: number[];
  posts: number[];
}

export const toWorld = (f: CanopyFrame, u: number, v: number): XZ => [f.c[0] + f.u[0] * u + f.v[0] * v, f.c[1] + f.u[1] * u + f.v[1] * v];
export const toFrame = (f: CanopyFrame, [x, z]: XZ): XZ => [(x - f.c[0]) * f.u[0] + (z - f.c[1]) * f.u[1], (x - f.c[0]) * f.v[0] + (z - f.c[1]) * f.v[1]];

function gather(list: number[], gap: number): number[] {
  const groups: number[][] = [];
  for (const x of [...list].sort((a, b) => a - b)) {
    const g = groups[groups.length - 1];
    if (g && x - g[0] < gap) g.push(x); else groups.push([x]);
  }
  return groups.map((g) => g.reduce((a, b) => a + b, 0) / g.length);
}

export function canopyFrame(s: Station, ring: XZ[] = s.roof): CanopyFrame {
  const o = obb(ring), a: XZ = [o.ux, o.uz], b: XZ = [-o.uz, o.ux], first = s.islands[0];
  let u = a;
  if (first) {
    const d: XZ = [Math.sin(first.yaw), Math.cos(first.yaw)], k = Math.abs(d[0] * a[0] + d[1] * a[1]);
    u = k > 0.98 ? a : k < 0.2 ? b : d;
  }
  const f: CanopyFrame = { c: [o.cx, o.cz], u, v: [-u[1], u[0]], hu: 0, hv: 0, rows: [], posts: [] };
  const L = ring.map((p) => toFrame(f, p)), us = L.map((p) => p[0]), vs = L.map((p) => p[1]);
  const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
  f.c = toWorld(f, (u0 + u1) / 2, (v0 + v1) / 2); f.hu = (u1 - u0) / 2; f.hv = (v1 - v0) / 2;
  f.rows = gather(s.islands.map((i) => toFrame(f, i.at)[1]), 2.5).filter((v) => Math.abs(v) < f.hv - 0.8);
  f.posts = gather(s.islands.flatMap((i) => i.columns.map((c) => toFrame(f, place(i, 0, c))[0])), 2.5).filter((q) => Math.abs(q) < f.hu - 0.8);
  return f;
}

export function chords(f: CanopyFrame, ring: XZ[], at: number, across = false): [number, number][] {
  const k = across ? 0 : 1, L = ring.map((p) => toFrame(f, p)), hits: number[] = [];
  L.forEach((p, i) => {
    const q = L[(i + 1) % L.length];
    if ((p[k] > at) !== (q[k] > at)) hits.push(p[1 - k] + ((q[1 - k] - p[1 - k]) * (at - p[k])) / (q[k] - p[k]));
  });
  hits.sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < hits.length; i += 2) if (hits[i + 1] - hits[i] > 1) out.push([hits[i], hits[i + 1]]);
  return out;
}

export const sinkOf = (s: Station) => Math.min(0.6, (s.top - s.under) * 0.6);
export const RIM = 0.12;
export const PRIMER = 0x8e3b2c;
export const LINING = 0xa9adb0;

export interface Girder { a: XZ; b: XZ; h: number; w: number; main: boolean }

const even = (half: number, n: number) => Array.from({ length: n }, (_, i) => -half + ((i + 0.5) * 2 * half) / n);

function filled(lines: number[], half: number): number[] {
  const out = [...lines], ends = [-half, ...lines, half];
  for (let i = 1; i < ends.length; i++) {
    const gap = ends[i] - ends[i - 1], n = Math.floor(gap / 5.5);
    for (let j = 1; j <= n; j++) out.push(ends[i - 1] + (gap * j) / (n + 1));
  }
  return out.sort((a, b) => a - b);
}

export function girdersOf(s: Station, ring: XZ[] = s.roof): Girder[] {
  const f = canopyFrame(s, ring), sink = sinkOf(s), out: Girder[] = [];
  const rows = f.rows.length ? f.rows : even(f.hv, Math.max(1, Math.round((2 * f.hv) / 9)));
  const cross = f.posts.length >= 2 && f.posts.length <= 4 ? filled(f.posts, f.hu) : even(f.hu, Math.min(4, Math.max(2, Math.round((2 * f.hu) / 7))));
  const run = (at: number, main: boolean) => {
    for (const [p, q] of chords(f, ring, at, !main)) {
      const end = (t: number) => (main ? toWorld(f, t, at) : toWorld(f, at, t));
      out.push({ a: end(p + RIM * 0.5), b: end(q - RIM * 0.5), h: sink * (main ? 0.75 : 0.5), w: main ? 0.3 : 0.22, main });
    }
  };
  for (const v of rows) run(v, true);
  for (const u of cross) run(u, false);
  return out;
}
