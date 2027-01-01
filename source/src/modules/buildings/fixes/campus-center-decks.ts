
import type { XZ } from '../../../core/data.ts';
import type { SignSpot } from '../build.ts';
import { DECK_GLOW, DECK_LIT } from '../landmarks/deck-tags.ts';
import { SURF, type MeshBuf, type Surf } from '../mesh.ts';

const surf = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const conc = (c: number) => surf(c, SURF.concrete);
const FLOOR = conc(0x8e8b85), SLAB = conc(0xaaa79f), GIRDER = conc(0x9c9992), POST = conc(0xc8c5be), WALL = conc(0xa09d96), DADO = conc(0x7c7973);
const BAND = surf(0xd8a520), STRIPE = surf(0x3d64a0), LINE = surf(0xe6e4dc), LAMP = surf(0xfff2dc);
const RED = surf(0xc42a20), WHITE = surf(0xf0eee8), BLACK = surf(0x26282b), STEEL = surf(0xa8acb0), BODY = surf(0x56606c), BLUE = surf(0x2a5cb8);
const SCREEN = surf(0x4a6c8c), GREEN = surf(0x2a9a48), STOP = surf(0xa02a20), PIPE = surf(0x7a4a40);

export const SKIN_T = 0.5;
export type Face = 'N' | 'S' | 'W';
export interface Mouth { face: Face; a: number; b: number; y0: number; y1: number }
type Rect = [s0: number, s1: number, d0: number, d1: number];
interface Level { f0: number; f1: number; ceil: number; rects: Rect[]; mouths: Mouth[]; ground?: boolean }
interface Drive { a: number; b: number; lip: [number, number] }

export interface Decks { ne: XZ; nw: XZ; se: XZ; sw: XZ; W: number; D: number; base: number; levels: Level[]; drives: Drive[] }

const RAMP = 1.8, BLEND = 1.5;
const GRID_S = [7.6, 16.2, 23.6, 31.4], LOW_D = [7, 14.6, 22.6, 30.6, 38.6, 45.6];
const HIGH_D = [4.2, 11, 18.6, 26.2, 33.8, 41.4, 48.2];
export const UPPER: [number, number][] = [[4.3, 7.25], [8.2, 11.5], [12.9, 16.1]];

function world(k: Decks, s: number, d: number): XZ {
  const u = s / k.W, v = d / k.D;
  const L = (i: 0 | 1) => (k.ne[i] + (k.nw[i] - k.ne[i]) * u) * (1 - v) + (k.se[i] + (k.sw[i] - k.se[i]) * u) * v;
  return [L(0), L(1)];
}
export function local(k: Decks, [x, z]: XZ): XZ {
  const dx = x - k.ne[0], dz = z - k.ne[1];
  const ux = (k.nw[0] - k.ne[0]) / k.W, uz = (k.nw[1] - k.ne[1]) / k.W, vx = (k.se[0] - k.ne[0]) / k.D, vz = (k.se[1] - k.ne[1]) / k.D;
  const det = ux * vz - uz * vx;
  return [(dx * vz - dz * vx) / det, (ux * dz - uz * dx) / det];
}

