
import type { XZ } from '../../../core/data.ts';
import { sideW } from '../layout.ts';
import type { Model } from '../model.ts';
import type { Barrier } from '../props.ts';
import { seedAt, TILE_M, watersOf, type Body, type Piece, type Waters } from '../realism/water-site.ts';
import { heldBy } from './held.ts';
import { Grid, Line, clamp, densify, dist, edgeDist, hashStr, inPoly, lerp, rng, segDist } from '../util.ts';

const REACH = 15;
const OUTER = new Set(['uiuc-wall:9.3_-416.7', 'uiuc-wall:8.9_-414.6', 'uiuc-wall:8.6_-412.4', 'uiuc-wall:-11.5_-406.6', 'uiuc-wall:16.7_-407.8', 'uiuc-wall:22.5_-407.7']);
const STOCK = /^prop_wall_(retaining|brick|concrete|stone)/;

const COURSE = 0.5;
const LIP = 0.3;
const IN = 0.12, OUT = 0.5;
const JOIN = 1.6;
const FLUSH = 0.8;

type Run = [XZ, XZ];
interface Plan { walls: Map<Barrier, Body>; bodies: Body[] }
const plans = new WeakMap<Model, Plan>();

const plain = (w: Barrier) => (w.kind === 'wall' || w.kind === 'curbwall') && (!w.asset || STOCK.test(w.asset)) && (!w.tags?.material || /stone|concrete/.test(w.tags.material));

function planOf(M: Model): Plan {
  let p = plans.get(M);
  if (p) return p;
  const bodies = watersOf(M).bodies.filter((b) => b.terraces && !b.hidden), walls = new Map<Barrier, Body>();
  plans.set(M, (p = { walls, bodies }));
  if (!bodies.length) return p;
  const byId = new Map<string, Body>(), near: Barrier[] = [];
  for (const w of M.F.barriers) {
    if (!plain(w)) continue;
    const [x, z] = w.pts[0];
    const b = bodies.find(({ z: q }) => x > q.b.minX - 60 && x < q.b.maxX + 60 && z > q.b.minZ - 60 && z < q.b.maxZ + 60);
    if (!b) continue;
    near.push(w);
    if (!byId.has(w.id) && (OUTER.has(w.id) || densify(w.pts, 3).some(([u, v]) => edgeDist(b.z.poly, u, v) < REACH))) byId.set(w.id, b);
  }
  for (const w of near) { const b = byId.get(w.id); if (b) walls.set(w, b); }
  return p;
}

export const terraceWall = (M: Model, w: Barrier) => planOf(M).walls.has(w);

export const linedShore = (b: Body) => b.terraces;

function* lengths(L: number, row: number, R: () => number, slope: number) {
  const k = clamp(0.09 / Math.max(Math.abs(slope), 0.01), 0.65, 1);
  for (let s = 0; s < L - 0.01;) {
    let len = Math.min(L - s, ((s === 0 && row % 2 ? 0.9 : 1.7) + R() * 1.1) * k);
    if (L - s - len < 0.8 * k) len = L - s;
    yield [s, s + len] as const;
    s += len;
  }
}

function chains(ws: Barrier[]) {
  const out: { w: Barrier; pts: XZ[] }[] = [];
  for (const w of ws) {
    const last = out[out.length - 1];
    if (last && last.w.id === w.id && last.w.h === w.h && dist(last.pts[last.pts.length - 1], w.pts[0]) < 0.05) last.pts.push(...w.pts.slice(1));
    else out.push({ w, pts: [...w.pts] });
  }
  return out;
}

