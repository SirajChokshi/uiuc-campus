

import table from './walkin-dh-stoop-table.json' with { type: 'json' };

export interface Riser { t: number; y: number }

export type StoopFrom = 'generated' | 'site' | 'landmark' | 'shop' | 'model';
export type StoopSure = 'record' | 'drawn' | 'surface';

export type StoopWay =
    'level'
    | 'steps'
    | 'ledge'
    | 'slope'
    | 'aside';

export type StoopSolid = 'full' | 'part' | 'none';
export type StoopStuff = 'concrete' | 'stone' | 'brick' | 'wood' | 'metal';

export interface Stoop {
  id: string;
  interior: string; exit: string; lane: number;
  building: string;
  from: StoopFrom;
  door: string;
  by: string;
  sure: StoopSure;
  x: number; z: number; nx: number; nz: number;
  width: number;
  y: number;
  sillY: number;
  walkY: number;
  bareY: number;
  groundY: number;
  outY: number;
  way: StoopWay;
  risers: Riser[];
  landing: number; run: number;
  span: number; shift: number;
  solid: StoopSolid;
  mended: boolean;
  clear: number;
  stuff: StoopStuff; color: number;
}

export const gapOf = (s: Stoop) => s.y - s.sillY;

export const outsideY = (s: Stoop) => (Math.abs(gapOf(s)) <= 0.05 ? s.y : s.sillY);

export function usable(s: Stoop) {
  if (s.solid !== 'full' || Math.abs(gapOf(s)) > 0.1) return false;
  if (s.way === 'slope') return true;
  return s.risers.length > 0 && s.risers.every((r, i) => Math.abs(r.y - (i ? s.risers[i - 1].y : s.outY)) <= 0.3);
}

export function flightOf(s: Stoop, id = s.id) {
  if (!s.risers.length) return null;
  return { id, kind: 'authored' as const, x: s.x - s.nz * s.shift, z: s.z + s.nx * s.shift, nx: s.nx, nz: s.nz, width: s.span, outY: s.outY, inY: s.sillY, risers: s.risers.map((r) => ({ ...r })) };
}

export function surfaceAt(s: Stoop, t: number) {
  if (s.way === 'slope') return t <= s.landing ? s.sillY : t >= s.run ? s.outY : s.sillY + ((s.outY - s.sillY) * (t - s.landing)) / (s.run - s.landing);
  const R = s.risers;
  if (!R.length) return t > 0.6 && s.way !== 'aside' ? s.outY : s.sillY;
  for (let i = 0; i < R.length; i++) if (t >= R[i].t) return i ? R[i - 1].y : s.outY;
  return R[R.length - 1].y;
}


export const FROM: StoopFrom[] = ['generated', 'site', 'landmark', 'shop', 'model'];
export const SURE: StoopSure[] = ['record', 'drawn', 'surface'];
export const WAY: StoopWay[] = ['level', 'steps', 'ledge', 'slope', 'aside'];
export const SOLID: StoopSolid[] = ['full', 'part', 'none'];
export const STUFF: StoopStuff[] = ['concrete', 'stone', 'brick', 'wood', 'metal'];

export type Packed = [exit: string, lane: number, building: number, door: string, by: number, codes: number, ...n: number[]];
export type PackedFoot = [id: string, u0: number, t0: number, cell: number, nu: number, nt: number, h: (number | null)[]];
export interface Witness {
  source: number; y: number; at: [number, number];
  from: number; floors: number[];
}
export type PackedWitness = (number | null)[];
export interface Table { source: string; names: string[]; of: Record<string, Packed[]>; feet?: PackedFoot[]; seen?: Record<string, PackedWitness[]> }

const cm = (v: number) => Math.round(v * 100);

export function pack(s: Stoop, name: (v: string) => number): Packed {
  const y = cm(s.y), h = (v: number) => cm(v) - y;
  const codes = (s.mended ? 1 << 13 : 0) | FROM.indexOf(s.from) | (SURE.indexOf(s.sure) << 3) | (WAY.indexOf(s.way) << 5) | (SOLID.indexOf(s.solid) << 8) | (STUFF.indexOf(s.stuff) << 10);
  return [s.exit, s.lane, name(s.building), s.door, name(s.by), codes, cm(s.x), cm(s.z), Math.round(Math.atan2(s.nx, s.nz) * 1e4), cm(s.width), y,
    h(s.sillY), h(s.walkY), h(s.groundY), h(s.outY), cm(s.landing), cm(s.run), cm(s.span), cm(s.shift), cm(s.clear), s.color, h(s.bareY), ...s.risers.flatMap((r) => [cm(r.t), h(r.y)])];
}

