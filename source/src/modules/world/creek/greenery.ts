import type { Bounds, XZ } from '../../../core/data.ts';
import type { Layout, Plant, Tree } from '../../nature/layout.ts';
import type { Copy } from '../../nature/realism/planting-beds.ts';
import { SIZE } from '../../nature/realism/planting-grow.ts';
import type { Late, Worn } from '../../nature/roadside.ts';
import { SPECIES } from '../../nature/species.ts';
import { Grid, bbox, hash2, inRing } from '../util.ts';

export type Species = 'oak' | 'maple' | 'elm' | 'ginkgo' | 'locust' | 'spruce' | 'pine' | 'redbud' | 'cypress';
export type PlantKind = 'shrub' | 'hedge' | 'flowers' | 'grasses' | 'prairie' | 'cover' | 'tuft';
export type PlantUse = 'evergreen' | 'round' | 'accent' | 'bloom' | 'border' | 'shade' | 'native';

export interface TreeEdit {
  id: string; x: number; y: number; z: number; height: number; radius: number; species: string;
  remove(): void;
  move(x: number, z: number, y?: number): void;
  replace(o: { species?: Species; height?: number }): void;
  add(x: number, z: number, o?: { species?: Species; height?: number; y?: number }): void;
}

export interface Greenery {
  edits: { b: Bounds; has(x: number, z: number): boolean; f(t: TreeEdit): void; ground(x: number, z: number): number }[];
  seat?: (x: number, z: number) => number;
  fell: ({ x: number; z: number; r: number } | { ring: XZ[] })[];
  move: { x: number; z: number; r: number; toX: number; toZ: number; y: number }[];
  trees: { x: number; y: number; z: number; species?: Species; height?: number }[];
  plants: Plant[];
  copies: Copy[];
  bare: XZ[][];
  floor?: (x: number, z: number) => number;
}
export const greenery = (): Greenery => ({ edits: [], fell: [], move: [], trees: [], plants: [], copies: [], bare: [] });
export const anyGreen = (g: Greenery) => !!(g.floor || g.edits.length || g.fell.length || g.move.length || g.trees.length || g.plants.length || g.copies.length || g.bare.length);

let current: Greenery | undefined;
export const offerGreenery = (g: Greenery) => { current = anyGreen(g) ? g : undefined; };

interface Dressed { worn: Worn[]; fits: Float32Array; late: Late; felled: ReadonlySet<number> }
const TILE = 64, tile = (x: number, z: number) => `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`;
const inside = (rings: XZ[][]) => {
  const g = new Grid<{ r: XZ[]; b: Bounds }>(32);
  for (const r of rings) { const b = bbox(r); g.addB({ r, b }, b); }
  return (x: number, z: number) => { const l = g.at(x, z); for (let i = 0; i < l.length; i++) { const { r, b } = l[i]; if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && inRing(r, x, z)) return true; } return false; };
};