function wall(W: Waters, b: Body, w: Barrier, pts: XZ[], out: number[]) {
  const t = W.M.t, line = new Line(pts), R = rng(hashStr(w.id) ^ Math.floor(seedAt(pts[0][0], pts[0][1], 9) * 2 ** 31));
  const rows = Math.max(1, Math.round(w.h / COURSE)), ch = w.h / rows;
  const cuts = [0];
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, c, d] = [pts[i - 1], pts[i], pts[i + 1]], l1 = dist(a, c) || 1, l2 = dist(c, d) || 1;
    if (((c[0] - a[0]) * (d[0] - c[0]) + (c[1] - a[1]) * (d[1] - c[1])) / (l1 * l2) < 0.85) cuts.push(line.s[i]);
  }
  cuts.push(line.len);
  for (let k = 1; k < cuts.length; k++) {
    const s0 = cuts[k - 1], L = cuts[k] - s0;
    if (L < 0.05) continue;
    const slope = (t.at(...line.pt(s0 + L)) - t.at(...line.pt(s0))) / L;
    for (let r = 0; r < rows; r++) for (const [u, v] of lengths(L, r, R, slope)) {
      const A = line.pt(s0 + u), B = line.pt(s0 + v), len = dist(A, B);
      if (len < 0.05) continue;
      let x = (A[0] + B[0]) / 2, z = (A[1] + B[1]) / 2;
      const yaw = Math.atan2(A[1] - B[1], B[0] - A[0]);
      const ga = t.at(A[0], A[1]), gb = t.at(B[0], B[1]), g = (ga + gb) / 2, water = W.surface(b, x, z);
      const sink = r ? 0.04 + Math.abs(ga - gb) / 2 : Math.max(0.5 + Math.abs(ga - gb) / 2, g - water + 0.4);
      const top = r === rows - 1 ? R() * 0.03 : 0.03, off = edgeDist(b.z.poly, x, z);
      let depth = 0.6 + R() * 0.08 + (rows - 1 - r) * 0.08;
      if (!r && off < FLUSH + 0.1 && !inPoly(b.z.poly, x, z)) {
        const nx = (B[1] - A[1]) / len, nz = (A[0] - B[0]) / len, side = W.at(x + nx * (off + 0.3), z + nz * (off + 0.3)) ? 1 : W.at(x - nx * (off + 0.3), z - nz * (off + 0.3)) ? -1 : 0;
        const grow = side ? Math.max(0, off + IN - depth / 2) : 0;
        depth += grow; x += nx * side * grow / 2; z += nz * side * grow / 2;
      }
      const wet = off < 2.5 || inPoly(b.z.poly, x, z) ? water + 0.1 : g - 0.25;
      out.push(x, g + r * ch - sink, z, yaw, len + 0.06, ch + sink + top, depth, R(), wet);
    }
  }
}

function taken(M: Model, x: number, z: number) {
  if (M.ground(x, z, -1e9).st || M.F.inBuilding(x, z)) return true;
  for (const h of M.g.near(x, z, 8, (e) => !e.hidden)) {
    const st = M.L.streets[h.e.i];
    if ((h.e.bridge || st?.prof) && h.d < h.e.hw + (st ? Math.max(sideW(st.side[0]), sideW(st.side[1])) : 0) + 0.35) return true;
  }
  return false;
}

function shores(W: Waters, b: Body) {
  const q = b.z.b, ps: Piece[] = [];
  for (let i = Math.floor(q.minX / TILE_M); i <= Math.floor(q.maxX / TILE_M); i++) for (let j = Math.floor(q.minZ / TILE_M); j <= Math.floor(q.maxZ / TILE_M); j++)
    for (const p of W.pieces(i, j)) if (p.body === b) ps.push(p);
  const key = (x: number, z: number) => `${Math.round(x * 100)},${Math.round(z * 100)}`;
  const from = new Map(ps.map((p) => [key(p.ax, p.az), p])), next = new Map<Piece, Piece>(), led = new Set<Piece>();
  for (const p of ps) {
    const n = from.get(key(p.bx, p.bz));
    if (n && n.nx * p.nx + n.nz * p.nz > 0.9999) { next.set(p, n); led.add(n); }
  }
  const out: Piece[] = [];
  for (const p of ps) {
    if (led.has(p)) continue;
    let e = p;
    while (next.has(e)) e = next.get(e)!;
    out.push({ ...p, bx: e.bx, bz: e.bz });
  }
  return out;
}

function beside(runs: Grid<Run>, x: number, z: number, nx: number, nz: number) {
  let best = NaN;
  for (const [a, b] of runs.near(x, z, JOIN)) {
    const l = dist(a, b) || 1;
    if (Math.abs(((b[0] - a[0]) * nx + (b[1] - a[1]) * nz) / l) > 0.6) continue;
    if (segDist(x, z, a, b) > JOIN) continue;
    const ex = b[0] - a[0], ez = b[1] - a[1], den = -nx * ez + nz * ex;
    if (Math.abs(den) < 1e-6) continue;
    const o = ((a[0] - x) * ez - (a[1] - z) * ex) / den, s = ((a[0] - x) * -nz + (a[1] - z) * nx) / den;
    if (s < -0.05 || s > 1.05 || o < -0.8 || o > JOIN) continue;
    if (Number.isNaN(best) || o < best) best = o;
  }
  return best;
}

