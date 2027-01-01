
import type { Kit } from '../build.ts';
import { SURF, shade, type MeshBuf, type Surf } from '../mesh.ts';
import type { Edge } from '../poly.ts';
import { MODE, type Win } from '../style.ts';
import { B, L, R, T } from './facades-mesh.ts';
import { Brush } from './mf-parts-core.ts';

export const PANE = 512, PAINTED = 1024, LINES = 4096, MEMBER = 32768;

export type P2 = [number, number];
export interface Box { s0: number; s1: number; y0: number; y1: number }

export const paint = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const tone = (s: Surf, k: number): Surf => ({ c: shade(s.c, k), s: s.s });

export function noise(a: number, b = 0, c = 0) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

export class Glazier extends Brush {
  tier = 2;
  ground = 0;
  ku = 1; ou = 0; kv = 1; ov = 0;
  mapped = false;
  framing = 0;

  override v(s: number, y: number, o: number, ns: number, ny: number, no: number, ao = 1, u?: number, w?: number) {
    const e = this.e;
    if (this.framing && no < 0.95) {

      ao = Math.max(ao, this.framing * 0.9);
      const k = 0.5 + 0.5 * Math.min(1, ao), m = this.m, style = m.style, bay = m.bay;
      ns = ns * 0.4 + (this.m.nv & 1 ? 0.004 : 0); ny *= 0.4; no = 0.9;
      const l = k / Math.hypot(ns, ny, no);
      if (m.surf !== SURF.plain) { if (Math.abs(ns) > Math.abs(ny)) u = s + o; else w = y + o; }
      o += this.off; m.style = 0; m.bay = 0;
      const i = m.v(e.a[0] + e.tx * s + e.nx * o, y + this.base, e.a[1] + e.tz * s + e.nz * o, (e.tx * ns + e.nx * no) * l, ny * l, (e.tz * ns + e.nz * no) * l, u ?? s, w ?? y);
      m.style = style; m.bay = bay;
      return i;
    }
    const k = 0.5 + 0.5 * (ao < 0 ? 0 : ao > 1 ? 1 : ao);
    if (u === undefined) {
      if (this.mapped) { u = s * this.ku + this.ou; w = y * this.kv + this.ov; }
      else {
        const a = Math.abs(ns), b = Math.abs(ny), c = Math.abs(no);
        if (c >= a && c >= b) { u = s; w = y; } else if (a >= b) { u = ns > 0 ? s - o : s + o; w = y; } else { u = s; w = ny > 0 ? y - o : y + o; }
      }
    }
    o += this.off;
    return this.m.v(e.a[0] + e.tx * s + e.nx * o, y + this.base, e.a[1] + e.tz * s + e.nz * o, (e.tx * ns + e.nx * no) * k, ny * k, (e.tz * ns + e.nz * no) * k, u, w!);
  }

  at(q: number) { this.tier = q; this.lod = q >= 2 ? 0 : q ? 1 : 2; this.hi = q >= 2; this.close = q === 3; }

  override use(s: Surf, k = 1) {
    this.mapped = false; this.member = 0; this.framing = 0;
    this.m.style = 0; this.m.bay = 0; this.m.col = k === 1 ? s.c : shade(s.c, k); this.m.surf = s.s;
    return this;
  }
  wall(s: Surf, k = 1) { this.use(s, k); this.m.bay = this.ground; return this; }

  glaze(g: Row, r: Box, s: Surf, cell: number, storey: number) {
    this.member = 0; this.mapped = true; this.framing = 0;
    this.m.style = g.id; this.m.bay = g.bay; this.m.col = s.c; this.m.surf = s.s;
    const inset = 0.002;
    this.ku = (g.w - 2 * inset) / (r.s1 - r.s0); this.kv = (g.h - 2 * inset) / (r.y1 - r.y0);
    this.ou = cell * g.bay + (g.bay - g.w) / 2 + inset - r.s0 * this.ku;
    this.ov = storey * g.fh + g.sill + inset - r.y0 * this.kv;
    return this;
  }

