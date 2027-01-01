import type { Bounds, XZ } from '../../../core/data.ts';
import { Paved } from '../cuts/paved.ts';
import { SEG } from '../ground-index.ts';
import type { Street } from '../layout.ts';
import type { Model } from '../model.ts';
import { applyMoves, type Move } from '../pathclear/apply.ts';
import type { Item } from '../props.ts';
import { bbox } from '../util.ts';

export interface Held {
  terraces(x: number, z: number): boolean;
  deck(st: Street): boolean;
  dry(st: Street): boolean;
}

const held = new WeakMap<Model, Held>();
export const hold = (M: Model, h: Held) => { held.set(M, h); };
export const heldBy = (M: Model): Held | undefined => held.get(M);

const moves = new WeakMap<Model, { list: Move[]; gone: Set<Item> }>();
export const furnish = (M: Model, list: Move[], gone: Set<Item>) => { if (list.length || gone.size) moves.set(M, { list, gone }); };
export function refurnish(M: Model, lib?: { clear(M: Model, moves: readonly Move[]): number }): number[] {
  const f = moves.get(M);
  if (!f) return [];
  moves.delete(M);
  const was = M.input.cleared;
  if (f.list.length) { if (lib) lib.clear(M, f.list); else applyMoves(M, f.list); }
  M.input.cleared = was;
  return f.gone.size ? M.F.items.flatMap((it, i) => (f.gone.has(it) && !it.off ? ((it.off = true), [i]) : [])) : [];
}

const dropped = new WeakSet<Street>();
export const deckGone = (st: Street) => dropped.has(st);
export function dropDeck(M: Model, st: Street) {
  dropped.add(st);
  const L = M.L, X = L.flat;
  if (X) for (let k = 0; k < X.owner.length; k++) if (X.streets[X.owner[k]] === st) X.f[k * SEG + 6] = -1;
  for (const [key, l] of L.cover.cells) if (l.some((c) => c.st === st)) L.cover.cells.set(key, l.filter((c) => c.st !== st));
}

const curbless = new WeakMap<Model, { p: Paved; b: Bounds }>();
export function clearCurbs(M: Model, ring: XZ[]) {
  let c = curbless.get(M);
  if (!c) curbless.set(M, (c = { p: new Paved(), b: { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity } }));
  const r = bbox(ring), b = c.b;
  c.p.add(ring);
  b.minX = Math.min(b.minX, r.minX); b.minZ = Math.min(b.minZ, r.minZ); b.maxX = Math.max(b.maxX, r.maxX); b.maxZ = Math.max(b.maxZ, r.maxZ);
}
export function curbLeft(M: Model, a: XZ, b: XZ, nx: number, nz: number, w: number, whole: [number, number][]): [number, number][] {
  const left = M.cuts ? M.cuts.paved.clear(a, b, nx, nz, w) : whole, mine = curbless.get(M);
  if (!mine) return left;
  const m = Math.abs(w) + 1, o = mine.b;
  if (Math.max(a[0], b[0]) < o.minX - m || Math.min(a[0], b[0]) > o.maxX + m || Math.max(a[1], b[1]) < o.minZ - m || Math.min(a[1], b[1]) > o.maxZ + m) return left;
  const keep = mine.p.clear(a, b, nx, nz, w);
  return left.flatMap(([s0, s1]) => keep.map(([t0, t1]): [number, number] => [Math.max(s0, t0), Math.min(s1, t1)]).filter(([u, v]) => v > u));
}
