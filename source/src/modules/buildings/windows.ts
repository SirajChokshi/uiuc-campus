
import type { Building, Business, Road, TerrainGrid, WorldData, XZ } from '../../core/data.ts';
import { Geo, boundsOf } from '../../core/geo.ts';
import { layWindows } from './build.ts';
import { normalOn, onArc, type Arc } from './curve.ts';
import { MeshBuf, pt2 } from './mesh.ts';
import { City, type Door, type Front } from './model.ts';
import type { Edge } from './poly.ts';
import { MODE, type Win } from './style.ts';

export interface FacadeWindow { a: XZ; b: XZ; n: XZ; y0: number; y1: number; kind: 'window' | 'ribbon' | 'curtain' | 'shop' | 'deck' }

const cm = (v: number) => Math.round(v * 100) / 100;
const fine = (v: number) => Math.round(v * 1e4) / 1e4;
const pt = (p: XZ): XZ => [cm(p[0]), cm(p[1])];
const dir = (x: number, z: number): XZ => [fine(x), fine(z)];

interface Cell { s0: number; s1: number; y0: number; y1: number; o: number; id: number; line: number }

export interface Surroundings { buildings: Building[]; businesses: Business[]; roads: Road[]; fronts: Front[] }

const ROADS = 170;

export function surroundings(b: Building, geo: Geo, businesses: Business[], fronts: Front[] = [], fix: (o: Building) => Building = (o) => o): Surroundings {
  const B = boundsOf([...(b.polygon?.[0] ?? []), ...(b.parts ?? []).flatMap((p) => p?.polygon?.[0] ?? [])]);
  const R = Math.hypot(B.maxX - B.minX, B.maxZ - B.minZ) / 2, x = (B.minX + B.maxX) / 2, z = (B.minZ + B.maxZ) / 2;
  const near = [b, ...geo.buildingsNear(x, z, R * 1.6 + 40).filter((o) => o.id !== b.id)].map(fix);
  const ids = new Set(near.map((o) => o.id));
  return { buildings: near, businesses: businesses.filter((s) => s.buildingId && ids.has(s.buildingId)), roads: geo.roadsNear(x, z, R + ROADS).map((h) => h.road), fronts };
}

export function* readingFacade({ buildings, businesses, roads, fronts }: Surroundings, terrain: TerrainGrid): Generator<void, FacadeWindow[] | undefined> {
  const b = buildings[0], G = new Geo({ buildings, roads, terrain } as WorldData), wins: (Win | undefined)[] = [undefined], id = (w: Win) => (w.mode ? wins.push({ ...w }) - 1 : 0);
  const city = new City(buildings, businesses, G), m = city.models.get(b.id);
  if (!m) return undefined;
  city.addStyle = id;
  city.fronts = (k) => (k === b.id ? fronts : []);
  yield;
  const detail = city.detail(m);
  yield;
  const buf = new MeshBuf(1024), arcs = new Map<Arc, MeshBuf>(), passes: [number, number][] = [], keyed = new Map<string, number>();
  const once = (key: string, w: Win) => { let k = keyed.get(key); if (k === undefined) keyed.set(key, (k = id(w))); return k; };
  yield* layWindows(m, buf, m.site ? { id: once, close: () => false } : { id: (_, w) => id(w) }, (A) => { let o = arcs.get(A); if (!o) arcs.set(A, (o = new MeshBuf(256))); return o; }, (from, to) => passes.push([from, to]));

  const out: FacadeWindow[] = [];
  const add = (a: XZ, b: XZ, n: XZ, c: Cell, kind: FacadeWindow['kind']) => out.push({ a: pt(a), b: pt(b), n: dir(n[0], n[1]), y0: cm(c.y0), y1: cm(c.y1), kind });
  for (const { e, cells } of read(buf, wins, undefined, passes)) { for (const c of join(cells)) add(pt2(e, c.s0, c.o), pt2(e, c.s1, c.o), [e.nx, e.nz], c, kindOf(wins[c.id]!)); yield; }
  for (const [A, o] of arcs) for (const { e, cells } of read(o, wins, A.wall.e)) for (const c of join(cells)) {
    const n = Math.max(1, Math.ceil((c.s1 - c.s0) / 2)), at = (i: number) => c.s0 + ((c.s1 - c.s0) * i) / n;
    for (let i = 0; i < n; i++) add(onArc(A, at(i), c.o), onArc(A, at(i + 1), c.o), normalOn(A, at(i + 0.5)), c, kindOf(wins[c.id]!));
  }
  if (passes.length) for (const { e, cells } of readSite(buf, wins, passes)) { for (const c of merge(cells)) if (c.s1 - c.s0 >= 0.2 && c.y1 - c.y0 >= 0.2 && !inDoorway(m.doors!, pt2(e, (c.s0 + c.s1) / 2, c.o), c)) add(pt2(e, c.s0, c.o), pt2(e, c.s1, c.o), [e.nx, e.nz], c, kindOf(wins[c.id]!)); yield; }
  detail.forEach((d, i) => {
    const q = m.masses[i];
    for (const w of d.walls) for (const [s0, s1] of w.taken) {
      const h = Math.min(w.style.ground?.win.floorH ?? w.style.floorH, q.y1 - q.y0);
      out.push({ a: pt(pt2(w.e, s0)), b: pt(pt2(w.e, s1)), n: dir(w.e.nx, w.e.nz), y0: cm(q.y0 + 0.45), y1: cm(q.y0 + Math.min(h - 0.3, 3.3)), kind: 'shop' });
    }
  });
  return out;
}