  upright(s: number, w: number, y0: number, y1: number, o: number, g: number, ao = 1) {
    if (this.tier === 3) this.post(s, w, y0, y1, o, g, ao); else this.front(s - w / 2, s + w / 2, y0, y1, o, ao);
  }
  level(y: number, h: number, s0: number, s1: number, o: number, g: number, ao = 1) {
    if (this.tier === 3) this.rail(y, h, s0, s1, o, g, ao); else this.front(s0, s1, y - h / 2, y + h / 2, o, ao);
  }

  stroke(path: P2[], w: number, o: number, g: number, ao = 1, closed = false, deep = this.tier === 3) {
    const n = path.length;
    if (n < 2) return;
    const L: P2[] = [], R: P2[] = [], h = w / 2;
    for (let i = 0; i < n; i++) {
      const p = path[i], a = i > 0 ? path[i - 1] : closed ? path[n - 1] : p, b = i < n - 1 ? path[i + 1] : closed ? path[0] : p;
      let ax = p[0] - a[0], ay = p[1] - a[1], bx = b[0] - p[0], by = b[1] - p[1];
      const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
      if (la > 1e-9) { ax /= la; ay /= la; } else { ax = bx / (lb || 1); ay = by / (lb || 1); }
      if (lb > 1e-9) { bx /= lb; by /= lb; } else { bx = ax; by = ay; }
      let mx = -(ay + by), my = ax + bx;
      const lm = Math.hypot(mx, my) || 1;
      mx /= lm; my /= lm;
      const k = h / Math.max(0.5, mx * -ay + my * ax);
      L.push([p[0] + mx * k, p[1] + my * k]); R.push([p[0] - mx * k, p[1] - my * k]);
    }
    const last = closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const j = (i + 1) % n, a = L[i], b = L[j], c = R[j], d = R[i];
      if (deep && o - g > 0.004) {
        const p = path[i], q = path[j], nx = a[0] - d[0], ny = a[1] - d[1], l = Math.hypot(nx, ny) || 1, e = g + (o - g) * 0.35;
        this.quad([a[0], a[1], e, b[0], b[1], e, q[0], q[1], o, p[0], p[1], o], (nx / l) * 0.6, (ny / l) * 0.6, 1, ao * 0.7, ao);
        this.quad([d[0], d[1], e, c[0], c[1], e, q[0], q[1], o, p[0], p[1], o], (-nx / l) * 0.6, (-ny / l) * 0.6, 1, ao * 0.7, ao);
        continue;
      }
      this.quad([d[0], d[1], o, c[0], c[1], o, b[0], b[1], o, a[0], a[1], o], 0, 0, 1, ao);
    }
  }
}


export interface Row { id: number; bay: number; fh: number; w: number; h: number; sill: number }
export interface Glass {
  w: number; h: number; depth: number; bits: number; cols: number; rows: number;
  frame: number; frameW: number; lit: number; room: number; tint: number; mode?: number; trim?: number;
}

const STEP = Math.log(1.3);
const bucket = (v: number, step = STEP) => Math.round(Math.exp(Math.round(Math.log(Math.max(0.2, Math.min(12, v))) / step) * step) * 100) / 100;
const snap = (c: number, n = 32) => { const f = (s: number) => Math.min(255, Math.round(((c >> s) & 255) / n) * n) << s; return f(16) | f(8) | f(0); };

const MOST = 700;
const taken = new WeakMap<Kit['id'], Map<string, Row>>();

