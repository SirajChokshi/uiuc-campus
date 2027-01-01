
import type { XZ } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import { SURF, type MeshBuf, type Surf } from '../mesh.ts';
import { inMass, type Detail, type Mass, type Model } from '../model.ts';
import { distToRing, edgesOf, obb, obbPoint, offsetRing, triangulate, type Edge } from '../poly.ts';
import { MODE, type Win } from '../style.ts';
import { DECK_GLOW, DECK_LIT } from './deck-tags.ts';

interface Pane { e: Edge; a: number; b: number; lo: number; hi: number; depth: number; floor: number; fh: number; i: number; v: number }
const noted = new WeakMap<object, Pane[]>();

export const openDeck = (w: Win) => w.mode === MODE.parking && w.floorH > 2 && w.floorH < 5 && !(w.lift && w.lift > 0) && !w.splay;

export function noteDeckPane(owner: object, m: MeshBuf, e: Edge, w: Win, a: number, b: number, lo: number, hi: number, depth: number) {
  if (!openDeck(w) || m.ni < 6) return;
  let l = noted.get(owner);
  if (!l) noted.set(owner, (l = []));
  l.push({ e, a, b, lo, hi, depth, floor: lo - w.sill, fh: w.floorH, i: m.ni - 6, v: m.idx[m.ni - 6] });
}

const surf = (c: number, s: number = SURF.concrete): Surf => ({ c, s });
const FLOOR = surf(0x8e8b85), SLAB = surf(0xa8a59e), GIRDER = surf(0x8a877f), POST = surf(0xb0ada6), LINING = surf(0xa29f98), CORE = surf(0xaaa79f);
const BAND = surf(0xc9a02a, SURF.plain), STRIPE = surf(0x3a5a86, SURF.plain), LINE = surf(0xd8d6ce, SURF.plain), LAMP = surf(0xfff2dc, SURF.plain);
const BUDGET = 24000;

export function fillDecks(owner: object, m: MeshBuf, model: Model, mi: number) {
  const panes = noted.get(owner);
  if (!panes?.length) return;
  noted.delete(owner);
  const q = model.masses[mi], d = model.detail![mi];
  if (model.site || d.arcs?.length || q.poly.length > 1 || q.area < 300 || d.roof.shape !== 'flat' || d.roof.skirt) return;
  const storeys = new Map<number, Pane[]>();
  for (const p of panes) {
    if (m.idx[p.i] !== p.v) continue;
    const k = [...storeys.keys()].find((y) => Math.abs(y - p.floor) < 0.5) ?? p.floor;
    (storeys.get(k) ?? storeys.set(k, []).get(k)!).push(p);
  }
  const ground = Math.max(...d.walls.flatMap((w) => w.runs.map((r) => r.g1)));
  let taken = -Infinity;
  for (const h of d.hollows ?? []) taken = Math.max(taken, h.top + 0.1);
  for (const o of model.doors ?? []) if (o.mass === mi && o.leaf === 'open') taken = Math.max(taken, o.ground + Math.max(o.h, 2.9) + 0.65);
  const plan = planOf(model, q, d);
  const start = m.ni, share = BUDGET / Math.max(1, model.masses.filter((k) => k.area >= 300).length);
  for (const [, list] of [...storeys].sort((x, y) => x[0] - y[0])) {
    if ((m.ni - start) / 3 > share) break;
    const { fh } = list[0], f0 = Math.min(...list.map((p) => p.floor)), lo = Math.min(...list.map((p) => p.lo)), hi = Math.max(...list.map((p) => p.hi));
    const floor = Math.max(f0, taken, q.grounded ? ground + 0.25 : f0), ceil = Math.min(q.y1 - 0.1, Math.max(f0 + fh - 0.25, hi + 0.15), f0 + fh);
    if (floor > lo - 0.05 || ceil < hi + 0.02 || ceil - floor < 1.9) continue;
    if (d.walls.some((w) => w.fit?.panels.some((k) => k.depth < -0.6 && k.y0 < ceil && k.y1 > floor))) continue;
    for (const p of list) m.idx.fill(p.v, p.i, p.i + 6);
    storey(new Pen(m, plan, floor, ceil), list);
  }
  m.paint(FLOOR);
}

