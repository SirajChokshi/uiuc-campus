
import type { XZ } from '../../../core/data.ts';
import type { Zone } from '../areas.ts';
import { Axis, Draft, UP, dim, fin, rect, sided, type Fin } from '../infra/bridges/geo.ts';
import { knownOf } from '../infra/bridges/known.ts';
import type { Kit } from '../infra/kit.ts';
import type { InfraPlan } from '../infra/plan.ts';
import type { Sink } from '../infra/types.ts';
import { CURB_W, PATH_Y, type Street } from '../layout.ts';
import type { Model } from '../model.ts';
import { surf } from '../surfaces.ts';
import { Line, PolyIndex, area, bbox, chunkId, dist, inRing } from '../util.ts';

const ROAD = 'osm:way/617339816#0', WEST = 'osm:way/617339818#0', EAST = 'osm:way/1352110777#0', CREEK = 'osm:way/1528926494';

const NORTH = -799.2, SOUTH = -793.4;
const BANKS: { from: XZ; to: XZ; via: XZ[] }[] = [
  { from: [1536.2, -798.4], to: [1565.2, -810.9], via: [[1540.5, NORTH], [1558.6, NORTH], [1560.6, -799.9], [1562.2, -801.6]] },
  { from: [1538.1, -792.3], to: [1566, -800.2], via: [[1541.5, SOUTH], [1558.4, SOUTH], [1561.2, -794.3], [1563.8, -796.6]] },
];
const SEAT = 0.9;
const WALL = 0.6;
const CURB = 0.42, RAIL = 1.22;
const MOUTH = 0.2, BACK = 0.42;

type Laid = [number, number, number][];
interface Crossing {
  A: Axis;
  s0: number; s1: number; w0: number; w1: number;
  edge: [number, number];
}
const crossings = new WeakMap<Model, Crossing>();
export const raceRebuilt = { now: () => false };

function redraw(ring: XZ[]): XZ[] | null {
  let out = ring.slice();
  for (const { from, to, via } of BANKS) {
    let i = out.findIndex((p) => dist(p, from) < 0.3), j = out.findIndex((p) => dist(p, to) < 0.3), pts = via;
    if (i < 0 || j < 0 || Math.abs(i - j) > 8) return null;
    if (i > j) { [i, j] = [j, i]; pts = via.slice().reverse(); }
    out = [...out.slice(0, i + 1), ...pts.map((p): XZ => [p[0], p[1]]), ...out.slice(j)];
  }
  return out;
}

export function layRaceCrossing(M: Model) {
  const find = (id: string) => M.L.streets.find((st) => st.e.road.id === id);
  const [x, zc] = [1550.5, (NORTH + SOUTH) / 2];
  const water = M.zones.has(x, zc, 'water');
  if (water?.a.id !== CREEK || raceRebuilt.now()) return;
  const road = find(ROAD), west = find(WEST), east = find(EAST);
  if (!road || !west || !east || [road, west, east].some((st) => st.e.bridge || st.prof || st.e.hidden || !st.e.road.bridge)) return;
  const p = road.e.line.p, a = p[0], b = p[p.length - 1];
  if (Math.abs(a[0] - b[0]) > 0.5 || b[1] > NORTH - 3 || a[1] < SOUTH + 3) return;
  const ring = redraw(water.poly[0]);
  if (!ring) return;
  const A = new Axis(new Line([[a[0], a[1]], [a[0], b[1]]]));
  const off = (st: Street, z = zc) => { const [px, pz] = st.e.line.at(st.e.line.project(x, z)[0]); return A.so(px, pz)[1]; };
  const w0 = A.so(x, SOUTH)[0], w1 = A.so(x, NORTH)[0], s0 = w0 - SEAT, s1 = w1 + SEAT;
  const zN = NORTH - SEAT, zS = SOUTH + SEAT;
  const outer = (st: Street, d: number) => Math.max(d * off(st, zN), d * off(st, zS)) + st.e.hw + 0.03;
  const edge: [number, number] = [outer(west, -1), outer(east, 1)];
  if (edge[0] < road.e.hw || edge[1] < road.e.hw || edge[0] > 12 || edge[1] > 12) return;

  water.poly = [ring, ...water.poly.slice(1)];
  water.tri = water.box = undefined;
  water.index = new PolyIndex(water.poly, water.b.minZ, water.b.maxZ);
  const inset = WALL - BACK;
  const cover: Laid = [[1, 0, a[0] - edge[0] - inset], [-1, 0, -(a[0] + edge[1] + inset)], [0, 1, zN], [0, -1, -zS]];
  (water.laid ??= []).push(cover);

  const inner = off(west) + west.e.hw - 0.1, curb = -(road.e.hw + CURB_W) + 0.1;
  const poly = [[A.xz(s0, inner), A.xz(s1, inner), A.xz(s1, curb), A.xz(s0, curb)]];
  const id = 'creek:race-deck';
  const fill: Zone = { a: { id: `patch:${id}`, kind: 'plaza', polygon: poly, tags: { surface: 'concrete' } }, poly, b: bbox(poly[0]), size: Math.abs(area(poly[0])),
    s: surf('concrete'), pri: water.pri + 0.5, lift: PATH_Y, water: false, level: NaN, hard: true, sport: '', patch: { id, polygon: poly, clear: true, surface: 'concrete', border: 0, order: 0 } };
  for (const it of M.F.byChunk.get(chunkId(x, zc)) ?? []) if (inRing(poly[0], it.x, it.z)) it.y = M.t.at(it.x, it.z) + PATH_Y;
  M.zones.list.push(fill); M.zones.grid.addB(fill, fill.b); M.patches.push(fill.patch!);
  crossings.set(M, { A, s0, s1, w0, w1, edge });
}