export function rowFor(kit: Kit, G: Glass): Row {
  let rows = taken.get(kit.id);
  if (!rows) taken.set(kit.id, (rows = new Map()));
  const make = (coarse: boolean) => {
    const step = coarse ? Math.log(2) : STEP, w = bucket(G.w, step), h = bucket(G.h, step);
    const depth = coarse ? 0.15 : Math.round(Math.min(0.6, G.depth) * 10) / 10;
    const bars = (G.bits & PAINTED) !== 0 || !(G.bits & PANE);
    const frame = bars ? snap(G.frame, coarse ? 85 : 32) : 0x808080;
    const fw = bars ? Math.round(G.frameW * (coarse ? 50 : 200)) / (coarse ? 50 : 200) : 0.04;
    const lit = Math.round(Math.min(3, Math.max(0, G.lit)) * (coarse ? 2 : 5)) / (coarse ? 2 : 5);
    const tint = G.tint === 0x2e3a40 ? G.tint : snap(G.tint, coarse ? 64 : 24);
    const trim = G.bits & PANE ? frame : snap(G.trim ?? G.frame, 64);
    const mode = G.mode ?? MODE.punched, cols = Math.max(1, Math.min(16, Math.round(G.cols))), nr = Math.max(1, Math.min(12, Math.round(G.rows)));
    return { key: `cw|${w}|${h}|${depth}|${G.bits}|${cols}|${nr}|${frame}|${fw}|${lit}|${G.room}|${tint}|${mode}|${trim}`, w, h, depth, frame, fw, lit, tint, trim, mode, cols, nr };
  };
  let r = make(false), had = rows.get(r.key);
  if (had) return had;
  if (rows.size >= MOST) { r = make(true); had = rows.get(r.key); if (had) return had; }
  const snug = !(G.bits & PANE), sill = snug ? 0.05 : 0.9;
  const fh = snug ? r.h + 0.1 : Math.max(3.2, Math.round((r.h + 1.6) * 100) / 100), bay = snug ? r.w + 0.1 : Math.max(3.4, Math.round((r.w + 0.8) * 100) / 100);
  const win: Win = {
    mode: r.mode, floorH: fh, w: r.w, h: r.h, sill, recess: r.depth, cols: r.cols, rows: r.nr, trim: r.trim, trimBits: G.bits,
    frame: r.frame, frameW: r.fw, seed: 271, lit: r.lit, room: G.room, band: 0, glass: r.tint, group: 1, shutter: 0, accent: 0, lift: snug ? 0.8 : 0,
  };
  const row = { id: kit.id(r.key, win), bay, fh, w: r.w, h: r.h, sill };
  rows.set(r.key, row);
  return row;
}

export const barsW = (t: number, cols: number, rows: number) => t / (cols * rows > 6 ? 0.42 : 0.72);


interface Piece { t: number; quad: boolean; s0: number; s1: number; y0: number; y1: number; o0: number; o1: number }
interface Scan { seen: number; pieces: Piece[]; end: number; mark: number;   added: [number, number][] }

const scans = new WeakMap<MeshBuf, Map<string, Scan>>();
const own = new WeakMap<MeshBuf, [number, number, number][]>();

function owned(m: MeshBuf) {
  let l = own.get(m);
  if (!l) own.set(m, (l = []));
  while (l.length && (l[l.length - 1][1] > m.ni || m.idx[l[l.length - 1][1] - 1] !== l[l.length - 1][2])) l.pop();
  return l;
}
export function claim(m: MeshBuf, from: number) {
  if (m.ni <= from) return;
  const l = owned(m);
  while (l.length && l[l.length - 1][0] >= from) l.pop();
  const last = l[l.length - 1];
  if (last && last[1] === from) { last[1] = m.ni; last[2] = m.idx[m.ni - 1]; } else l.push([from, m.ni, m.idx[m.ni - 1]]);
}

const BACK = 1.3, FORE = 0.35;