export function tendTrees<D extends Dressed>(L: Layout, d: D, g = current): D {
  if (!g) return d;
  const T = L.trees, n = T.length, F = n ? d.fits.length / n : 8, gone = d.felled as Set<number>, held = new Set<number>();
  const put = (t: Tree, x: number, y: number, z: number) => { L.grid.remove(t, t.x, t.z); t.x = x; t.y = y; t.z = z; L.grid.add(t, x, z); held.add(t.i); };
  for (const m of g.move) {
    const t = L.near(m.x, m.z, m.r).filter((q) => !held.has(q.i)).sort((a, b) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z))[0];
    if (t) put(t, m.toX, m.y, m.toZ);
  }
  const grown = g.trees.slice();
  for (const e of g.edits) for (const t of T) {
    if (t.x < e.b.minX - 40 || t.x > e.b.maxX + 40 || t.z < e.b.minZ - 40 || t.z > e.b.maxZ + 40 || gone.has(t.i) || held.has(t.i) || !e.has(t.x, t.z)) continue;
    try {
      e.f({ id: t.id, x: t.x, y: t.y, z: t.z, height: t.height, radius: t.radius, species: SPECIES[t.sp]?.id ?? '',
        remove: () => { L.grid.remove(t, t.x, t.z); gone.add(t.i); },
        move: (x, z, y = e.ground(x, z)) => put(t, x, y, z),
        replace: (o) => {
          const seat = g.seat ? g.seat(t.x, t.z) : NaN;
          grown.push({ x: t.x, y: Number.isNaN(seat) || held.has(t.i) ? t.y : seat, z: t.z, species: o.species ?? (SPECIES[t.sp]?.id as Species), height: o.height ?? t.height });
          L.grid.remove(t, t.x, t.z); gone.add(t.i);
        },
        add: (x, z, o = {}) => { grown.push({ x, y: o.y ?? e.ground(x, z), z, species: o.species, height: o.height }); } });
    } catch (err) { console.warn('[creek] tree edit failed', err); }
  }
  const spots = new Grid<{ x: number; z: number; r: number }>(32);
  for (const f of g.fell) if (!('ring' in f)) spots.add(f, f.x - f.r, f.z - f.r, f.x + f.r, f.z + f.r);
  const rings = inside(g.fell.flatMap((f) => ('ring' in f ? [f.ring] : [])));
  for (const t of T) {
    if (gone.has(t.i) || held.has(t.i)) continue;
    const seat = g.seat ? g.seat(t.x, t.z) : NaN;
    if ((Number.isNaN(seat) && g.floor && !Number.isNaN(g.floor(t.x, t.z))) || rings(t.x, t.z) || spots.at(t.x, t.z).some((f) => Math.hypot(f.x - t.x, f.z - t.z) < f.r)) { L.grid.remove(t, t.x, t.z); gone.add(t.i); }
    else if (!Number.isNaN(seat)) t.y = seat;
  }
  const worn = d.worn.slice(), fits = new Float32Array((n + grown.length) * F);
  fits.set(d.fits);
  const kinds = new Map<number, Tree[]>(), every: Tree[] = [];
  if (grown.length) for (let i = 0; i < n; i++) {
    if (gone.has(i) || worn[i].shaped || worn[i].lift) continue;
    every.push(T[i]);
    const l = kinds.get(T[i].sp); if (l) l.push(T[i]); else kinds.set(T[i].sp, [T[i]]);
  }
  grown.forEach((a, k) => {
    const sp = a.species ? SPECIES.findIndex((s) => s.id === a.species) : -1;
    let src: Tree | undefined, best = Infinity;
    for (const t of sp >= 0 ? kinds.get(sp) ?? [] : every) {
      const h = a.height ? Math.abs(t.height - a.height) * 40 : 0;
      if (h >= best || Math.abs(t.x - a.x) + h >= best || Math.abs(t.z - a.z) + h >= best) continue;
      const c = Math.hypot(t.x - a.x, t.z - a.z) + h;
      if (c < best) { best = c; src = t; }
    }
    src ??= T.find((t) => !gone.has(t.i));
    if (!src) return;
    const w = worn[src.i], k2 = a.height ? Math.min(1.6, Math.max(0.6, a.height / src.height)) : 1, r = hash2(Math.round(a.x * 10), Math.round(a.z * 10), k);
    const t: Tree = { ...src, id: `creek:${k}`, x: a.x, y: a.y, z: a.z, height: src.height * k2, radius: src.radius * k2, trunk: src.trunk * k2, yaw: r * 6.283, seed: r, source: 'data', i: T.length, roll: 1e6 + k, known: true };
    T.push(t); L.grid.add(t, t.x, t.z); held.add(t.i);
    worn.push({ model: w.model, wide: w.wide * k2, tall: w.tall * k2, lift: 0 });
  });
  const bare = inside(g.bare), byTile = new Map<string, Plant[]>();
  const groups = new Map<string, Plant & { exact: Copy[] }>();
  for (const c of g.copies) {
    if (!SIZE[c.kind]) continue;
    const k = `${Math.floor(c.x / 4)},${Math.floor(c.z / 4)}`, had = groups.get(k);
    if (had) had.exact.push(c); else groups.set(k, { kind: 'grasses', x: c.x, y: c.y, z: c.z, yaw: 0, sx: 0.8, sy: 0.6, sz: 0.8, seed: c.seed, tone: 0, exact: [c] });
  }
  for (const p of [...g.plants, ...groups.values()]) { const key = tile(p.x, p.z), l = byTile.get(key); if (l) l.push(p); else byTile.set(key, [p]); }
  L.tend = (list, i, j) => {
    for (const p of list) if (bare(p.x, p.z) || (g.floor && !Number.isNaN(g.floor(p.x, p.z)))) p.hidden = true;
    if (i === undefined || j === undefined) return;
    for (const p of byTile.get(`${i},${j}`) ?? []) {
      const q = { ...p };
      if ((q.kind === 'prairie' || q.kind === 'cover' || q.kind === 'tuft') && !L.dressing.kinds.has(q.kind)) { if (q.kind === 'tuft') continue; q.kind = 'grasses'; q.sy = Math.max(q.sy, 0.4); }
      list.push(q);
    }
  };
  const late: Late = (i, f, final) => (gone.has(i) ? null : held.has(i) ? worn[i] : d.late(i, f, final));
  return { ...d, worn, fits, late, felled: gone };
}