const isSheet = (w: Win) => (w.mode === MODE.ribbon || w.mode === MODE.curtain) && w.lift !== -2;
const kindOf = (w: Win): FacadeWindow['kind'] => (w.mode === MODE.parking ? 'deck' : !isSheet(w) ? 'window' : w.mode === MODE.curtain ? 'curtain' : 'ribbon');

function join(cells: Cell[]) {
  const same = (a: number, b: number) => Math.abs(a - b) < 0.02, meets = (a0: number, a1: number, b0: number, b1: number) => b0 <= a1 + 0.02 && b1 >= a0 - 0.02;
  const pass = (list: Cell[], across: boolean) => {
    list.sort(across ? (p, q) => p.id - q.id || p.s0 - q.s0 || p.y0 - q.y0 : (p, q) => p.id - q.id || p.y0 - q.y0 || p.s0 - q.s0);
    const done: Cell[] = [];
    let open: Cell[] = [];
    for (const c of list) {
      open = open.filter((d) => d.id === c.id && (across ? c.s0 <= d.s1 + 0.02 : c.y0 <= d.y1 + 0.02));
      const d = open.find((d) => same(d.o, c.o) && (across ? same(d.y0, c.y0) && same(d.y1, c.y1) && same(d.line, c.line) && meets(d.s0, d.s1, c.s0, c.s1) : same(d.s0, c.s0) && same(d.s1, c.s1) && meets(d.y0, d.y1, c.y0, c.y1) && same(d.line, c.line)));
      if (d) { d.line = Math.min(d.line, c.line); d.s0 = Math.min(d.s0, c.s0); d.s1 = Math.max(d.s1, c.s1); d.y0 = Math.min(d.y0, c.y0); d.y1 = Math.max(d.y1, c.y1); } else { done.push(c); open.push(c); }
    }
    return done;
  };
  return pass(pass(cells, false), true).filter((c) => c.s1 - c.s0 >= 0.2 && c.y1 - c.y0 >= 0.2);
}