function scanOf(m: MeshBuf, e: Edge): Scan {
  let all = scans.get(m);
  if (!all) scans.set(m, (all = new Map()));
  const key = `${e.a[0].toFixed(3)},${e.a[1].toFixed(3)},${e.tx.toFixed(4)},${e.tz.toFixed(4)},${e.len.toFixed(2)}`;
  let S = all.get(key);
  if (!S || S.seen > m.ni || (S.seen >= 3 && (m.f[m.idx[S.seen - 3] * 10] !== S.mark || m.idx[S.seen - 3] !== S.end))) {
    S = { seen: 0, pieces: [], end: 0, mark: 0, added: [] };
    if (all.size > 64) all.clear();
    all.set(key, S);
  }
  if (S.seen === m.ni) return S;
  const skip: [number, number][] = S.added;
  for (const [a, b] of owned(m)) if (b > S.seen) skip.push([a, b]);
  skip.sort((a, b) => a[0] - b[0]);
  let k = 0;
  const f = m.f, I = m.idx, ax = e.a[0], az = e.a[1];
  for (let t = S.seen; t + 2 < m.ni; t += 3) {
    while (k < skip.length && skip[k][1] <= t) k++;
    if (k < skip.length && t >= skip[k][0]) { t = skip[k][1] - 3; continue; }
    const a = I[t], A = a * 10;
    if (a === I[t + 1]) continue;
    const oa = (f[A] - ax) * e.nx + (f[A + 2] - az) * e.nz;
    if (oa < -BACK || oa > FORE) continue;
    const quad = t + 5 < m.ni && I[t + 3] === a && I[t + 4] === I[t + 2] && I[t + 1] !== I[t + 5];
    if (!quad) note(S, m, e, t, false);
    else { if (!note(S, m, e, t, true)) note(S, m, e, t + 3, false); t += 3; }
  }
  S.seen = m.ni; S.added = [];
  if (m.ni >= 3) { S.end = m.idx[m.ni - 3]; S.mark = m.f[S.end * 10]; }
  return S;
}

function note(S: Scan, m: MeshBuf, e: Edge, t: number, quad: boolean): boolean {
  const f = m.f, I = m.idx;
  let s0 = Infinity, s1 = -Infinity, y0 = Infinity, y1 = -Infinity, o0 = Infinity, o1 = -Infinity;
  for (let i = 0; i < (quad ? 4 : 3); i++) {
    const A = I[t + (i < 3 ? i : 5)] * 10, dx = f[A] - e.a[0], dz = f[A + 2] - e.a[1];
    const s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz, y = f[A + 1];
    if (s < s0) s0 = s; if (s > s1) s1 = s; if (y < y0) y0 = y; if (y > y1) y1 = y; if (o < o0) o0 = o; if (o > o1) o1 = o;
  }
  if (o0 < -BACK || o1 > FORE || s1 < -0.5 || s0 > e.len + 0.5) return false;
  S.pieces.push({ t, quad, s0, s1, y0, y1, o0, o1 });
  return true;
}

type CV = number[];

function read(m: MeshBuf, e: Edge, i: number): CV {
  const f = m.f, A = i * 10, dx = f[A] - e.a[0], dz = f[A + 2] - e.a[1];
  return [dx * e.tx + dz * e.tz, f[A + 1], dx * e.nx + dz * e.nz, f[A + 3], f[A + 4], f[A + 5], f[A + 6], f[A + 7]];
}
const lerp = (a: CV, b: CV, t: number): CV => a.map((v, i) => v + (b[i] - v) * t);

function split(P: CV[], ax: number, at: number): [CV[], CV[]] {
  const lo: CV[] = [], hi: CV[] = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], da = a[ax] - at, db = b[ax] - at;
    if (da <= 1e-6) lo.push(a);
    if (da >= -1e-6) hi.push(a);
    if ((da < -1e-6 && db > 1e-6) || (da > 1e-6 && db < -1e-6)) { const c = lerp(a, b, da / (da - db)); c[ax] = at; lo.push(c); hi.push(c); }
  }
  return [lo, hi];
}