export function planDecks(ne: XZ, nw: XZ, se: XZ, sw: XZ, base: number, ground: (x: number, z: number) => number): Decks {
  const W = Math.hypot(nw[0] - ne[0], nw[1] - ne[1]), D = Math.hypot(se[0] - ne[0], se[1] - ne[1]);
  const k: Decks = { ne, nw, se, sw, W, D, base, levels: [], drives: [] };
  const t = SKIN_T, all: Rect = [t, W - t, t, D - t];
  const rows: number[] = [];
  for (let j = 0; j <= 12; j++) {
    let top = -Infinity;
    for (let i = 0; i <= 10; i++) top = Math.max(top, ground(...world(k, (W * i) / 10, (D * j) / 12)) - base);
    rows.push(top);
  }
  const fit = (rise: number) => Math.max(...rows.map((g, j) => g - (rise * j) / 12)) + 0.07;
  const rise = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6].reduce((x, y) => (fit(y) < fit(x) - 0.02 ? y : x)), f0 = fit(rise);
  k.levels.push({ f0, f1: f0 + rise, ceil: Math.max(3.5, f0 + rise + 3.1), rects: [all], mouths: [], ground: true });
  k.levels.push({ f0: UPPER[0][0], f1: UPPER[0][0], ceil: UPPER[0][1], rects: [all], mouths: [] });
  k.levels.push({ f0: UPPER[1][0], f1: UPPER[1][0], ceil: UPPER[1][1], rects: [all], mouths: [] });
  const [f, c] = UPPER[2];
  k.levels.push({ f0: f, f1: f, ceil: c, rects: [[t, W - t, t, 16.1], [19.5, W - t, 16.1, 39.7], [t, W - t, 39.7, D - t]], mouths: [] });
  return k;
}

const floorOf = (k: Decks, L: Level, d: number) => L.f0 + ((L.f1 - L.f0) * d) / k.D;