interface Plan { ring: XZ[]; tris: [XZ, XZ, XZ][]; at(a: number, b: number): XZ; ux: number; uz: number; hl: number; hw: number; posts: XZ[]; lamps: XZ[]; cores: [XZ, XZ][]; blocks: { e: Edge; a: XZ; b: XZ; y0: number; y1: number }[]; runs: [number, number, number][]; stems: [number, number, number][] }

function planOf(model: Model, q: Mass, d: Detail): Plan {
  const o = obb(q.poly[0]), ring = q.poly[0], at = (a: number, b: number) => obbPoint(o, a, b);
  const inside = (p: XZ, pad: number) => inPolygon(q.poly, p[0], p[1]) && distToRing(ring, p[0], p[1]) > pad;
  const others = model.masses.filter((k, i) => k !== q && model.detail![i].style.arch !== 'canopy' && k.y0 < q.y1 - 1 && k.y1 > q.y0 + 1 && k.poly[0].some((p) => inMass(q, ...p) || q.poly[0].some((r) => inMass(k, ...r))));
  const clear = (p: XZ) => !others.some((k) => inMass(k, ...p) || distToRing(k.poly[0], ...p) < 0.8);
  const span = 2 * o.hw - 12, nr = Math.max(1, Math.round(span / 9)), rows = Array.from({ length: nr + 1 }, (_, i) => -span / 2 + (span * i) / nr);
  const len = 2 * o.hl, nc = Math.max(1, Math.round(len / 8.4)), cols = Array.from({ length: nc - 1 }, (_, i) => -o.hl + (len * (i + 1)) / nc);
  const posts: XZ[] = [], lamps: XZ[] = [];
  for (const b of rows) for (const a of cols) if (inside(at(a, b), 2.5) && clear(at(a, b))) posts.push([a, b]);
  const mids = [-o.hw + 3, ...rows.slice(1).map((b, i) => (b + rows[i]) / 2), o.hw - 3];
  for (const b of mids) for (let i = 0; i < nc; i++) { const a = -o.hl + (len * (i + 0.5)) / nc; if (inside(at(a, b), 1.5) && clear(at(a, b))) lamps.push([a, b]); }
  const cores: [XZ, XZ][] = [];
  const mid = rows.reduce((x, y) => (Math.abs(y) < Math.abs(x) ? y : x), rows[0]);
  let from = NaN;
  for (let a = -o.hl; a <= o.hl + 1; a += 1) {
    const ok = a < o.hl - 5 && a > -o.hl + 5 && inside(at(a, mid), 5);
    if (ok && Number.isNaN(from)) from = a;
    if (!ok && !Number.isNaN(from)) { if (a - from > 4) cores.push([[from, mid], [a - 1, mid]]); from = NaN; }
  }
  const across = (a: number, step: number) => {
    const out: [number, number, number][] = [];
    let lo = NaN;
    for (let b = -o.hw; b <= o.hw + step; b += step) {
      const ok = b <= o.hw && inside(at(a, b), 0.8);
      if (ok && Number.isNaN(lo)) lo = b;
      if (!ok && !Number.isNaN(lo)) { if (b - step > lo) out.push([a, lo - 0.6, b - step + 0.6]); lo = NaN; }
    }
    return out;
  };
  const runs = cols.flatMap((a) => across(a, 1.5)), stems: [number, number, number][] = [];
  for (let i = 0; i < nc; i++) for (const k of [0.3, 0.7]) stems.push(...across(-o.hl + (len * (i + k)) / nc, 3));
  const blocks: Plan['blocks'] = [];
  for (const k of others) for (const e of edgesOf(offsetRing(k.poly[0], 0.15))) {
    const n = Math.max(1, Math.ceil(e.len / 0.25)), P = (i: number): XZ => [e.a[0] + (e.tx * e.len * i) / n, e.a[1] + (e.tz * e.len * i) / n];
    let from = -1;
    for (let i = 0; i <= n + 1; i++) {
      const ok = i <= n && inside(P(i), 0.7);
      if (ok && from < 0) from = i;
      if (!ok && from >= 0) { if (i - 1 > from) blocks.push({ e, a: P(from), b: P(i - 1), y0: k.y0, y1: k.y1 }); from = -1; }
    }
  }
  return { runs, stems, ring, tris: triangulate(q.poly), at, ux: o.ux, uz: o.uz, hl: o.hl, hw: o.hw, posts, lamps, cores, blocks };
}

