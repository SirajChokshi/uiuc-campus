

import { roofOf, type Roof } from './indoor-roof.ts';

type Any = any;
type XZ = [number, number];
type Poly = XZ[][];
interface Placed { id: string; polygon?: Poly }

type Surface = Roof | number;
type MassRow = [number, number, number, number, string, number, number, Surface?];
type GlassRow = [number, number, number, number, number, number, number, number, string];
interface Outside {
  p?: number[][][];
  f?: number;
  e?: MassRow[];
  g?: [number, number, number, 0 | 1][];
  s?: [number, number, number, Surface?][];
  w?: GlassRow[];
  k?: [number[][], number[][]];
}
interface Body { b: Record<string, Outside>; s?: Record<string, Any[]> }

export interface OutsideIndex {
  v: number;
  cell: number;
  cells: [number, number, number, number][];
  r: Record<string, number[][]>;
  s?: Record<string, Any[]>;
}
export type Read = (from: number, to: number) => Promise<{ buf: ArrayBuffer; whole: boolean }>;

export const NEAR = 160;
const KEEP = 300_000, GAP = 32_768, REST = 60_000;

interface Cell { i: number; j: number; at: number; len: number; body: Body | null; job: Promise<void> | null; used: number }

export const outsideStats = { cells: 0, held: 0, bytes: 0, fetched: 0, reads: 0, waited: 0, waitMs: 0, worstMs: 0, late: 0, failed: 0 };

let size = 256, read: Read | null = null, whole: ArrayBuffer | null = null;
let grid = new Map<number, Cell>(), here: Cell[] = [];
let recesses: OutsideIndex['r'] = {}, early: Record<string, Any[]> = {};
const held = new Map<string, Outside>(), fronts = new Map<string, Any[]>();
let hostOf: (shop: string) => Placed | undefined = () => undefined;
let wanted: { c: Cell; ok: (p: Promise<void>) => void }[] = [];

const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
const cellOf = (b: Placed | undefined) => { const p = b?.polygon?.[0]?.[0]; return p ? grid.get(key(Math.floor(p[0] / size), Math.floor(p[1] / size))) : undefined; };

export function useOutside(x: OutsideIndex, get: Read, host: typeof hostOf = hostOf) {
  if (x.v !== 2) throw new Error(`outside data version ${x.v}`);
  size = x.cell; read = get; whole = null; hostOf = host;
  recesses = x.r ?? {}; early = x.s ?? {};
  grid = new Map(x.cells.map(([i, j, at, len]) => [key(i, j), { i, j, at, len, body: null, job: null, used: 0 }]));
  held.clear(); fronts.clear(); here = [];
  Object.assign(outsideStats, { cells: grid.size, held: 0, bytes: 0 });
}

async function inflate(b: ArrayBuffer): Promise<Body> {
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).json();
}

function take(c: Cell, body: Body) {
  c.body = body; c.used = performance.now();
  for (const id in body.b) held.set(id, body.b[id]);
  for (const id in body.s) fronts.set(id, body.s[id]);
  outsideStats.held++; outsideStats.bytes += c.len;
}

function trim() {
  if (outsideStats.bytes <= KEEP) return;
  const old = [...grid.values()].filter((c) => c.body && !here.includes(c)).sort((a, b) => a.used - b.used);
  for (const c of old) {
    if (outsideStats.bytes <= KEEP || performance.now() - c.used < REST) break;
    for (const id in c.body!.b) held.delete(id);
    for (const id in c.body!.s) fronts.delete(id);
    c.body = null; outsideStats.held--; outsideStats.bytes -= c.len;
  }
}

function flush() {
  const done = wanted, list = done.map((w) => w.c).sort((a, b) => a.at - b.at);
  wanted = [];
  const runs: Cell[][] = [];
  for (const c of list) { const r = runs[runs.length - 1], e = r?.[r.length - 1]; if (e && c.at - (e.at + e.len) <= GAP) r.push(c); else runs.push([c]); }
  const jobs = new Map<Cell, Promise<void>>();
  for (const r of runs) {
    const from = r[0].at, e = r[r.length - 1], to = e.at + e.len;
    const got = whole ? Promise.resolve({ buf: whole, whole: true }) : (outsideStats.reads++, read!(from, to).then((g) => { outsideStats.fetched += g.buf.byteLength; if (g.whole) whole = g.buf; return g; }));
    for (const c of r) jobs.set(c, got.then((g) => { const a = g.whole ? c.at : c.at - from; return inflate(g.buf.slice(a, a + c.len)); }).then((b) => take(c, b)));
  }
  for (const w of done) w.ok(jobs.get(w.c)!);
  void Promise.allSettled(jobs.values()).then(trim);
}