const CONC = fin('concrete', 0xece6dc, 0.98, 0.55), CAST = fin('concrete', 0xffffff, 1.12, 0.4), DARK = fin('matte', 0x15130f, 0.5, 0);

export function buildRaceCrossing(p: InfraPlan) {
  const M = p.M, c = crossings.get(M);
  if (!c) return;
  const { A, s0, s1, w0, w1 } = c, known = knownOf(ROAD) ?? {};
  const steel = fin('painted', known.paint ?? 0x4a4f52, 1.15, 0.25), guard = fin('painted', known.rail ?? 0x2a2c2e, 1.1, 0.15);
  const solid = (s: number, o: number, y0: number, y1: number, l: number, w: number) => {
    const [x, z] = A.xz(s, o);
    p.box(x, y0, z, w, y1 - y0, l, 0, 'bridge');
  };
  const sides = [-1, 1].map((d, i) => {
    const e = c.edge[i], top = (s: number) => { const [x, z] = A.xz(s, d * (e - 0.05)); return M.t.at(x, z) + PATH_Y; };
    const low = (s: number) => { const [x, z] = A.xz(s, d * (e + WALL + 0.4)); return Math.min(top(s), M.t.at(x, z)) - 0.5; };
    return { d, e, top, low };
  });
  for (const { d, e, top, low } of sides) {
    const n = 3;
    for (let k = 0; k < n; k++) {
      const a = s0 + ((s1 - s0) * k) / n, b = s0 + ((s1 - s0) * (k + 1)) / n;
      solid((a + b) / 2, d * (e + WALL / 2), Math.min(low(a), low(b)), Math.max(top(a), top(b)) + RAIL, b - a, WALL);
    }
    for (const s of [w0 - SEAT / 2, w1 + SEAT / 2]) solid(s, d * (e + WALL + 0.25), low(s), top(s) + CURB + 0.2, SEAT, 0.5);
  }
  const ring = [A.xz(s0, -c.edge[0] - WALL), A.xz(s1, -c.edge[0] - WALL), A.xz(s1, c.edge[1] + WALL), A.xz(s0, c.edge[1] + WALL)];
  p.clearGround([ring]);
  p.structure(ring, -Infinity, sides[1].top(s0) + 3);
  const [mx, mz] = A.xz((s0 + s1) / 2);
  p.add(mx, mz, (o) => {
    for (const k of [o.big, o.mid, o.flat]) k.frame(0, 0, 0, 0);
    for (const sd of sides) drawSide(o, c, sd, steel, guard);
  });
}

interface SideRun { d: number; e: number; top: (s: number) => number; low: (s: number) => number }