class Pen {
  readonly m: MeshBuf; readonly p: Plan; readonly f: number; readonly c: number;
  private glow = false; private gain = 1;
  constructor(m: MeshBuf, p: Plan, f: number, c: number) { this.m = m; this.p = p; this.f = f; this.c = c; }
  use(s: Surf, gain = 1) { this.m.paint(s, DECK_LIT); this.glow = false; this.gain = gain; return this; }
  lamp() { this.m.paint(LAMP, DECK_GLOW); this.glow = true; return this; }
  light(x: number, z: number) { return Math.min(1, (0.95 - 0.6 * Math.min(1, distToRing(this.p.ring, x, z) / 14)) * this.gain); }
  private v(x: number, y: number, z: number, nx: number, ny: number, nz: number) {
    const h = Math.hypot(nx, nz), side = ny < -0.5 ? 0.8 : ny > 0.5 ? 1 : 0.8 + 0.3 * Math.abs(nx * this.p.uz - nz * this.p.ux), tx = h > 0.05 ? nz / h : 1, tz = h > 0.05 ? -nx / h : 0;
    const bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx, k = this.glow ? 1 : 0.5 + 0.5 * Math.min(1, this.light(x, z) * side);
    return this.m.v(x, y, z, nx * k, ny * k, nz * k, x * tx + z * tz, x * bx + y * by + z * bz);
  }
  wall(a: XZ, b: XZ, y0: number, y1: number, nx: number, nz: number) {
    if (y1 - y0 < 1e-3) return;
    if ((b[1] - a[1]) * nx - (b[0] - a[0]) * nz > 0) [a, b] = [b, a];
    this.m.q(this.v(a[0], y0, a[1], nx, 0, nz), this.v(b[0], y0, b[1], nx, 0, nz), this.v(b[0], y1, b[1], nx, 0, nz), this.v(a[0], y1, a[1], nx, 0, nz));
  }
  flat(q: XZ[], y: number, up: number) {
    const [a, b, c] = q, cr = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
    const i = (cr * up < 0 ? [...q].reverse() : q).map((p) => this.v(p[0], y, p[1], 0, up, 0));
    for (let k = 1; k < i.length - 1; k++) this.m.tri(i[0], i[k], i[k + 1]);
  }
  rect(a0: number, a1: number, b0: number, b1: number): XZ[] { const P = this.p.at; return [P(a0, b0), P(a1, b0), P(a1, b1), P(a0, b1)]; }
  box(a0: number, a1: number, b0: number, b1: number, y0: number, y1: number, under = false) {
    const r = this.rect(a0, a1, b0, b1), { ux, uz } = this.p;
    this.wall(r[0], r[1], y0, y1, uz, -ux); this.wall(r[1], r[2], y0, y1, ux, uz); this.wall(r[2], r[3], y0, y1, -uz, ux); this.wall(r[3], r[0], y0, y1, -ux, -uz);
    if (under) this.flat(r, y0, -1);
  }
}

