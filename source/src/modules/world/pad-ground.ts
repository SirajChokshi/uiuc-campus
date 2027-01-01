
import type { Bounds, XZ } from '../../core/data.ts';
import type { Zone } from './areas.ts';
import type { Out } from './build-roads.ts';
import type { Patch } from './grounds.ts';
import type { Model } from './model.ts';
import { SLAB, surf } from './surfaces.ts';
import { isShare } from './traits.ts';
import { Grid, bbox, cellKey, clipHalf } from './util.ts';

const PAD_STRIDE = 6;
export const PAD_PLAIN = 0, PAD_LOW = 1, PAD_LINK = 2;
const LOOK = [[0.0185, 3], [0.0172, 2], [0.0176, 2]] as const;
const KEY = 'concrete', CONCRETE = surf('sidewalk', KEY);

export const isSoft = (k: string) => k === 'grass' || k === 'dirt' || k === 'mulch';

export interface Pad extends Patch { x: number; z: number; c: number; s: number; hu: number; hv: number; kind: number }

interface Laid { by: Map<Zone, Pad>; grid: Grid<[Zone, Pad]> }
const laid = new WeakMap<Model, Laid>();
export const padOf = (M: Model, z: Zone) => laid.get(M)?.by.get(z);

export const cornersOf = (p: Pick<Pad, 'x' | 'z' | 'c' | 's' | 'hu' | 'hv'>, more = 0): XZ[] =>
  ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => { const u = a * (p.hu + more), v = b * (p.hv + more); return [p.x + u * p.c + v * p.s, p.z - u * p.s + v * p.c]; });

function padAt(M: Model, x: number, z: number): Zone | undefined {
  const l = laid.get(M)?.grid.at(x, z);
  if (l) for (let i = 0; i < l.length; i++) {
    const p = l[i][1], dx = x - p.x, dz = z - p.z;
    if (Math.abs(dx * p.c - dz * p.s) <= p.hu && Math.abs(dx * p.s + dz * p.c) <= p.hv) return l[i][0];
  }
  return undefined;
}
export const overPad = (M: Model, key: string, x: number, z: number) => (isSoft(key) && padAt(M, x, z) ? KEY : key);

export function addPads(M: Model, more: readonly number[]): Pad[] {
  const was = M.input.pads ?? new Float64Array(0), all = new Float64Array(was.length + more.length);
  all.set(was); all.set(more, was.length);
  M.input.pads = all;
  return layPads(M, was.length);
}

export function overPads(M: Model, a: XZ, b: XZ, c: XZ) {
  const l = laid.get(M);
  if (!l?.by.size) return false;
  const x0 = Math.min(a[0], b[0], c[0]), x1 = Math.max(a[0], b[0], c[0]), z0 = Math.min(a[1], b[1], c[1]), z1 = Math.max(a[1], b[1], c[1]);
  return l.grid.some((x0 + x1) / 2, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0) / 2, ([q]) => q.b.minX < x1 && q.b.maxX > x0 && q.b.minZ < z1 && q.b.maxZ > z0);
}

export function layPads(M: Model, from?: number): Pad[] {
  const list = M.input.pads, out: Pad[] = [];
  if (!list || (laid.has(M) && from === undefined)) return out;
  const L: Laid = laid.get(M) ?? { by: new Map(), grid: new Grid(16) }, G = M.zones.grid, first = L.by.size;
  laid.set(M, L);
  for (let i = from ?? 0; i + PAD_STRIDE <= list.length; i += PAD_STRIDE) {
    const shape = { x: list[i], z: list[i + 1], c: Math.cos(list[i + 2]), s: Math.sin(list[i + 2]), hu: list[i + 3], hv: list[i + 4] };
    const poly = [cornersOf(shape)], b = bbox(poly[0]), kind = list[i + 5];
    const pad: Pad = { ...shape, kind, id: `pad:${first + out.length}`, polygon: poly, clear: true, trees: true, poured: true, surface: KEY, border: 0, order: 0 };
    const zone: Zone = { a: { id: pad.id, kind: 'plaza', polygon: poly }, poly, b, size: 4 * pad.hu * pad.hv, s: CONCRETE, pri: 5.9, lift: LOOK[kind][0], water: false, level: NaN, hard: true, sport: '', patch: pad, box: { cx: pad.x, cz: pad.z, ux: pad.c, uz: -pad.s, hl: pad.hu, hw: pad.hv } };
    L.by.set(zone, pad); L.grid.addB([zone, pad], b); out.push(pad);
    M.zones.list.push(zone); M.patches.push(pad);
    for (let a = Math.floor(b.minX / G.size); a <= Math.floor(b.maxX / G.size); a++) for (let e = Math.floor(b.minZ / G.size); e <= Math.floor(b.maxZ / G.size); e++) {
      const k = cellKey(a, e), cell = G.cells.get(k) ?? G.cells.set(k, []).get(k)!;
      let at = cell.length;
      while (at > 0 && cell[at - 1].pri >= 6 && !isSoft(cell[at - 1].s.key)) at--;
      cell.splice(at, 0, zone);
    }
  }
  if (out.length && from === undefined) for (const it of M.F.items) if (it.kind === 'bike_rack' && !it.fixed && isShare(it.src)) {
    const zn = padAt(M, it.x, it.z), g = M.t.at(it.x, it.z);
    if (zn && it.y < g + zn.lift + 0.01 && it.y > g - 0.1) it.y = g + zn.lift + 0.02;
  }
  return out;
}

export function buildPad(o: Out, z: Zone, p: Pad, b: Bounds) {
  if (o.lod === 2) return;
  const g = o.g, [lift, bias] = LOOK[p.kind];
  const fit = (h: number) => Math.max(1, Math.round((2 * h) / SLAB)) * SLAB, su = fit(p.hu), sv = fit(p.hv), u0 = ((Math.abs(Math.round(p.x) * 7 + Math.round(p.z) * 13) % 32) + 1) * SLAB;
  let poly = z.poly[0].map(([x, y], i) => [x, y, u0 + (i === 1 || i === 2 ? su : 0), i >= 2 ? sv : 0, lift]);
  if (z.b.minX < b.minX || z.b.maxX > b.maxX || z.b.minZ < b.minZ || z.b.maxZ > b.maxZ) poly = clipHalf(clipHalf(clipHalf(clipHalf(poly, 1, 0, b.minX), -1, 0, -b.maxX), 0, 1, b.minZ), 0, -1, -b.maxZ);
  g.use(z.s.layer, z.s.tint, 1, bias);
  const tol = g.tol;
  g.tol = o.lod > 0 ? 0.03 : 0;
  g.drape(poly);
  g.tol = tol;
}
