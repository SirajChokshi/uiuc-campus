import { modelled } from '../climb/prep-exteriors.ts';
import type { Building, Business, TerrainGrid, XZ } from '../../../core/data.ts';
import { boundsOf, type Geo } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import { buildSteps } from '../../buildings/build.ts';
import { MeshBuf, pt2 } from '../../buildings/mesh.ts';
import { City, type Door, type Front } from '../../buildings/model.ts';
import { MODE, type Win } from '../../buildings/style.ts';
import { frontPoint, Layout } from '../../signage/layout.ts';
import type { Detail } from '../../signage/style.ts';
import type { InteriorLayout } from '../api.ts';
import { followGlass, type Glass } from './windowfix-glass.ts';

export { relayBehindGlass } from './windowfix-glass.ts';

interface Cell { s0: number; s1: number; y0: number; y1: number; o: number }
interface Side { nx: number; nz: number; cells: Cell[] }

const OPAQUE = 256 | 32768;
const SEAM = 0.12;
const SLICE = 4;

const sheet = (w: Win) => (w.mode === MODE.ribbon || w.mode === MODE.curtain) && w.lift !== -2;

interface Reader {
  surroundings?(b: Building, geo: Geo, businesses: Business[], fronts: Front[]): unknown;
  readingFacade?(around: unknown, terrain: TerrainGrid): Generator<void, (Glass & { kind?: string })[] | undefined>;
}
function findReader(): Reader | undefined {
  try { return Object.values(import.meta.glob<Reader>('../../buildings/windows.ts', { eager: true }))[0]; } catch {   }
  const proc = (globalThis as { process?: { getBuiltinModule?(n: string): unknown } }).process;
  const fs = proc?.getBuiltinModule?.('node:fs') as { existsSync(f: URL): boolean } | undefined;
  const mod = proc?.getBuiltinModule?.('node:module') as { createRequire(u: string): (f: string) => Reader } | undefined;
  if (!fs || !mod || !fs.existsSync(new URL('../../buildings/windows.ts', import.meta.url))) return undefined;
  return mod.createRequire(import.meta.url)('../../buildings/windows.ts');
}
let reader: Reader | null | undefined;

export function* readGlass(b: Building, geo: Geo, businesses: Business[], fronts: Front[] = [], terrain?: TerrainGrid): Generator<void, Glass[] | undefined> {
  if (reader === undefined) reader = findReader() ?? null;
  if (!terrain || !reader?.surroundings || !reader.readingFacade) return yield* layGlass(b, geo, businesses, fronts);
  const list = yield* reader.readingFacade(reader.surroundings(b, geo, businesses, fronts), terrain);
  return list?.filter((g) => g.kind !== 'deck');
}

export function* layGlass(b: Building, geo: Geo, businesses: Business[], fronts: Front[] = []): Generator<void, Glass[] | undefined> {
  const B = boundsOf([...(b.polygon?.[0] ?? []), ...(b.parts ?? []).flatMap((p) => p?.polygon?.[0] ?? [])]);
  const R = Math.hypot(B.maxX - B.minX, B.maxZ - B.minZ) / 2;
  const near = [b, ...geo.buildingsNear((B.minX + B.maxX) / 2, (B.minZ + B.maxZ) / 2, R * 1.6 + 40).filter((o) => o.id !== b.id)];
  const ids = new Set(near.map((o) => o.id));
  const wins: (Win | undefined)[] = [undefined], keyed = new Map<string, number>();
  const id = (w: Win) => (w.mode ? wins.push({ ...w }) - 1 : 0);
  const city = new City(near, businesses.filter((s) => s.buildingId && ids.has(s.buildingId)), geo), m = city.models.get(b.id);
  if (!m) return undefined;
  city.addStyle = id;
  city.fronts = (k) => (k === b.id ? fronts : []);
  yield;
  const detail = city.detail(m);
  yield;
  const buf = new MeshBuf(2048);
  const kit = { id: (key: string, w: Win) => { let k = keyed.get(key); if (k === undefined) keyed.set(key, (k = id(w))); return k; } };
  yield* buildSteps(m, buf, 0, kit, { signs: [], lamps: [] }, false, undefined, 3000);
  yield;
  const out: Glass[] = [];
  for (const { nx, nz, cells } of sides(buf, wins)) {
    const at = (s: number, o: number): XZ => [nz * s + nx * o, -nx * s + nz * o];
    for (const c of merge(cells)) {
      if (c.s1 - c.s0 < 0.2 || c.y1 - c.y0 < 0.2 || inDoorway(m.doors ?? [], at((c.s0 + c.s1) / 2, c.o), c)) continue;
      out.push({ a: at(c.s0, c.o), b: at(c.s1, c.o), n: [nx, nz], y0: c.y0, y1: c.y1 });
    }
    yield;
  }
  detail.forEach((d, i) => {
    const q = m.masses[i];
    for (const w of d.walls) for (const [s0, s1] of w.taken) {
      const h = Math.min(w.style.ground?.win.floorH ?? w.style.floorH, q.y1 - q.y0);
      out.push({ a: pt2(w.e, s0), b: pt2(w.e, s1), n: [w.e.nx, w.e.nz], y0: q.y0 + 0.45, y1: q.y0 + Math.min(h - 0.3, 3.3) });
    }
  });
  return out;
}