function storey(P: Pen, panes: Pane[]) {
  const { p, f, c } = P, H = c - f;
  for (const t of p.tris) { P.use(FLOOR).flat(t, f, 1); P.use(SLAB, 0.85).flat(t, c, -1); }

  const deep = Math.max(...panes.map((k) => k.depth)) + 0.03;
  const inner = offsetRing(p.ring, -deep), outer = edgesOf(p.ring);
  outer.forEach((e, i) => {
    const A = inner[i], B = inner[(i + 1) % inner.length];
    const S = (r: XZ) => (r[0] - e.a[0]) * e.tx + (r[1] - e.a[1]) * e.tz, W = (s: number, k = deep): XZ => [e.a[0] + e.tx * s - e.nx * k, e.a[1] + e.tz * s - e.nz * k];
    const s0 = S(A), s1 = S(B);
    if (s1 - s0 < 0.05) return;
    const face = (a: number, b: number, y0: number, y1: number) => { if (b - a > 1e-3) P.use(LINING, 0.7).wall(W(a), W(b), y0, y1, -e.nx, -e.nz); };
    const here = panes.filter((k) => k.e.nx * e.nx + k.e.nz * e.nz > 0.999 && Math.abs((k.e.a[0] - e.a[0]) * e.nx + (k.e.a[1] - e.a[1]) * e.nz) < 0.05)
      .map((k) => { const o = S(k.e.a); return { ...k, a: k.a + o, b: k.b + o }; }).filter((k) => k.b > s0 && k.a < s1).sort((x, y) => x.a - y.a);
    let s = s0;
    for (const k of here) {
      const a = Math.max(s, k.a), b = Math.min(s1, k.b);
      if (b <= a) continue;
      face(s, a, f, c); face(a, b, f, k.lo); face(a, b, k.hi, c);
      s = b;
      if (deep - k.depth > 0.005) {
        P.use(LINING, 0.8);
        P.wall(W(k.a, k.depth), W(k.a), k.lo, k.hi, e.tx, e.tz); P.wall(W(k.b, k.depth), W(k.b), k.lo, k.hi, -e.tx, -e.tz);
        const r = [W(k.a, k.depth), W(k.b, k.depth), W(k.b), W(k.a)];
        P.flat(r, k.lo, 1); P.flat(r, k.hi, -1);
      }
    }
    face(s, s1, f, c);
  });
  for (const k of p.blocks) if (k.y0 < c && k.y1 > f) P.use(CORE).wall(k.a, k.b, Math.max(f, k.y0), Math.min(c, k.y1), k.e.nx, k.e.nz);

  const drop = Math.min(0.5, Math.max(0.3, H - 2.2));
  for (const [a, b0, b1] of p.runs) P.use(GIRDER).box(a - 0.25, a + 0.25, b0, b1, c - drop, c, true);
  for (const [a, b0, b1] of p.stems) P.use(GIRDER, 0.9).box(a - 0.1, a + 0.1, b0, b1, c - drop * 0.6, c, true);
  for (const [a, b] of p.posts) {
    P.use(BAND).box(a - 0.3, a + 0.3, b - 0.3, b + 0.3, f, f + 1.0);
    P.use(POST, 1.2).box(a - 0.3, a + 0.3, b - 0.3, b + 0.3, f + 1.0, c - drop);
  }
  for (const [[a0, b], [a1]] of p.cores) {
    P.use(CORE, 0.8).box(a0, a1, b - 0.2, b + 0.2, f, f + 1.0);
    P.use(STRIPE).box(a0, a1, b - 0.2, b + 0.2, f + 1.0, f + 1.25);
    P.use(CORE, 0.8).box(a0, a1, b - 0.2, b + 0.2, f + 1.25, c);
  }
  for (const [a, b] of p.lamps) P.lamp().box(a - 0.7, a + 0.7, b - 0.1, b + 0.1, c - drop - 0.02, c - drop + 0.06, true);
  for (const k of [-1, 1]) for (let a = -p.hl + 6; a < p.hl - 6; a += 2.8) {
    const b0 = k * (p.hw - 0.9), b1 = k * (p.hw - 5.6);
    if (!inPolygon([p.ring], ...p.at(a, b0)) || !inPolygon([p.ring], ...p.at(a, b1))) continue;
    P.use(LINE).flat(P.rect(a - 0.06, a + 0.06, b0, b1), f + 0.015, 1);
  }
}