function unpack(T: Table, interior: string, p: Packed): Stoop {
  const [exit, lane, b, door, by, c, x, z, a, w, y, sill, walk, ground, out, landing, run, span, shift, clear, color, bare, ...r] = p;
  const h = (v: number) => (y + v) / 100, risers: Riser[] = [];
  for (let i = 0; i + 1 < r.length; i += 2) risers.push({ t: r[i] / 100, y: h(r[i + 1]) });
  return {
    id: `${interior}:${exit}${lane ? `#${lane}` : ''}`, interior, exit, lane, building: T.names[b], door, by: T.names[by],
    from: FROM[c & 7], sure: SURE[(c >> 3) & 3], way: WAY[(c >> 5) & 7], solid: SOLID[(c >> 8) & 3], stuff: STUFF[(c >> 10) & 7], mended: !!(c & (1 << 13)), bareY: h(bare),
    x: x / 100, z: z / 100, nx: Math.sin(a / 1e4), nz: Math.cos(a / 1e4), width: w / 100, y: y / 100,
    sillY: h(sill), walkY: h(walk), groundY: h(ground), outY: h(out), risers, landing: landing / 100, run: run / 100, span: span / 100, shift: shift / 100, clear: clear / 100, color,
  };
}

export interface Footing { s: Stoop; pos: Float32Array; idx: Uint32Array }

export function packFoot(s: Stoop, f: { u0: number; t0: number; nu: number; nt: number; h: ArrayLike<number> }, cell: number): PackedFoot {
  let i0 = f.nu, i1 = -1, j0 = f.nt, j1 = -1;
  for (let j = 0; j < f.nt; j++) for (let i = 0; i < f.nu; i++) if (!Number.isNaN(f.h[j * f.nu + i])) { i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
  const h: (number | null)[] = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const v = f.h[j * f.nu + i]; h.push(Number.isNaN(v) ? null : cm(v) - cm(s.y)); }
  return [s.id, cm(f.u0 + i0 * cell), cm(f.t0 + j0 * cell), cm(cell), i1 - i0 + 1, j1 - j0 + 1, h];
}

export function footings(): Footing[] {
  const out: Footing[] = [];
  for (const [id, u0, t0, cell, nu, nt, h] of T.feet ?? []) {
    const s = stoopOf(id);
    if (!s) continue;
    const pos = new Float32Array(nu * nt * 3), idx: number[] = [];
    for (let c = 0; c < nu * nt; c++) {
      const u = (u0 + (c % nu) * cell) / 100, t = (t0 + Math.floor(c / nu) * cell) / 100;
      pos[c * 3] = s.x + s.nx * t - s.nz * u; pos[c * 3 + 1] = s.y + (h[c] ?? 0) / 100; pos[c * 3 + 2] = s.z + s.nz * t + s.nx * u;
    }
    const tri = (a: number, b: number, c: number) => { if (h[a] !== null && h[b] !== null && h[c] !== null) idx.push(a, b, c); };
    for (let j = 0; j + 1 < nt; j++) for (let i = 0; i + 1 < nu; i++) { const a = j * nu + i; tri(a, a + 1, a + nu + 1); tri(a, a + nu + 1, a + nu); }
    if (idx.length) out.push({ s, pos, idx: Uint32Array.from(idx) });
  }
  return out;
}

let T = table as unknown as Table;
const opened = new Map<string, Stoop[]>(), witnesses = new WeakMap<Stoop, Witness>(), stale = new Set<string>();

export function useTable(t: Table) { T = t; opened.clear(); stale.clear(); }