type V = [number, number, number];
const steps = (a: number, b: number, most: number) => { const n = Math.max(1, Math.ceil((b - a) / most - 1e-6)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

class Pen {
  readonly m: MeshBuf; readonly k: Decks; readonly L: Level; readonly lod: number;
  readonly ux: number; readonly uz: number;
  lamps: [number, number][] = [];
  private col = 0; private mode = 0; private gain = 1;
  constructor(m: MeshBuf, k: Decks, L: Level, lod: number) {
    this.m = m; this.k = k; this.L = L; this.lod = lod;
    this.ux = (k.nw[0] - k.ne[0]) / k.W; this.uz = (k.nw[1] - k.ne[1]) / k.W;
  }
  F(d: number) { return floorOf(this.k, this.L, d); }
  lit(f: Surf, gain = 1) { this.m.paint(f, DECK_LIT); this.col = f.c; this.mode = 0; this.gain = gain; return this; }
  even(f: Surf) { this.m.paint(f, DECK_LIT); this.col = f.c; this.mode = 1; return this; }
  glow(f: Surf) { this.m.paint(f, DECK_GLOW); this.mode = 2; return this; }

  reach(s: number, d: number) {
    let best = 30;
    for (const o of this.L.mouths) {
      const along = o.face === 'N' || o.face === 'S' ? s : d, into = o.face === 'N' ? d : o.face === 'S' ? this.k.D - d : this.k.W - s;
      best = Math.min(best, Math.hypot(Math.max(0, o.a - along, along - o.b) * 1.5, into));
    }
    return best;
  }
  private v(p: V, ns: number, ny: number, nd: number) {
    const [s, y, d] = p, [x, z] = world(this.k, s, d), Y = this.k.base + y;
    const nx = this.ux * ns + this.uz * nd, nz = this.uz * ns - this.ux * nd, h = Math.hypot(nx, nz);
    const tx = h > 0.05 ? nz / h : 1, tz = h > 0.05 ? -nx / h : 0, bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx;
    let g = 1;
    if (this.mode < 2) {
      const face = ny < -0.5 ? 0.86 : ny > 0.5 ? 1 : 0.78 + 0.26 * Math.abs(nd);
      let tone = face;
      if (this.mode === 1) g = 0.85 * face + 0.1;
      else {
        const r = this.reach(s, d), low = this.L.ground ? 0.3 : 0.15;
        g = clamp((low + (0.85 - low) * Math.exp(-r / (this.L.ground ? 4 : 6))) * this.gain * (0.6 + 0.4 * face));
        let pool = 0;
        for (const [ls, ld] of this.lamps) { const q = (ls - s) ** 2 + (ld - d) ** 2; if (q < 60) pool += 1 / (1 + q / 7); }
        tone = face * (0.72 + 0.32 * Math.min(1, pool)) * (1 - 0.2 * clamp(r / 22));
      }
      const c = this.col, ch = (i: number) => Math.min(255, Math.round(((c >> i) & 255) * tone)) << i;
      this.m.col = ch(16) | ch(8) | ch(0);
      g = 0.5 + 0.5 * clamp(g);
    }
    return this.m.v(x, Y, z, nx * g, ny * g, nz * g, x * tx + z * tz, x * bx + Y * by + z * bz);
  }
  quad(a: V, b: V, c: V, d: V, ns: number, ny: number, nd: number) {
    const m = this.m, i = m.nv;
    this.v(a, ns, ny, nd); this.v(b, ns, ny, nd); this.v(c, ns, ny, nd); this.v(d, ns, ny, nd);
    const f = m.f, A = i * 10, B = A + 10, C = A + 20;
    const ux = f[B] - f[A], uy = f[B + 1] - f[A + 1], uz = f[B + 2] - f[A + 2], vx = f[C] - f[A], vy = f[C + 1] - f[A + 1], vz = f[C + 2] - f[A + 2];
    if ((uy * vz - uz * vy) * f[A + 3] + (uz * vx - ux * vz) * f[A + 4] + (ux * vy - uy * vx) * f[A + 5] < 0) m.q(i, i + 3, i + 2, i + 1); else m.q(i, i + 1, i + 2, i + 3);
  }
  across(s0: number, s1: number, y0: number, y1: number, d: number, dir = -1) { if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) this.quad([s0, y0, d], [s1, y0, d], [s1, y1, d], [s0, y1, d], 0, 0, dir); }
  along(s: number, y0: number, y1: number, d0: number, d1: number, dir: number) { if (d1 - d0 > 1e-3 && y1 - y0 > 1e-3) this.quad([s, y0, d0], [s, y0, d1], [s, y1, d1], [s, y1, d0], dir, 0, 0); }
  flat(s0: number, s1: number, y: number, d0: number, d1: number, dir: number) { this.quad([s0, y, d0], [s1, y, d0], [s1, y, d1], [s0, y, d1], 0, dir, 0); }
  box(s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, skip = 0) {
    this.across(s0, s1, y0, y1, d0, -1); this.across(s0, s1, y0, y1, d1, 1);
    this.along(s0, y0, y1, d0, d1, -1); this.along(s1, y0, y1, d0, d1, 1);
    if (!(skip & 2)) this.flat(s0, s1, y1, d0, d1, 1);
    if (!(skip & 1)) this.flat(s0, s1, y0, d0, d1, -1);
  }
  post(s: number, d: number, w: number, t: number, y0: number, y1: number, skip = 1) { this.box(s - w / 2, s + w / 2, y0, y1, d - t / 2, d + t / 2, skip); }
  mark(s0: number, s1: number, d0: number, d1: number) {
    const P = (s: number, d: number): V => [s, this.F(d) + 0.02, d];
    this.quad(P(s0, d0), P(s1, d0), P(s1, d1), P(s0, d1), 0, 1, 0);
  }
}

function lining(P: Pen, face: Face | 'E', at: number, a: number, b: number, outer: boolean) {
  const { L } = P, ns = face === 'N' || face === 'S', dir = face === 'N' || face === 'E' ? 1 : -1;
  const foot = (t: number) => P.F(ns ? at : t) - (L.ground ? 0.5 : 0.05);
  const put = (t0: number, t1: number, lo: number | null, hi: number | null) => {
    if (t1 - t0 < 1e-3) return;
    const ts = steps(t0, t1, P.lod ? 14 : 4.5);
    for (let i = 0; i < ts.length - 1; i++) {
      const p = ts[i], q = ts[i + 1], l0 = lo ?? foot(p), l1 = lo ?? foot(q), h0 = hi ?? L.ceil, h1 = hi ?? L.ceil;
      if (h0 - l0 < 1e-3) continue;
      const Q = (t: number, y: number): V => (ns ? [t, y, at] : [at, y, t]);
      P.quad(Q(p, l0), Q(q, l1), Q(q, h1), Q(p, h0), ns ? 0 : dir, 0, ns ? dir : 0);
    }
  };
  const solid = (t0: number, t1: number) => {
    const f = Math.max(P.F(ns ? at : t0), P.F(ns ? at : t1));
    if (P.lod) { P.lit(WALL, 0.8); put(t0, t1, null, null); return; }
    P.lit(DADO, 0.8); put(t0, t1, null, f + 1.0);
    P.lit(STRIPE, 0.9); put(t0, t1, f + 1.0, f + 1.25);
    P.lit(WALL, 0.8); put(t0, t1, f + 1.25, null);
  };
  let t = a;
  const here = outer ? L.mouths.filter((o) => o.face === face && o.b > a && o.a < b).sort((x, y) => x.a - y.a) : [];
  for (const o of here) {
    const p = Math.max(t, o.a), q = Math.min(b, o.b);
    solid(t, p);
    P.lit(WALL, 0.7); put(p, q, null, o.y0); put(p, q, o.y1, null);
    t = q;
  }
  solid(t, b);
}

function column(P: Pen, s: number, d: number, top: number) {
  const f = P.F(d);
  if (P.lod) { P.lit(POST, 1.3).post(s, d, 0.6, 0.6, f - 0.05, top, 3); return; }
  P.lit(BAND, 1.3).post(s, d, 0.6, 0.6, f - 0.05, f + 1.1, 3);
  P.lit(POST, 1.3).post(s, d, 0.6, 0.6, f + 1.1, top, 3);
}

function core(P: Pen, [s0, s1, d0, d1]: Rect) {
  const f = P.F((d0 + d1) / 2), c = P.L.ceil;
  if (P.lod) { P.lit(WALL).box(s0, s1, f - 0.5, c, d0, d1, 3); return; }
  P.lit(DADO).box(s0, s1, f - 0.5, f + 1.0, d0, d1, 3);
  P.lit(STRIPE).box(s0, s1, f + 1.0, f + 1.25, d0, d1, 3);
  P.lit(WALL).box(s0, s1, f + 1.25, c, d0, d1, 3);
}

function level(P: Pen) {
  const { k, L, lod } = P, c = L.ceil, H = c - L.f1, drop = L.ground ? 0.45 : clamp(H - 2.3, 0.4, 0.6), GRID_D = L.ground ? LOW_D : HIGH_D, under = c - drop;
  const inside = (s: number, d: number, pad = 0) => L.rects.some(([s0, s1, d0, d1]) => s > s0 + pad && s < s1 - pad && d > d0 - 0.01 && d < d1 + 0.01);
  const lift: Rect = [20.6, 26.6, 27.5, 32.5];
  const cores: Rect[] = L.ground ? [[17.4, 30.0, SKIN_T, 6.5], lift] : L.rects.length > 1 ? [lift] : [lift, [5, 33.5, 18.4, 18.8]];
  const inCore = (s: number, d: number, pad: number) => cores.some(([s0, s1, d0, d1]) => s > s0 - pad && s < s1 + pad && d > d0 - pad && d < d1 + pad);
  const rows = [SKIN_T, ...GRID_D, k.D - SKIN_T], cols = [SKIN_T, ...GRID_S, k.W - SKIN_T];
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < cols.length - 1; i++) {
    if (lod && (i + j) % 2) continue;
    if (!L.ground && P.reach((cols[i] + cols[i + 1]) / 2, (rows[j] + rows[j + 1]) / 2) > 14) continue;
    const s = (cols[i] + cols[i + 1]) / 2, d = (rows[j] + rows[j + 1]) / 2;
    const at = 3.75 + 3.1 * Math.round((s - 3.75) / 3.1);
    if (inside(at, d, 1) && !inCore(at, d, 1)) P.lamps.push([at, d]);
  }

  for (const [s0, s1, d0, d1] of L.rects) {
    const ss = steps(s0, s1, lod ? 20 : L.ground ? 3.8 : 7.6), ds = steps(d0, d1, lod ? 20 : L.ground ? 3.8 : 5.2);
    const pave = (a: number, b: number, p: number, q: number) => P.lit(FLOOR, 1.1).quad([a, P.F(p), p], [b, P.F(p), p], [b, P.F(q), q], [a, P.F(q), q], 0, 1, 0);
    const fs = L.ground ? [RAMP, ...ds.slice(1).filter((d) => d > RAMP + 0.5)] : ds;
    if (L.ground) {
      const dip = (s: number) => Math.min(P.F(d0), ...k.drives.map((g) => {
        const lip = s < g.a ? g.lip[0] : g.lip[1], off = Math.max(g.a - s, s - g.b, 0);
        return lip + (P.F(d0) - lip) * clamp(off / BLEND);
      }));
      const cuts = [...new Set([s0, s1, ...k.drives.flatMap((g) => [g.a - BLEND, g.a, g.b, g.b + BLEND]).filter((s) => s > s0 && s < s1)])].sort((x, y) => x - y);
      P.lit(FLOOR, 1.1);
      for (let i = 0; i < cuts.length - 1; i++) P.quad([cuts[i], dip(cuts[i]), d0], [cuts[i + 1], dip(cuts[i + 1]), d0], [cuts[i + 1], P.F(RAMP), RAMP], [cuts[i], P.F(RAMP), RAMP], 0, 1, 0);
    }
    for (let i = 0; i < ss.length - 1; i++) {
      for (let j = 0; j < fs.length - 1; j++) pave(ss[i], ss[i + 1], fs[j], fs[j + 1]);
      P.lit(SLAB, 0.85);
      for (let j = 0; j < ds.length - 1; j++) P.flat(ss[i], ss[i + 1], c, ds[j], ds[j + 1], -1);
    }
    const edge = (face: 'N' | 'S', d: number, probe: number) => {
      const next = L.rects.find((r) => r[2] < probe && r[3] > probe);
      if (!next) lining(P, face, d, s0, s1, true);
      else { lining(P, face, d, s0, Math.max(s0, next[0]), false); lining(P, face, d, Math.min(s1, next[1]), s1, false); }
    };
    edge('N', d0, d0 - 0.1); edge('S', d1, d1 + 0.1);
    lining(P, 'E', s0, d0, d1, false); lining(P, 'W', s1, d0, d1, true);

    for (const d of GRID_D) {
      if (d < d0 + 1 || d > d1 - 1 || (lod && P.reach((s0 + s1) / 2, d) > 13 && P.reach(s1 - 2, d) > 13)) continue;
      const gs = steps(s0, s1, lod ? 40 : 9.5);
      P.lit(GIRDER);
      for (let i = 0; i < gs.length - 1; i++) { P.across(gs[i], gs[i + 1], under, c, d - 0.25, -1); P.across(gs[i], gs[i + 1], under, c, d + 0.25, 1); P.flat(gs[i], gs[i + 1], under, d - 0.25, d + 0.25, -1); }
      for (const s of GRID_S) if (s > s0 + 1.5 && s < s1 - 1.5 && !inCore(s, d, 0.5) && (!lod || P.reach(s, d) < 13)) column(P, s, d, under);
    }
    if (!lod) {
      P.lit(GIRDER, 0.9);
      for (let s = 2.2; s < s1 - 1; s += 3.1) if (s > s0 + 1) for (let j = 0; j < rows.length - 1; j++) {
        const p = Math.max(d0, rows[j]), q = Math.min(d1, rows[j + 1]);
        if (q - p < 0.5 || (!L.ground && P.reach(s, (p + q) / 2) > 13)) continue;
        P.along(s - 0.1, c - 0.25, c, p, q, -1); P.along(s + 0.1, c - 0.25, c, p, q, 1); P.flat(s - 0.1, s + 0.1, c - 0.25, p, q, -1);
      }
    }
  }
  for (const r of cores) if (inside(r[0], r[2] + 0.1) && inside(r[1], r[3])) core(P, r);
  P.glow(LAMP);
  for (const [s, d] of P.lamps) {
    if (lod) { P.across(s - 0.75, s + 0.75, under - 0.1, under, d, -1); P.across(s - 0.75, s + 0.75, under - 0.1, under, d, 1); }
    else if (L.ground) P.post(s, d, 0.22, 1.4, under - 0.06, under + 0.02, 2);
    else P.post(s, d, 1.5, 0.22, under - 0.08, under, 2);
  }
  if (L.ground && !lod) { const f = P.F(3.6); P.lit(BODY).along(17.38, f, f + 2.2, 3.0, 4.2, -1); P.glow(GREEN).along(17.37, f + 2.3, f + 2.45, 3.4, 3.8, -1); }
  if (lod) return;

  P.lit(LINE, 1.2);
  if (L.ground) {
    for (let d = 9; d < 42; d += 2.7) for (const [a, b] of [[2.4, 7.4], [16.4, 21.4], [25.8, 31.2]]) if (!inCore(a, d, 0.6) && !inCore(b, d, 0.6)) P.mark(a, b, d - 0.06, d + 0.06);
    P.lit(PIPE);
    for (const s of [10.6, 33.9]) P.box(s - 0.04, s + 0.04, under - 0.08, under, LOW_D[0], k.D - SKIN_T, 2);
  } else for (let s = 2; s < k.W - 2; s += 2.8) {
    if (inside(s, 3)) P.mark(s - 0.06, s + 0.06, 1.0, 5.8);
    if (inside(s, k.D - 3)) P.mark(s - 0.06, s + 0.06, k.D - 5.8, k.D - 1.0);
  }
}