function read(buf: MeshBuf, wins: (Win | undefined)[], frame?: Edge, skip: [number, number][] = []) {
  const f = buf.f, groups = new Map<number, { e: Edge; cells: Cell[] }>();
  for (let t = 0; t + 2 < buf.ni; t += 3) {
    if (skip.length) { const p = skip.find(([a, b]) => t >= a && t < b); if (p) { t = p[1] - 3; continue; } }
    const i0 = buf.idx[t], i2 = buf.idx[t + 2], A = i0 * 10, B = buf.idx[t + 1] * 10, C = i2 * 10;
    const id = f[A + 9], w = wins[id], bw = f[A + 8];
    if (!w || !(bw > 0.05) || !(w.floorH > 0.2) || Math.abs(f[A + 4]) > 0.1) continue;
    const l = Math.hypot(f[A + 3], f[A + 5]);
    if (l < 0.9) continue;
    const nx = f[A + 3] / l, nz = f[A + 5] / l, key = frame ? 0 : Math.round(nx * 500) * 2000 + Math.round(nz * 500);
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { e: frame ?? { a: [f[A], f[A + 2]], b: [f[A], f[A + 2]], len: 1, tx: nz, tz: -nx, nx, nz }, cells: [] }));
    const e = g.e, S = (i: number) => (f[i] - e.a[0]) * e.tx + (f[i + 2] - e.a[1]) * e.tz;
    if (Math.abs(f[A + 7] - f[A + 1]) < 0.01 && Math.abs(Math.abs(f[A + 6]) - Math.abs(f[A] * nz - f[A + 2] * nx)) < 0.01) continue;
    const o = (f[A] - e.a[0]) * e.nx + (f[A + 2] - e.a[1]) * e.nz;
    const ua = f[A + 6], va = f[A + 7], ub = f[B + 6] - ua, vb = f[B + 7] - va, uc = f[C + 6] - ua, vc = f[C + 7] - va, det = ub * vc - uc * vb;
    if (Math.abs(det) < 1e-6) continue;
    const u0 = ua + Math.min(0, ub, uc), u1 = ua + Math.max(0, ub, uc), v0 = va + Math.min(0, vb, vc), v1 = va + Math.max(0, vb, vc);
    const sa = S(A), sg = Math.abs(ub) > Math.abs(uc) ? Math.sign(ub * (S(B) - sa)) : Math.sign(uc * (S(C) - sa));
    if (!sg) continue;
    const at = (u: number) => sa + sg * (u - ua), up = (v: number) => f[A + 1] + (v - va);
    const cell = (p: number, q: number, lo: number, hi: number, line = -1e5) => { const x = at(p), y = at(q); g.cells.push({ s0: Math.min(x, y), s1: Math.max(x, y), y0: up(lo), y1: up(hi), o, id, line }); };
    let whole = false;
    if (t + 5 < buf.ni && buf.idx[t + 3] === i0 && buf.idx[t + 4] === i2) {
      const D = buf.idx[t + 5] * 10, area = (u1 - u0) * (v1 - v0), other = uc * (f[D + 7] - va) - (f[D + 6] - ua) * vc;
      if (Math.abs(Math.abs(det) - area) < 0.01 * area + 2e-3 && Math.abs(other - det) < 0.01 * area + 2e-3) { whole = true; t += 3; }
    }
    if ((w.lift ?? 0) > 0) { if (whole) cell(u0, u1, v0, v1); continue; }
    const fh = w.floorH, half = isSheet(w) ? bw / 2 : Math.min(w.w, bw) / 2;
    for (let k = Math.floor(u0 / bw + 1e-3); k * bw < u1 - 1e-3; k++) {
      const mid = (k + 0.5) * bw, p = Math.max(u0, mid - half), q = Math.min(u1, mid + half);
      if (q - p < 0.02) continue;
      for (let r = Math.floor(v0 / fh + 1e-3); r * fh < v1 - 1e-3; r++) {
        const lo = r * fh + w.sill, hi = lo + w.h, line = up(r * fh);
        if (whole) { if (Math.min(v1, hi) - Math.max(v0, lo) >= 0.02) cell(p, q, Math.max(v0, lo), Math.min(v1, hi), line); continue; }
        const cu = mid + 1.1e-3 - ua, cv = (lo + hi) / 2 + 1.7e-3 - va, i = (cu * vc - uc * cv) / det, j = (ub * cv - cu * vb) / det;
        if (i >= 0 && j >= 0 && i + j <= 1) cell(mid - half, mid + half, lo, hi, line);
      }
    }
  }
  return groups.values();
}

const OPAQUE = 256 | 32768;
const SEAM = 0.12;

function inDoorway(doors: Door[], [x, z]: XZ, c: Cell) {
  return doors.some((d) => {
    const y = d.ground + d.rise;
    if (c.y0 >= y + 0.6 || c.y1 <= y + 1 || c.s1 - c.s0 >= d.w + 0.6) return false;
    const p = pt2(d.wall.e, d.s, d.seat ?? 0);
    return Math.hypot(p[0] - x, p[1] - z) < Math.max(0.6, d.w / 2);
  });
}