function emit(S: Scan, m: MeshBuf, e: Edge, src: number, P: CV[]) {
  if (P.length < 3) return;
  const Q = P.filter((p, i) => { const q = P[(i + 1) % P.length]; return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) > 1e-5; });
  if (Q.length < 3) return;
  let area = 0;
  for (let i = 1; i < Q.length - 1; i++) {
    const a = Q[0], b = Q[i], c = Q[i + 1], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  if (area < 2e-6) return;
  const bay = m.f[src * 10 + 8], style = m.f[src * 10 + 9], c = src * 4, col = (m.c[c] << 16) | (m.c[c + 1] << 8) | m.c[c + 2], surf = m.c[c + 3];
  const keep = [m.col, m.surf, m.bay, m.style];
  m.col = col; m.surf = surf; m.bay = bay; m.style = style;
  const v0 = m.nv, t = m.ni;
  for (const p of Q) m.v(e.a[0] + e.tx * p[0] + e.nx * p[2], p[1], e.a[1] + e.tz * p[0] + e.nz * p[2], p[3], p[4], p[5], p[6], p[7]);
  if (Q.length === 4) { m.q(v0, v0 + 1, v0 + 2, v0 + 3); note(S, m, e, t, true); }
  else for (let i = 1; i < Q.length - 1; i++) { const u = m.ni; m.tri(v0, v0 + i, v0 + i + 1); note(S, m, e, u, false); }
  [m.col, m.surf, m.bay, m.style] = keep;
}

const kill = (m: MeshBuf, p: Piece) => { const I = m.idx, a = I[p.t]; for (let i = 1; i < (p.quad ? 6 : 3); i++) I[p.t + i] = a; };

export interface Found {
  surf?: Surf; face?: number;
  glass?: number;
  kept?: number; lining?: Surf;
}

export function carve(m: MeshBuf, e: Edge, r: Box, o0: number, o1: number, inside = false, face = 0): Found {
  return clear(m, e, r, o0, o1, inside, face);
}

export function empty(m: MeshBuf, e: Edge, r: Box, g: number, face: number, reline?: Surf): Found {
  const out = clear(m, e, r, g - 0.01, face - 0.005, true, 0, { g, least: g + Math.min(0.1, (face - g) * 0.6), reline });
  out.kept ??= 0;
  return out;
}

function sideOf(p: Piece, r: Box, E: number) {
  const on = (a: number, b: number, at: number) => b - a < 0.003 && Math.abs((a + b) / 2 - at) < E;
  if (p.y1 - p.y0 > (r.y1 - r.y0) * 0.3) { if (on(p.s0, p.s1, r.s0)) return L; if (on(p.s0, p.s1, r.s1)) return R; }
  if (p.s1 - p.s0 > (r.s1 - r.s0) * 0.3) { if (on(p.y0, p.y1, r.y0)) return B; if (on(p.y0, p.y1, r.y1)) return T; }
  return 0;
}