function barrier(P: Pen, s: number, d: number, base: number, dir: number, len: number) {
  P.even(BAND).post(s, d, 0.3, 0.32, base, base + 1.0);
  P.even(BLACK).post(s, d, 0.34, 0.36, base + 1.0, base + 1.07, 0);
  const y = base + 0.88, a = d - 0.22, n = P.lod ? 1 : Math.max(3, Math.round(len / 0.45));
  for (let i = 0; i < n; i++) {
    const p = s + dir * (-0.08 + ((len + 0.08) * i) / n), q = s + dir * (-0.08 + ((len + 0.08) * (i + 1)) / n);
    P.even(i % 2 ? RED : WHITE).box(Math.min(p, q), Math.max(p, q), y - 0.055, y + 0.055, a - 0.03, a + 0.03);
  }
  if (P.lod) return;
  P.even(BLACK).post(s, d - 0.18, 0.16, 0.05, y - 0.09, y + 0.09, 0);
  P.glow(STOP).across(s - 0.07, s + 0.07, base + 0.55, base + 0.65, d - 0.166);
}

function kiosk(P: Pen, s: number, d: number, base: number, dir: number) {
  P.even(BLACK).post(s, d, 0.28, 0.38, base, base + 0.12);
  P.even(BODY).post(s, d, 0.34, 0.46, base + 0.12, base + 1.3);
  P.even(BLUE).post(s, d, 0.36, 0.48, base + 1.3, base + 1.48, 0);
  if (P.lod) return;
  const on = (w: number, y0: number, y1: number, e = 0.176) => P.along(s + dir * e, base + y0, base + y1, d - w / 2, d + w / 2, dir);
  P.even(STEEL); on(0.38, 0.7, 1.26);
  P.glow(SCREEN); on(0.24, 1.06, 1.21, 0.182);
  P.glow(GREEN); on(0.08, 0.92, 1.0, 0.182);
  P.even(BLACK); on(0.14, 0.8, 0.84, 0.182);
  P.even(STEEL).across(s - 0.12, s + 0.12, base + 0.82, base + 1.24, d - 0.236);
  P.glow(SCREEN).across(s - 0.09, s + 0.09, base + 1.06, base + 1.2, d - 0.242);
  P.glow(GREEN).across(s - 0.04, s + 0.04, base + 0.91, base + 0.99, d - 0.242);
}