function inDoorway(doors: Door[], [x, z]: XZ, c: Cell) {
  return doors.some((d) => {
    const y = d.ground + d.rise;
    if (c.y0 >= y + d.h + 0.3 || c.y1 <= y + 0.5 || c.s1 - c.s0 >= d.w + 0.6) return false;
    const p = pt2(d.wall.e, d.s, d.seat ?? 0);
    return Math.hypot(p[0] - x, p[1] - z) < Math.max(0.6, d.w / 2);
  });
}

function sides(buf: MeshBuf, wins: (Win | undefined)[]) {
  const f = buf.f, groups = new Map<number, Side>();
  for (let t = 0; t + 2 < buf.ni; t += 3) {
    const A = buf.idx[t] * 10, B = buf.idx[t + 1] * 10, C = buf.idx[t + 2] * 10, w = wins[f[A + 9]], bw = f[A + 8];
    if (!w || w.mode === MODE.parking || !(bw > 0.05) || !(w.floorH > 0.2) || (w.trimBits & OPAQUE) || Math.abs(f[A + 4]) > 0.1) continue;
    const l = Math.hypot(f[A + 3], f[A + 5]);
    if (l < 0.9) continue;
    const nx = f[A + 3] / l, nz = f[A + 5] / l;
    if (Math.abs(f[A + 7] - f[A + 1]) < 0.01 && Math.abs(Math.abs(f[A + 6]) - Math.abs(f[A] * nz - f[A + 2] * nx)) < 0.01) continue;
    const key = Math.round(nx * 200) * 1000 + Math.round(nz * 200);
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { nx, nz, cells: [] }));
    const S = (i: number) => f[i] * g.nz - f[i + 2] * g.nx;
    const sa = S(A), sb = S(B) - sa, sc = S(C) - sa, ya = f[A + 1], yb = f[B + 1] - ya, yc = f[C + 1] - ya;
    const ua = f[A + 6], va = f[A + 7], ub = f[B + 6] - ua, vb = f[B + 7] - va, uc = f[C + 6] - ua, vc = f[C + 7] - va;
    const det = ub * vc - uc * vb;
    if (Math.abs(det) < 1e-7 || Math.abs(sb * yc - sc * yb) < 1e-7) continue;
    const o = f[A] * g.nx + f[A + 2] * g.nz;
    if ((w.lift ?? 0) > 0) {
      g.cells.push({ s0: sa + Math.min(0, sb, sc), s1: sa + Math.max(0, sb, sc), y0: ya + Math.min(0, yb, yc), y1: ya + Math.max(0, yb, yc), o });
      continue;
    }
    const su = (sb * vc - sc * vb) / det, sv = (ub * sc - uc * sb) / det, yu = (yb * vc - yc * vb) / det, yv = (ub * yc - uc * yb) / det;
    const u0 = Math.min(0, ub, uc), u1 = Math.max(0, ub, uc), v0 = Math.min(0, vb, vc), v1 = Math.max(0, vb, vc);
    const fh = w.floorH, half = sheet(w) ? bw / 2 : Math.min(w.w, bw) / 2;
    const k0 = Math.floor((ua + u0) / bw + 1e-3), r0 = Math.floor((va + v0) / fh + 1e-3);
    for (let k = k0; k * bw < ua + u1 - 1e-3 && k < k0 + 400; k++) {
      const mid = (k + 0.5) * bw - ua, p = Math.max(u0, mid - half), q = Math.min(u1, mid + half);
      if (q - p < 1e-3) continue;
      for (let r = r0; r * fh < va + v1 - 1e-3 && r < r0 + 200; r++) {
        const lo = Math.max(v0, r * fh + w.sill - va), hi = Math.min(v1, r * fh + w.sill + w.h - va);
        if (hi - lo < 1e-3) continue;
        const x0 = sa + su * p + sv * lo, x1 = sa + su * q + sv * hi, z0 = ya + yu * p + yv * lo, z1 = ya + yu * q + yv * hi;
        g.cells.push({ s0: Math.min(x0, x1), s1: Math.max(x0, x1), y0: Math.min(z0, z1), y1: Math.max(z0, z1), o });
      }
    }
  }
  return groups.values();
}

