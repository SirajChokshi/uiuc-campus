import type { Building } from '../../../core/data.ts';
import { boundsOf } from '../../../core/geo.ts';
import { fingerprint, type BakeTable, type Recorded } from '../../../core/hillclimb/sim/bake-table.ts';
import type { Variant } from '../catalog.ts';
import { CELL, Layout, type Item, type Kept } from '../layout.ts';
import type { Env } from '../site.ts';

export const TABLE = 'streetlife';
const REACH = 60;

export interface WallLink {
  open(id: string): boolean;
  authored(id: string): boolean;
  decked(id: string): boolean;
  deck(id: string): void;
}

type Disc = { x: number; z: number; r: number };
export interface Meta { keep: number[] }
export interface Entry { items: Item[]; walls: number[];   beds?: number[][] }

export function inputsOf(env: Env, variants: readonly Variant[], density: number) {
  const given = Object.keys(env).filter((k) => (env as unknown as Record<string, unknown>)[k] !== undefined).sort();
  return fingerprint([env.seed, density, variants, given, env.stops ?? [], env.patches?.length ?? 0, env.alleys?.taken.length ?? 0, env.alleys?.fences.length ?? 0, env.alleys?.bins?.length ?? 0, env.data.buildings?.length ?? 0]);
}

const flat = (keep: readonly Disc[] = []) => keep.flatMap((k) => [k.x, k.z, k.r]);
export const cellKey = (i: number, j: number) => `${i},${j}`;

export async function recordLayout(env: Env, variants: readonly Variant[], density: number, walls: WallLink, only?: (key: string) => boolean): Promise<Recorded> {
  const records: [string, Entry][] = [];
  let failed = false, beds: [Building, number[]][] = [];
  const watched: Env = {
    ...env,
    walls: (id) => { const w = env.walls!(id); if (!w && walls.open(id)) failed = true; return w; },
    planting: env.planting && ((b) => {
      const P = env.planting!(b);
      return { beds: P.beds, open: (l) => {
        if (l.some((p) => P.beds.find((q) => q.x === p.x && q.z === p.z) !== p)) failed = true;
        beds.push([b, l.flatMap((p) => [p.x, p.z])]);
        P.open(l);
      } };
    }),
  };
  const L = new Layout(watched, variants, density);
  let t = performance.now();
  for (const [i, j] of L.cells()) {
    const key = cellKey(i, j), owned = L.owned(i, j);
    if ((only && !only(key)) || owned.some((b) => walls.open(b.id) && walls.authored(b.id))) continue;
    failed = false; beds = [];
    const items = L.cell(i, j);
    if (!failed) {
      const e: Entry = { items, walls: owned.map((b) => (walls.open(b.id) ? 1 + (walls.decked(b.id) ? 2 : 0) : 0)) };
      if (beds.length) e.beds = beds.map(([b, l]) => [owned.indexOf(b), ...l]);
      records.push([key, e]);
    }
    if (performance.now() - t > 200) { await new Promise((ok) => setTimeout(ok, 0)); t = performance.now(); }
  }
  return { inputs: inputsOf(env, variants, density), meta: { keep: flat(env.keep) } satisfies Meta, records };
}

function changed(was: readonly number[], now: readonly number[]): Disc[] {
  const set = (l: readonly number[]) => { const m = new Map<string, Disc>(); for (let i = 0; i < l.length; i += 3) m.set(`${l[i]},${l[i + 1]},${l[i + 2]}`, { x: l[i], z: l[i + 1], r: l[i + 2] }); return m; };
  const a = set(was), b = set(now);
  return [...[...a].filter(([k]) => !b.has(k)), ...[...b].filter(([k]) => !a.has(k))].map(([, d]) => d);
}

export function serveLayout(t: BakeTable<Entry, Meta>, env: Env, walls: WallLink, stats: { served: number; live: number }): Kept {
  const moved = changed(t.meta.keep, flat(env.keep));
  const touched = (i: number, j: number, owned: Building[]) => {
    if (!moved.length) return false;
    let x0 = i * CELL, z0 = j * CELL, x1 = x0 + CELL, z1 = z0 + CELL;
    for (const b of owned) { const q = boundsOf(b.polygon[0]); x0 = Math.min(x0, q.minX); z0 = Math.min(z0, q.minZ); x1 = Math.max(x1, q.maxX); z1 = Math.max(z1, q.maxZ); }
    return moved.some((d) => Math.hypot(Math.max(x0 - d.x, 0, d.x - x1), Math.max(z0 - d.z, 0, d.z - z1)) < d.r + REACH);
  };
  const serve = (i: number, j: number, owned: Building[]) => {
    const e = t.get(cellKey(i, j));
    if (!e || e.walls.length !== owned.length || owned.some((b, n) => !!(e.walls[n] & 1) !== walls.open(b.id)) || touched(i, j, owned)) return undefined;
    const opens: (() => void)[] = [];
    for (const l of e.beds ?? []) {
      const P = env.planting!(owned[l[0]]), open: (typeof P.beds)[number][] = [];
      for (let k = 1; k < l.length; k += 2) {
        const p = P.beds.find((q) => q.x === l[k] && q.z === l[k + 1]);
        if (!p) return undefined;
        open.push(p);
      }
      opens.push(() => P.open(open));
    }
    owned.forEach((b, n) => { if (e.walls[n] & 2) walls.deck(b.id); });
    for (const f of opens) f();
    return e.items;
  };
  return { take(i, j, owned) { const l = serve(i, j, owned); if (l) stats.served++; else stats.live++; return l; } };
}