function arrow(P: Pen, s: number, d: number, dir: number) {
  const Q = (a: number, c: number): V => [s + a, P.F(d + c * dir) + 0.02, d + c * dir];
  P.lit(LINE, 1.2).quad(Q(-0.1, 0), Q(0.1, 0), Q(0.1, 1.3), Q(-0.1, 1.3), 0, 1, 0);
  P.quad(Q(-0.4, 1.3), Q(0.4, 1.3), Q(0.01, 2.1), Q(-0.01, 2.1), 0, 1, 0);
}

const CLEAR = 2.3;

function gates(P: Pen, { a, b, lip }: Drive, signs: SignSpot[]) {
  const w = b - a, mid = (a + b) / 2, two = w > 5, f = P.F(RAMP);
  P.lit(FLOOR, 1.1).quad([a, lip[0] - 0.04, -0.1], [b, lip[1] - 0.04, -0.1], [b, lip[1], SKIN_T], [a, lip[0], SKIN_T], 0, 1, 0);

  const d0 = RAMP, d1 = RAMP + 4.2, top = P.F(d1) + 0.15;
  const island = (s0: number, s1: number) => { P.lit(BAND, 1.2).box(s0, s1, f - 0.1, top, d0, d1, 3); P.lit(POST, 1.2).flat(s0, s1, top, d0, d1, 1); };
  const bollard = (s: number) => { if (!P.lod) P.even(BAND).post(s, d0 + 0.25, 0.16, 0.16, top, top + 0.95); };
  if (two) {
    island(mid - 0.45, mid + 0.45); bollard(mid);
    const reach = w / 2 - 0.45;
    barrier(P, mid - 0.22, d0 + 0.9, top, -1, reach);
    kiosk(P, mid + 0.2, d0 + 1.7, top, 1);
    barrier(P, mid + 0.22, d0 + 3.2, top, 1, reach);
    if (P.lod) return;
    P.lit(LINE, 1.2).mark(mid + 0.6, b - 0.2, d0 + 2.4, d0 + 2.7);
    arrow(P, mid + w / 4 + 0.2, d1 + 0.6, 1); arrow(P, mid - w / 4 - 0.2, d1 + 2.7, -1);
    const y = f + CLEAR, d = 1.0, half = 1.1;
    P.even(BAND).box(a + 0.3, b - 0.3, y, y + 0.2, d, d + 0.08);
    P.even(BLACK);
    for (let s = a + 0.35; s + 0.32 < b - 0.3; s += 0.4) if (s + 0.32 < mid - half || s > mid + half) P.quad([s, y, d - 0.006], [s + 0.18, y, d - 0.006], [s + 0.32, y + 0.2, d - 0.006], [s + 0.14, y + 0.2, d - 0.006], 0, 0, -1);
    for (const s of [a + 0.8, b - 0.8]) P.post(s, d + 0.04, 0.03, 0.03, y + 0.2, P.L.ceil, 3);
    P.even(BAND).box(mid - half, mid + half, y - 0.04, y + 0.24, d - 0.01, d + 0.09);
    const [x, z] = world(P.k, mid, d - 0.02);
    signs.push({ text: `CLEARANCE 7' 6"`, p: [x, P.k.base + y + 0.1, z], nx: -P.uz, nz: P.ux, w: half * 2, h: 0.28, fg: 0x111111, bg: BAND.c, serif: false, lit: true });
  } else {
    island(a, a + 0.65); bollard(a + 0.35);
    barrier(P, a + 0.35, d0 + 1.2, top, 1, w - 0.6);
    kiosk(P, a + 0.35, d0 + 2.8, top, 1);
    if (!P.lod) arrow(P, mid + 0.3, d1 + 2.7, -1);
  }
}

export function drawDecks(m: MeshBuf, k: Decks, lod: number, signs: SignSpot[]) {
  for (const L of k.levels) {
    const P = new Pen(m, k, L, lod);
    level(P);
    if (L.ground) for (const g of k.drives) gates(P, g, signs);
  }
  m.paint(FLOOR);
}