function clear(m: MeshBuf, e: Edge, r: Box, o0: number, o1: number, inside: boolean, face: number, keep?: { g: number; least: number; reline?: Surf }): Found {
  const S = scanOf(m, e), out: Found = {}, E = 0.004, from = m.ni;
  let best = 0, widest = 0;
  const n = S.pieces.length;
  for (let i = 0; i < n; i++) {
    const p = S.pieces[i];
    if (p.t < 0 || p.s1 < r.s0 - E || p.s0 > r.s1 + E || p.y1 < r.y0 - E || p.y0 > r.y1 + E || p.o0 < o0 - E || p.o1 > o1 + E) continue;
    if (m.idx[p.t] === m.idx[p.t + 1]) { p.t = -1; continue; }
    const src = m.idx[p.t], flat = p.o1 - p.o0 < 0.01, style = m.f[src * 10 + 9];
    const ws = Math.min(p.s1, r.s1) - Math.max(p.s0, r.s0), wy = Math.min(p.y1, r.y1) - Math.max(p.y0, r.y0);
    const within = p.s0 > r.s0 - E && p.s1 < r.s1 + E && p.y0 > r.y0 - E && p.y1 < r.y1 + E;
    const f = m.f, A = src * 10, facing = flat && f[A + 3] * e.nx + f[A + 5] * e.nz > 0.4;
    if (facing && ws > 0 && wy > 0) {
      if (style > 0.5 && within && ws * wy > widest) { widest = ws * wy; out.glass = p.o0; }
      if (Math.abs(p.o0 - face) < 0.03 && ws * wy > best) {
        best = ws * wy; const c = src * 4;
        out.surf = { c: (m.c[c] << 16) | (m.c[c + 1] << 8) | m.c[c + 2], s: m.c[c + 3] }; out.face = p.o0;
      }
    }
    if (keep && within && !flat && !(style > 0.5) && p.o0 < keep.g + 0.01 && p.o1 > keep.least) {
      const side = sideOf(p, r, E);
      if (side) {
        const c = src * 4, to = keep.reline;
        out.kept = (out.kept ?? 0) | side;
        out.lining ??= to ?? { c: (m.c[c] << 16) | (m.c[c + 1] << 8) | m.c[c + 2], s: m.c[c + 3] };
        if (to) for (let i = 0; i < (p.quad ? 6 : 3); i++) { const j = m.idx[p.t + i] * 4; m.c[j] = (to.c >> 16) & 255; m.c[j + 1] = (to.c >> 8) & 255; m.c[j + 2] = to.c & 255; m.c[j + 3] = to.s; }
        continue;
      }
    }
    if (within) { kill(m, p); p.t = -1; continue; }
    if (inside) continue;
    if ((ws < E && p.s1 - p.s0 > E) || (wy < E && p.y1 - p.y0 > E)) continue;
    if ((p.s1 - p.s0 <= E && (p.s0 < r.s0 + E || p.s0 > r.s1 - E)) || (p.y1 - p.y0 <= E && (p.y0 < r.y0 + E || p.y0 > r.y1 - E))) continue;
    const I = m.idx, P = [read(m, e, I[p.t]), read(m, e, I[p.t + 1]), read(m, e, I[p.t + 2])];
    if (p.quad) P.push(read(m, e, I[p.t + 5]));
    kill(m, p); p.t = -1;
    const [below, rest] = split(P, 1, r.y0), [mid, above] = split(rest, 1, r.y1), [left, right0] = split(mid, 0, r.s0), [, right] = split(right0, 0, r.s1);
    emit(S, m, e, src, below); emit(S, m, e, src, above); emit(S, m, e, src, left); emit(S, m, e, src, right);
  }
  if (m.ni > from) S.added.push([from, m.ni]);
  if (S.pieces.length > 4000 && S.pieces.length > n) S.pieces = S.pieces.filter((p) => p.t >= 0);
  return out;
}

export function wallBeside(m: MeshBuf, e: Edge, r: Box): Surf | undefined {
  const S = scanOf(m, e), s = r.s0 > 0.1 ? r.s0 - 0.05 : r.s1 + 0.05, y = (r.y0 + r.y1) / 2;
  for (const p of S.pieces) {
    if (p.t < 0 || s < p.s0 || s > p.s1 || y < p.y0 || y > p.y1 || Math.abs(p.o0) > 0.01 || Math.abs(p.o1) > 0.01) continue;
    const i = m.idx[p.t], A = i * 10, c = i * 4;
    if (i === m.idx[p.t + 1] || m.f[A + 3] * e.nx + m.f[A + 5] * e.nz < 0.4) continue;
    return { c: (m.c[c] << 16) | (m.c[c + 1] << 8) | m.c[c + 2], s: m.c[c + 3] };
  }
  return undefined;
}

export function glassIn(m: MeshBuf, e: Edge, r: Box, face = 0): number | undefined {
  const S = scanOf(m, e), E = 0.03;
  let widest = 0, at: number | undefined;
  for (const p of S.pieces) {
    if (p.t < 0 || p.o1 - p.o0 > 0.01 || p.o0 > face - 0.04 || p.s0 < r.s0 - E || p.s1 > r.s1 + E || p.y0 < r.y0 - E || p.y1 > r.y1 + E) continue;
    if (!(m.f[m.idx[p.t] * 10 + 9] > 0.5)) continue;
    const a = (p.s1 - p.s0) * (p.y1 - p.y0);
    if (a > widest) { widest = a; at = p.o0; }
  }
  return at;
}