function readSite(buf: MeshBuf, wins: (Win | undefined)[], passes: [number, number][]) {
  const f = buf.f, groups = new Map<number, { e: Edge; cells: Cell[] }>();
  for (const [from, to] of passes) for (let t = from; t + 2 < to; t += 3) {
    const A = buf.idx[t] * 10, B = buf.idx[t + 1] * 10, C = buf.idx[t + 2] * 10, id = f[A + 9], w = wins[id], bw = f[A + 8];
    if (!w || !(bw > 0.05) || !(w.floorH > 0.2) || (w.trimBits & OPAQUE) || Math.abs(f[A + 4]) > 0.1) continue;
    const l = Math.hypot(f[A + 3], f[A + 5]);
    if (l < 0.9) continue;
    const nx = f[A + 3] / l, nz = f[A + 5] / l, key = Math.round(nx * 200) * 1000 + Math.round(nz * 200);
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { e: { a: [0, 0], b: [0, 0], len: 1, tx: nz, tz: -nx, nx, nz }, cells: [] }));
    const e = g.e, S = (i: number) => f[i] * e.tx + f[i + 2] * e.tz;
    const sa = S(A), sb = S(B) - sa, sc = S(C) - sa, ya = f[A + 1], yb = f[B + 1] - ya, yc = f[C + 1] - ya;
    const ua = f[A + 6], va = f[A + 7], ub = f[B + 6] - ua, vb = f[B + 7] - va, uc = f[C + 6] - ua, vc = f[C + 7] - va;
    const det = ub * vc - uc * vb;
    if (Math.abs(det) < 1e-7 || Math.abs(sb * yc - sc * yb) < 1e-7) continue;
    const o = f[A] * e.nx + f[A + 2] * e.nz;
    const s0 = sa + Math.min(0, sb, sc), s1 = sa + Math.max(0, sb, sc), y0 = ya + Math.min(0, yb, yc), y1 = ya + Math.max(0, yb, yc);
    if ((w.lift ?? 0) > 0) { g.cells.push({ s0, s1, y0, y1, o, id, line: 0 }); continue; }
    const su = (sb * vc - sc * vb) / det, sv = (ub * sc - uc * sb) / det, yu = (yb * vc - yc * vb) / det, yv = (ub * yc - uc * yb) / det;
    const u0 = Math.min(0, ub, uc), u1 = Math.max(0, ub, uc), v0 = Math.min(0, vb, vc), v1 = Math.max(0, vb, vc);
    const fh = w.floorH, half = isSheet(w) ? bw / 2 : Math.min(w.w, bw) / 2;
    const k0 = Math.floor((ua + u0) / bw + 1e-3), r0 = Math.floor((va + v0) / fh + 1e-3);
    for (let k = k0; k * bw < ua + u1 - 1e-3 && k < k0 + 400; k++) {
      const mid = (k + 0.5) * bw - ua, p = Math.max(u0, mid - half), q = Math.min(u1, mid + half);
      if (q - p < 1e-3) continue;
      for (let r = r0; r * fh < va + v1 - 1e-3 && r < r0 + 200; r++) {
        const lo = Math.max(v0, r * fh + w.sill - va), hi = Math.min(v1, r * fh + w.sill + w.h - va);
        if (hi - lo < 1e-3) continue;
        const x0 = sa + su * p + sv * lo, x1 = sa + su * q + sv * hi, z0 = ya + yu * p + yv * lo, z1 = ya + yu * q + yv * hi;
        g.cells.push({ s0: Math.min(x0, x1), s1: Math.max(x0, x1), y0: Math.min(z0, z1), y1: Math.max(z0, z1), o, id, line: 0 });
      }
    }
  }
  return groups.values();
}

function merge(cells: Cell[]): Cell[] {
  const done: Cell[] = [], planes = new Map<number, Cell[]>();
  for (const c of cells) { const k = Math.round(c.o / 0.1); const l = planes.get(k); if (l) l.push(c); else planes.set(k, [c]); }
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