function load(c: Cell): Promise<void> {
  if (c.body) { c.used = performance.now(); return Promise.resolve(); }
  return (c.job ??= new Promise<void>((ok) => { if (wanted.push({ c, ok }) === 1) queueMicrotask(flush); })
    .catch((e) => { if (!outsideStats.failed++) console.warn('[inside] exterior data unavailable', e); })
    .finally(() => { c.job = null; }));
}

export function need(b: Placed | undefined): Promise<void> | undefined {
  const c = cellOf(b);
  if (!c) return;
  if (c.body) { c.used = performance.now(); return; }
  const t0 = performance.now();
  outsideStats.waited++;
  return load(c).then(() => { const ms = performance.now() - t0; outsideStats.waitMs += Math.round(ms); outsideStats.worstMs = Math.max(outsideStats.worstMs, Math.round(ms)); });
}

export function around(x: number, z: number, r = NEAR): Promise<void> {
  here = [];
  for (let i = Math.floor((x - r) / size); i <= Math.floor((x + r) / size); i++) for (let j = Math.floor((z - r) / size); j <= Math.floor((z + r) / size); j++) {
    const c = grid.get(key(i, j));
    if (c) here.push(c);
  }
  return Promise.all(here.map(load)).then(() => {});
}

export const loaded = (b: Placed) => !!cellOf(b)?.body;

export function survey(shop?: string): Any[] {
  if (shop === undefined) return [...Object.values(early), ...fronts.values()].flat();
  const s = early[shop] ?? fronts.get(shop);
  if (s) return s;
  const c = cellOf(hostOf(shop));
  if (c && !c.body) { outsideStats.late++; void load(c); }
  return [];
}
export const surveyed = (shop: string) => { if (early[shop] || fronts.has(shop)) return true; const c = cellOf(hostOf(shop)); return !c || !!c.body; };

const NONE: Outside = {};
const of = (id: string): Outside => held.get(id) ?? NONE;

export const isRebuilt = (id: string) => ((of(id).f ?? 0) & 1) !== 0;
export const isReshaped = (id: string) => ((of(id).f ?? 0) & 2) !== 0;

const shapes = new WeakMap<Outside, Poly[]>();
function shape(o: Outside, n: number): Poly {
  let all = shapes.get(o);
  if (!all) shapes.set(o, (all = (o.p ?? []).map((p) => p.map((g) => {
    const ring: XZ[] = [];
    for (let i = 0, x = 0, z = 0; i < g.length; i += 2) ring.push([(x += g[i]) / 1000, (z += g[i + 1]) / 1000]);
    return ring;
  }))));
  return all[n];
}

function surfaceAt(g: Surface | undefined, flat: number): (x: number, z: number) => number {
  if (!g) return () => flat;
  if (typeof g === 'number') return () => flat + g;
  const f = roofOf(g);
  return (x, z) => flat + f(x, z);
}

export function masses(id: string) {
  const o = of(id);
  return (o.e ?? []).map(([p, bottom, eave, top, kind, part, area, g]) => ({ outline: shape(o, p), bottom, eave, top, kind, part, area, roofAt: surfaceAt(g, eave) }));
}
export const closed = (id: string) => { const o = of(id); return (o.g ?? []).map(([p, y0, y1, g]) => ({ poly: shape(o, p), y0, y1, grounded: !!g })); };
export const shell = (id: string) => { const o = of(id); return (o.s ?? []).map(([p, eave, peak, g]) => ({ poly: shape(o, p), eave, peak, roof: surfaceAt(g, eave) })); };
export function glass(id: string) {
  return of(id).w?.map(([ax, az, bx, bz, nx, nz, y0, y1, kind]) => ({ a: [ax, az] as XZ, b: [bx, bz] as XZ, n: [nx, nz] as XZ, y0, y1, kind: kind as Any }));
}
const stretch = ([x, z, tx, tz, nx, nz, s0, s1, y0, y1]: number[]) => ({ a: [x, z] as XZ, tx, tz, nx, nz, s0, s1, y0, y1 });
export function skin(id: string) {
  const k = of(id).k;
  return k ? { shut: k[0].map(stretch), lit: k[1].map(stretch) } : null;
}
export function inRecess(id: string, [x, z]: XZ) {
  for (const [ax, az, tx, tz, nx, nz, s0, s1, depth] of recesses[id] ?? []) {
    const dx = x - ax, dz = z - az, s = dx * tx + dz * tz, out = dx * nx + dz * nz;
    if (s >= s0 + 0.3 && s <= s1 - 0.3 && out >= depth + 0.3 && out <= 0.1) return true;
  }
  return false;
}