function drawSide(o: Sink, c: Crossing, { d, e, top, low }: SideRun, steel: Fin, guard: Fin) {
  const { A, s0, s1, w0, w1 } = c, q = o.lod ? 0 : o.near ? 2 : 1;
  const draft = (k: Kit) => { const D = new Draft(A, k); D.fine = q === 2; D.far = !q; return D; };
  const big = draft(o.big), mid = draft(o.mid), [fx, fz] = A.xz((s0 + s1) / 2, d * e), fine = q === 2 ? draft(o.fine(fx, fz)) : null;
  const run = (a: number, b: number) => A.stations(a, b, q ? 2 : 8);
  const ch = q ? 0.03 : 0;
  const block = (a: number, b: number, u0: number, u1: number, h: number, f: Fin, D = big) =>
    D.use(f).loft(run(a, b), (s) => sided(d, e, rect(u0, u1, low(s) - top(s), h, 0, 0.62, 1)), top, { caps: true });
  const slab = (a: number, b: number, u0: number, u1: number, h0: number, h1: number, f: Fin, D = big, r = ch) =>
    D.use(f).run(run(a, b), sided(d, e, rect(u0, u1, h0, h1, r, 0.8, 1.05)), top);

  for (const [a, b] of [[s0, w0], [w1, s1]]) {
    block(a, b, 0, WALL + 0.5, CURB + 0.08, CONC);
    slab(a - 0.05, b + 0.05, -0.02, WALL + 0.56, CURB + 0.08, CURB + 0.2, CAST);
  }
  block(w0, w1, 0, WALL - BACK - 0.02, MOUTH, CONC);
  block(w0, w1, WALL - BACK - 0.02, WALL - BACK, MOUTH, DARK, mid);
  slab(w0, w1, 0, WALL - 0.04, MOUTH, CURB - 0.1, CONC, big, 0);
  if (q) {
    slab(w0, w1, WALL - 0.12, WALL + 0.01, MOUTH - 0.02, CURB - 0.12, steel, mid, 0);
    slab(w0, w1, WALL - 0.2, WALL + 0.05, MOUTH - 0.04, MOUTH, dim(steel, 1.1), mid, 0);
    if (fine) for (let s = w0 + 0.5; s < w1 - 0.3; s += 0.8) fine.use(steel, 1.15).box(s, d * (e + WALL + 0.02), top(s) + MOUTH, top(s) + CURB - 0.12, 0.03, 0.04, 0, false);
  }
  slab(w0, w1, -0.02, WALL + 0.08, CURB - 0.12, CURB, CAST);

  const O = d * (e + 0.3), r0 = w0 - 0.2, r1 = w1 + 0.2;
  for (const s of [w0 - 0.4, w1 + 0.4]) {
    const y = top(s);
    big.use(CONC).box(s, O, y + CURB + 0.15, y + RAIL - 0.05, 0.46, 0.46, 0.03, false);
    big.use(CAST, 1.05).box(s, O, y + RAIL - 0.05, y + RAIL + 0.06, 0.56, 0.56, 0.03);
  }
  const ss = run(r0, r1), rail = (h: number, w: number, t: number) => mid.use(guard).run(ss, rect(O - w / 2, O + w / 2, h, h + t, q === 2 && w > 0.06 ? 0.012 : 0, 0.85, 1.1), top, false);
  rail(RAIL - 0.12, 0.07, 0.05);
  rail(CURB + 0.08, 0.04, 0.04);
  const n = q ? Math.max(1, Math.round((r1 - r0) / 1.9)) : 1, gap = (r1 - r0) / n;
  for (let i = 0; i < n; i++) {
    const a = r0 + gap * i;
    if (i) {
      const y = top(a);
      mid.use(guard).box(a, O, y + CURB, y + RAIL - 0.04, 0.08, 0.08, 0.01, false);
      mid.box(a, O, y + RAIL - 0.04, y + RAIL - 0.01, 0.1, 0.1, 0.012, false);
      if (fine) {
        fine.use(guard).box(a, O, y + CURB, y + CURB + 0.02, 0.18, 0.18, 0, false);
        for (const u of [-0.065, 0.065]) for (const v of [-0.065, 0.065]) fine.bolt(fine.P(a + u, O + v, y + CURB + 0.02), UP, 0.012);
      }
    }
    if (!q) continue;
    const m = Math.round(gap / 0.14);
    for (let k = 1; k < m; k++) {
      const s = a + (gap * k) / m, main = k % 3 === 0, D = main || !fine ? mid : fine;
      if ((!main && !fine) || s < w0 - 0.1 || s > w1 + 0.1) continue;
      const y = top(s), t = main ? 0.016 : 0.011, C = [[-t, -t], [t, -t], [t, t], [-t, t]];
      D.use(guard);
      for (let j = 0; j < 4; j++) {
        const P = C[j], Q = C[(j + 1) % 4], mu = (P[0] + Q[0]) / 2, N = mu ? D.fwd(s, mu) : D.out(s, (P[1] + Q[1]) / 2);
        const V = (r: number[], h: number) => D.P(s + r[0], O + r[1], y + h);
        D.k.faceTo(V(P, CURB + 0.12), V(Q, CURB + 0.12), V(Q, RAIL - 0.12), V(P, RAIL - 0.12), N[0], 0, N[2]);
      }
    }
  }
}