export function packWitness(s: Stoop, w: Witness): PackedWitness {
  const h = (v: number) => (Number.isFinite(v) ? cm(v) - cm(s.y) : null);
  return [w.source, w.source ? h(w.y) : 0, w.source ? cm(w.at[0]) - cm(s.x) : 0, w.source ? cm(w.at[1]) - cm(s.z) : 0, cm(w.from), ...w.floors.map(h)];
}
function unpackWitness(s: Stoop, [source, y, x, z, from, ...floors]: PackedWitness): Witness {
  const h = (v: number | null) => (v === null ? NaN : (cm(s.y) + v) / 100);
  return { source: source ?? 0, y: h(y), at: [(cm(s.x) + (x ?? 0)) / 100, (cm(s.z) + (z ?? 0)) / 100], from: (from ?? 0) / 100, floors: floors.map(h) };
}
export const witnessOf = (s: Stoop): Witness | undefined => witnesses.get(s);

export function forget(interior: string, exit: string) {
  stale.add(`${interior}:${exit}`);
  opened.set(interior, stoopsOf(interior).filter((s) => s.exit !== exit));
}
export const staleAt = (interior: string, exit: string) => stale.size > 0 && stale.has(`${interior}:${exit}`);

export function stoopsOf(interior?: string | { id: string }): readonly Stoop[] {
  if (interior === undefined) return Object.keys(T.of).flatMap((k) => stoopsOf(k));
  const id = typeof interior === 'string' ? interior : interior.id;
  let l = opened.get(id);
  if (!l) {
    opened.set(id, (l = Object.hasOwn(T.of, id) ? T.of[id].map((p) => unpack(T, id, p)) : []));
    const w = T.seen && Object.hasOwn(T.seen, id) ? T.seen[id] : undefined;
    if (w) l.forEach((s, i) => { if (w[i]) witnesses.set(s, unpackWitness(s, w[i])); });
  }
  return l;
}

interface ExitLike { id: string; at?: { at: readonly [number, number] } }
interface DoorwayLike { spec: { id: string }; exit: ExitLike; at: { x: number; z: number } }

export function stoopOf(d: DoorwayLike | string): Stoop | null;
export function stoopOf(interior: string | { id: string }, exit: string | ExitLike, lane?: number): Stoop | null;
export function stoopOf(a: DoorwayLike | string | { id: string }, exit?: string | ExitLike, lane = 0): Stoop | null {
  if (exit === undefined) {
    if (typeof a === 'string') {
      const i = a.indexOf(':'), m = /^(.*?)(?:#(\d+))?$/.exec(a.slice(i + 1))!;
      return i < 0 ? null : stoopOf(a.slice(0, i), m[1], +(m[2] ?? 0));
    }
    const d = a as DoorwayLike, l = stoopsOf(d.spec.id).filter((s) => s.exit === d.exit.id);
    if (l.length < 2) return l[0] ?? null;
    const off = (s: Stoop) => Math.abs((d.at.z - s.z) * s.nx - (d.at.x - s.x) * s.nz);
    return l.reduce((m, s) => (off(s) < off(m) ? s : m));
  }
  const id = typeof exit === 'string' ? exit : exit.id;
  return stoopsOf(a as string | { id: string }).find((s) => s.exit === id && s.lane === lane) ?? null;
}

export function stoopNear(x: number, z: number, nx?: number, nz?: number, r = 2): Stoop | null {
  let best: Stoop | null = null, least = r;
  for (const id in T.of) for (const s of stoopsOf(id)) {
    if (Math.abs(s.x - x) > r || Math.abs(s.z - z) > r) continue;
    if (nx !== undefined && nz !== undefined && nx * s.nx + nz * s.nz < 0.7) continue;
    const g = Math.hypot(s.x - x, s.z - z);
    if (g < least) { least = g; best = s; }
  }
  return best;
}

export function measuredY(interior: string, exit: string, at: readonly [number, number], y: number, guessed: boolean): number | undefined {
  const s = stoopOf(interior, exit);
  if (!s || Math.hypot(s.x - at[0], s.z - at[1]) > 4) return undefined;
  if (guessed) return s.sure === 'surface' && Math.abs(s.y - y) < 0.05 ? undefined : s.y;
  return s.from === 'shop' && Math.abs(s.y - y) > 0.02 ? s.y : undefined;
}

const SHEER = 0.3, ROOM = 1.6;
export const sheer = (s: Stoop) => s.way === 'ledge' && s.solid === 'none' && s.sure !== 'surface' && s.risers.length === 1 && s.sillY - s.outY > SHEER && s.sillY - s.walkY > SHEER && s.clear >= ROOM;
