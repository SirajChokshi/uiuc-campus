import { place, raised, type Hull, type HullMesh, type Pose } from '../../../nature/canopy.ts';
import { reshape } from '../../../nature/fit.ts';
import { packLift, remap, unpackLift, type Kind, type Worn } from '../../../nature/roadside.ts';
import type { Haunt } from '../../../nature/realism/sctrees-area.ts';

export type TreeModel = Kind & { hull?: Hull; meshes?: HullMesh[]; authored?: Kind['authored'] & { id?: string; haunt?: Haunt } };

const BODY = 0.4;
const SAMPLES = 1200, SECT = 12, BANDS = 16, TURN = (Math.PI * 2) / SECT;
export const sectorOf = (x: number, z: number) => ((Math.floor(Math.atan2(z, x) / TURN) % SECT) + SECT) % SECT;

export interface Foliage {
  pts: Float32Array;
  foot: number; reach: number;
  cost: number;
  env: Float32Array; top: number;
}

export function envAt(f: Foliage, y: number, s: number) {
  const b = Math.floor((y / f.top) * BANDS);
  if (b < 0 || b >= BANDS) return 0;
  return f.env[b * SECT + s];
}

export function foliageOf(list: readonly HullMesh[]): Foliage | null {
  const seen = new Set<ArrayLike<number>>(), meshes = list.filter((m) => m.pos.length && !seen.has(m.pos) && !!seen.add(m.pos));
  let cost = 0, leaves = 0;
  for (const { pos: P, tint: T, idx } of meshes) {
    cost += (idx ? idx.length : P.length / 3) / 3;
    for (let i = 0; i < P.length / 3; i++) if (!T || T[i * 4 + 3] > 0) leaves++;
  }
  if (leaves < 20) return null;
  const all: number[][] = [], step = Math.max(1, Math.floor(leaves / 6000));
  let n = 0;
  for (const { pos: P, tint: T, card: C } of meshes) for (let i = 0; i < P.length / 3; i++) {
    if (T && !(T[i * 4 + 3] > 0)) continue;
    if (n++ % step) continue;
    const k = C ? 1 - BODY : 0;
    all.push([P[i * 3] - (C ? C[i * 4] * k : 0), P[i * 3 + 1] - (C ? C[i * 4 + 1] * k : 0), P[i * 3 + 2] - (C ? C[i * 4 + 2] * k : 0)]);
  }
  all.sort((a, b) => a[1] - b[1]);
  const count = Math.min(SAMPLES, all.length), pts = new Float32Array(count * 3);
  let reach = 0;
  for (let i = 0; i < count; i++) {
    const p = all[Math.floor(((i + 0.5) * all.length) / count)];
    pts.set(p, i * 3);
    reach = Math.max(reach, Math.hypot(p[0], p[2]));
  }
  const top = Math.max(0.5, all[all.length - 1][1] + 0.01), cells: number[][] = Array.from({ length: SECT * BANDS }, () => []);
  for (const p of all) cells[Math.max(0, Math.min(BANDS - 1, Math.floor((p[1] / top) * BANDS))) * SECT + sectorOf(p[0], p[2])].push(Math.hypot(p[0], p[2]));
  const env = Float32Array.from(cells, (c) => (c.length < 2 ? 0 : c.sort((a, b) => a - b)[Math.floor(c.length * 0.85)]));
  return { pts, foot: Math.max(0, all[Math.floor(all.length * 0.03)][1]), reach, cost, env, top };
}

export const SUNK = 0.05;

export function poseOf(h: Hull, x: number, y: number, z: number, yaw: number, seed: number, w: Pick<Worn, 'wide' | 'tall' | 'lift'>): Pose {
  return { x, y: y - SUNK, z, yaw, wide: w.wide, tall: w.tall, seed: Math.fround(seed), bend: remap(h.form ?? { base: 0, span: h.top }, w.tall, w.lift) };
}

export const unraised = (m: readonly [number, number, number], h: number) => (h <= 0 ? h : h < m[1] ? (h * m[0]) / m[1] : m[0] + ((h - m[1]) * (m[2] - m[0])) / (m[2] - m[1]));

export function depthIn(h: Hull, f: Foliage, p: Pose, fit: Float32Array, ox: number, y: number, oz: number) {
  const raw = unraised(p.bend, y), r = Math.hypot(ox, oz);
  if (r < 1e-3) return envAt(f, raw / p.tall, 0) > 0 ? f.reach * p.wide : -Infinity;
  const ux = ox / r, uz = oz / r, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  const e = envAt(f, raw / p.tall, sectorOf(ux * c - uz * s, ux * s + uz * c));
  if (!e) return -Infinity;
  place(h, p, (ux * c - uz * s) * e, raw / p.tall, (ux * s + uz * c) * e, o);
  const [x, z] = fit[4] || fit[5] ? reshape(fit, 0, o[0], o[3], o[2]) : o;
  return x * ux + z * uz - r;
}

const o = [0, 0, 0, 0];
export function drawn(h: Hull, f: Foliage, p: Pose, fit: Float32Array, i: number, out: number[]) {
  place(h, p, f.pts[i * 3], f.pts[i * 3 + 1], f.pts[i * 3 + 2], o);
  if (fit[4] || fit[5]) { const [x, z] = reshape(fit, 0, o[0], o[3], o[2]); out[0] = x; out[2] = z; } else { out[0] = o[0]; out[2] = o[2]; }
  out[1] = o[1]; out[3] = o[3];
  return out;
}

export interface Strain { stretch: number; depth: number; share: number }

export function kneeOf(h: Hull, f: Foliage, tall: number) {
  const base = h.form && h.form.base > 0 ? h.form.base : f.foot;
  return Math.min(12, Math.max(0.5, Math.round(base * tall * 20) / 20));
}

export function stretchOf(h: Hull, f: Foliage, tall: number, lift: number) {
  if (!(lift > 0)) return 1;
  const knee = kneeOf(h, f, tall), [b, to] = unpackLift(lift);
  return Math.max(raised(remap({ base: 0, span: h.top }, tall, lift), knee) / knee, b >= knee * 0.8 ? to / b : 0);
}

export function packedStretch(lift: number) {
  if (!(lift > 0)) return 1;
  const [b, to] = unpackLift(lift);
  return to / Math.max(b, 0.05);
}

export function highest(h: Hull, tall: number, knee: number, s: Strain) {
  const H = h.top * tall, usual = remap(h.form ?? { base: 0, span: h.top }, tall, 0);
  const was = h.form && h.form.base > 0 ? usual[1] : knee;
  return Math.min(12.5, H - 1, Math.max(was, Math.min(knee * s.stretch, H * s.share, H - (H - knee) * s.depth)));
}

export function liftWithin(h: Hull, f: Foliage, tall: number, s: Strain, ok: (lift: number) => boolean) {
  if (ok(0)) return 0;
  const knee = kneeOf(h, f, tall), H = h.top * tall, most = highest(h, tall, knee, s);
  const from = Math.max(knee, h.form && h.form.base > 0 ? remap(h.form, tall, 0)[1] : knee);
  let lo = Math.floor(from * 20), hi = Math.floor(most * 20 + 1e-6);
  if (hi <= lo) return -1;
  const at = (q: number) => packLift(knee, q / 20, H);
  if (!ok(at(hi))) return -1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ok(at(m))) hi = m; else lo = m; }
  return at(hi);
}