function merge(cells: Cell[]): Cell[] {
  const done: Cell[] = [], planes = new Map<number, Cell[]>();
  for (const c of cells) { const k = Math.round(c.o / 0.1), l = planes.get(k); if (l) l.push(c); else planes.set(k, [c]); }
  for (const list of planes.values()) {
    list.sort((a, b) => a.s0 - b.s0 || a.y0 - b.y0);
    let open: Cell[] = [];
    for (const c of list) {
      if (open.length && open[0].s1 + SEAM < c.s0) { const keep: Cell[] = []; for (const d of open) (d.s1 + SEAM < c.s0 ? done : keep).push(d); open = keep; }
      let into = c;
      for (let i = 0; i < open.length; i++) {
        const d = open[i];
        if (into.s0 > d.s1 + SEAM || into.s1 < d.s0 - SEAM || into.y0 > d.y1 + SEAM || into.y1 < d.y0 - SEAM) continue;
        d.s0 = Math.min(d.s0, into.s0); d.s1 = Math.max(d.s1, into.s1); d.y0 = Math.min(d.y0, into.y0); d.y1 = Math.max(d.y1, into.y1);
        open.splice(i, 1); into = d; i = -1;
      }
      open.push(into);
    }
    for (const d of open) done.push(d);
  }
  return done;
}

function replaced(ctx: Ctx, b: Building) {
  const S = ctx.services;
  if (S.heroes?.get?.(b.id) || S.landmarks?.get?.(b.id)) return true;
  return modelled(ctx.assets?.entries, b.id);
}

const glazed = (f: { mode: string; center?: unknown; width: number }) => (f.mode === 'full' || f.mode === 'office') && !!f.center && f.width > 0;
let details: Promise<Record<string, Detail>> | undefined;

async function frontsOf(ctx: Ctx, b: Building): Promise<Front[]> {
  const signage = ctx.services.signage;
  if (signage?.forBuilding) return (signage.forBuilding(b.id) ?? []).filter(glazed);
  const mine = (ctx.data.businesses ?? []).filter((s) => s.buildingId === b.id);
  if (!mine.length) return [];
  details ??= Promise.resolve().then(() => fetch(ctx.asset('modules/signage/details.json'))).then((r) => (r.ok ? r.json() : {})).then((j: { details?: Record<string, Detail> }) => j.details ?? {}, () => ({}));
  const seen = new Set<string>();
  const list = new Layout({
    geo: ctx.geo, details: await details, businesses: mine, areas: ctx.data.areas ?? [], props: ctx.data.props ?? [], later: true,
    groundY: (x, z) => ctx.geo.height(x, z), entrances: (o) => ctx.services.buildings?.entrances?.(o) ?? o.entrances ?? [], seed: ctx.config.seed,
  }).run();
  return list.filter((f) => !f.side && f.building?.id === b.id && !seen.has(f.id) && seen.add(f.id))
    .map((f) => ({ mode: f.mode, center: frontPoint(f, f.width / 2, 0), yaw: f.yaw, width: f.width })).filter(glazed);
}

const known = new WeakMap<Ctx, Map<string, Glass[]>>();

export async function readFacadeGlass(ctx: Ctx, b: Building, L: InteriorLayout, base: number, skip: boolean) {
  if (skip || b.facade?.windowStyle !== 'none' || !b.polygon?.[0]?.length || /stadium|arena|parking|canopy/.test(b.kind ?? '')) return;
  try {
    let all = known.get(ctx);
    if (!all) known.set(ctx, (all = new Map()));
    let list = all.get(b.id);
    if (!list) {
      if (replaced(ctx, b)) return;
      const fronts = await frontsOf(ctx, b);
      const steps = readGlass(b, ctx.geo, ctx.data.businesses ?? [], fronts, ctx.data.terrain), paced = typeof document !== 'undefined';
      let t = performance.now(), s = steps.next();
      for (; !s.done; s = steps.next()) if (paced && performance.now() - t > SLICE) { await new Promise((r) => setTimeout(r, 0)); t = performance.now(); }
      all.set(b.id, (list = s.value ?? []));
      for (const k of all.keys()) { if (all.size <= 24) break; all.delete(k); }
    }
    if (list.length) followGlass(L, list, base);
  } catch (err) { console.warn(`[interiors] could not read the windows of ${b.id}`, err); }
}