function shore(W: Waters, p: Piece, runs: Grid<Run>, props: Grid<XZ>, out: number[]) {
  const M = W.M, b = p.body, L = Math.hypot(p.bx - p.ax, p.bz - p.az), R = rng(Math.floor(seedAt(p.ax, p.az, 7) * 2 ** 31));
  const yaw = Math.atan2(p.nx, p.nz), at = (s: number, o: number): XZ => [lerp(p.ax, p.bx, s / L) - p.nx * o, lerp(p.az, p.bz, s / L) - p.nz * o];
  const free = (s: number) => {
    const held = heldBy(M);
    if (held?.terraces(...at(s, 0))) return false;
    for (const o of [-IN, OUT * 0.8]) { const [x, z] = at(s, o); if (taken(M, x, z)) return false; }
    const [x, z] = at(s, 0.2);
    return !props.some(x, z, 1, (q) => Math.hypot(q[0] - x, q[1] - z) < 0.9);
  };
  const n = Math.max(1, Math.ceil(L / 0.25));
  let start = -1;
  for (let k = 0; k <= n; k++) {
    const ok = k < n && free(((k + 0.5) / n) * L);
    if (ok && start < 0) start = k;
    if (ok || start < 0) continue;
    const s0 = (start / n) * L, len = ((k - start) / n) * L;
    start = -1;
    if (len < 0.4) continue;
    for (const [u, v] of lengths(len, 0, R, (W.surface(b, ...at(s0 + len, 0)) - W.surface(b, ...at(s0, 0))) / len)) {
      const m = s0 + (u + v) / 2, [mx, mz] = at(m, 0), A = at(s0 + u, 0), B = at(s0 + v, 0);
      const ya = W.surface(b, A[0], A[1]), yb = W.surface(b, B[0], B[1]), y = (ya + yb) / 2;
      const back = beside(runs, mx, mz, p.nx, p.nz);
      if (back < FLUSH) continue;
      const joined = back <= JOIN, reach = joined ? back : OUT, front = -IN + R() * 0.04;
      const [x, z] = at(m, (reach + front) / 2), [gx, gz] = at(m, reach);
      const g = M.t.at(gx, gz);
      const top = Math.max(Math.max(ya, yb) + (joined ? 0.22 : LIP) + R() * 0.03, Math.min(g + 0.12, y + 0.6));
      const base = Math.min(ya, yb, g) - 0.4;
      out.push(x, base, z, yaw, v - u + 0.06, top - base, clamp(reach - front, 0.4, 2), R(), y);
    }
  }
}

function unheld(M: Model, pts: XZ[]): XZ[][] {
  const held = heldBy(M);
  if (!held) return [pts];
  const d = densify(pts, 0.5), res: XZ[][] = [];
  let cur: XZ[] = [];
  for (const p of d) {
    if (!held.terraces(p[0], p[1])) { cur.push(p); continue; }
    if (cur.length > 1) res.push(cur);
    cur = [];
  }
  if (cur.length === d.length) return [pts];
  if (cur.length > 1) res.push(cur);
  return res.map((r) => r.filter((p, i) => !i || i === r.length - 1 || pts.some((q) => q[0] === p[0] && q[1] === p[1])));
}

export function layTerraces(W: Waters, modelled: Set<number>, out: number[]) {
  const M = W.M, { walls, bodies } = planOf(M);
  for (const b of bodies) {
    const ws = M.F.barriers.filter((w, i) => !w.off && walls.get(w) === b && !modelled.has(M.F.items.length + i));
    const runs = new Grid<Run>(8), props = new Grid<XZ>(8);
    for (const c of chains(ws).flatMap((q) => unheld(M, q.pts).map((pts) => ({ w: q.w, pts })))) {
      wall(W, b, c.w, c.pts, out);
      for (let i = 1; i < c.pts.length; i++) runs.add([c.pts[i - 1], c.pts[i]], c.pts[i - 1][0], c.pts[i - 1][1], c.pts[i][0], c.pts[i][1]);
    }
    const q = b.z.b;
    for (const it of M.F.items) if (!it.off && !it.fixed && it.x > q.minX - 2 && it.x < q.maxX + 2 && it.z > q.minZ - 2 && it.z < q.maxZ + 2) props.add([it.x, it.z], it.x, it.z);
    for (const p of shores(W, b)) shore(W, p, runs, props, out);
  }
}
