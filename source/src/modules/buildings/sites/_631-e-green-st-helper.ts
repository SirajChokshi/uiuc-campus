
import type { KitWall, SiteKit } from '../realism/mf-site-kit.ts';
import { offsetRing, triangulate } from '../poly.ts';
import { FIN, turnDeck } from '../realism/roofwork-kit.ts';
import { SURF, at, edgeAB, mixc, shade, type Edge, type MeshBuf, type P3, type Surf, type XZ } from './_api.ts';

import { JOINT as CUT, joints as cut } from '../realism/brickwork-kit.ts';
import { crest, urn } from './_631-e-green-st-carving.ts';
import { course, drift, ease, hash, runs, sat, toned, type Knot } from './_631-e-green-st-stone.ts';

const FOOT = 7.6, SILL = 7.94, HEAD = 9.75, BAND = 10.0;
 
const SINK = FOOT - 0.05, SILL_W = FOOT + 0.16;
const EAVE = 10.18, CAP = 11.15, CROWN = 10.9, INNER = -0.1;
const BASE = 11.1, DECK = 12.45, RUN = 1.8;
const FRAME = 0x2e2b28;

const surf = (s: number, c: number): Surf => ({ s, c });
const dim = (a: Surf, k: number): Surf => ({ s: a.s, c: shade(a.c, k) });
const BRICK = surf(SURF.brick3, 0xdcc6a0);
const STONE = surf(SURF.dressed, 0xd6d0c4);
const TRIM_S = surf(SURF.dressed, 0xcfc8b8);
const BUFF = surf(SURF.dressed, 0xc4b498);
const PALE = surf(SURF.stucco, 0xc8c1b2);
const COPING = surf(SURF.dressed, 0xbdb6a8);
const BRONZE = surf(SURF.plain, FRAME);
const BLIND = surf(SURF.plain, 0x84919b);

class F {
  readonly b: MeshBuf; readonly e: Edge; readonly Y: number;
  constructor(b: MeshBuf, e: Edge, Y: number) { this.b = b; this.e = e; this.Y = Y; }
  p(s: number, y: number, o: number): P3 { return at(this.e, s, y + this.Y, o); }
  q(c: Surf, pts: P3[], ds = 0, dy = 0, dout = 1) {
    const e = this.e;
    this.b.paint(c).faceTo(pts.map(([s, y, o]) => this.p(s, y, o)), e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
  }
  front(c: Surf, s0: number, s1: number, y0: number, y1: number, o: number) {
    if (s1 - s0 > 1e-4 && y1 - y0 > 1e-4) this.b.paint(c).wall(this.e, s0, s1, y0 + this.Y, y1 + this.Y, s0, y0, o);
  }
  sheet(c: Surf, s0: number, s1: number, ys: number[], o: number, n: number, k: (s: number, y: number) => number, joint = 0) {
    const b = this.b.paint(c, joint ? cut(CUT.stone, joint) : 0), e = this.e, r = ys.length, v0 = b.nv;
    for (let i = 0; i <= n; i++) for (let j = 0; j < r; j++) {
      const s = s0 + ((s1 - s0) * i) / n, y = ys[j], t = k(s, y), l = 1 - 0.3 * sat(1 - t), Y = y + this.Y;
      b.col = toned(c, t);
      const q = b.v(e.a[0] + e.tx * s + e.nx * o, Y, e.a[1] + e.tz * s + e.nz * o, e.nx * l, 0, e.nz * l, s, Y);
      if (i && j) b.q(v0 + (i - 1) * r + j - 1, q - 1, q, q - r);
    }
    b.paint(c);
  }
  rear(c: Surf, s0: number, s1: number, y0: number, y1: number, o: number) { this.q(c, [[s0, y0, o], [s1, y0, o], [s1, y1, o], [s0, y1, o]], 0, 0, -1); }
  flat(c: Surf, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) { this.q(c, [[s0, y, o0], [s1, y, o0], [s1, y, o1], [s0, y, o1]], 0, up, 0); }
  side(c: Surf, s: number, y0: number, y1: number, o0: number, o1: number, k: number) { this.q(c, [[s, y0, o0], [s, y0, o1], [s, y1, o1], [s, y1, o0]], k, 0, 0); }
  box(c: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = '') {
    this.front(c, s0, s1, y0, y1, o1);
    if (!skip.includes('t')) this.flat(c, s0, s1, y1, o0, o1);
    if (!skip.includes('b')) this.flat(c, s0, s1, y0, o0, o1, -1);
    if (!skip.includes('l')) this.side(c, s0, y0, y1, o0, o1, -1);
    if (!skip.includes('r')) this.side(c, s1, y0, y1, o0, o1, 1);
  }
  reveal(c: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
    this.side(c, s0, y0, y1, o0, o1, 1); this.side(c, s1, y0, y1, o0, o1, -1);
    this.flat(STONE, s0, s1, y0, o0, o1); this.flat(c, s0, s1, y1, o0, o1, -1);
  }
  shape(c: Surf, pts: XZ[], o: number, depth = 0, back = false) {
    const e = this.e, b = this.b.paint(c), tris = triangulate([pts]);
    const sheet = (d: number, k: number) => {
      for (const t of tris) {
        const i = t.map(([s, y]) => b.v(...this.p(s, y, d), e.nx * k, 0, e.nz * k, s, y));
        const cr = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]);
        if (cr * k > 0) b.tri(i[0], i[1], i[2]); else b.tri(i[0], i[2], i[1]);
      }
    };
    sheet(o, 1);
    if (back) sheet(o - depth, -1);
    if (depth <= 0) return;
    let area = 0;
    pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; });
    const k = area > 0 ? 1 : -1;
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      this.q(c, [[p[0], p[1], o - depth], [q[0], q[1], o - depth], [q[0], q[1], o], [p[0], p[1], o]], (q[1] - p[1]) * k, (p[0] - q[0]) * k, 0);
    });
  }
  boss(c: Surf, s: number, y: number, o: number, rx: number, ry: number, h: number, n = 10) {
    const ring = (i: number, r: number, d: number): P3 => { const a = (i / n) * Math.PI * 2; return [s + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r, o + d]; };
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2, ds = Math.cos(a), dy = Math.sin(a);
      this.q(c, [ring(i, 1, 0), ring(i + 1, 1, 0), ring(i + 1, 0.72, h * 0.7), ring(i, 0.72, h * 0.7)], ds, dy, 0.6);
      this.q(c, [ring(i, 0.72, h * 0.7), ring(i + 1, 0.72, h * 0.7), [s, y, o + h]], ds * 0.3, dy * 0.3, 1);
    }
  }
}

function meet(e: Edge, o: number, g: Edge, o2: number) {
  const [x, , z] = at(e, 0, 0, o), [gx, , gz] = at(g, 0, 0, o2);
  return ((gx - x) * g.nx + (gz - z) * g.nz) / (e.tx * g.nx + e.tz * g.nz);
}

interface Opening { s: number; w: number; lights: number; wide?: boolean;   drop?: number }
interface Face {
  f: F; wall: KitWall; face: number; glass: number;
  next: Edge; nextFace: number; left: boolean;
  wins: Opening[];
}

const endAt = (A: Face, o: number, o2: number) => meet(A.f.e, o, A.next, o2);
const span = (A: Face, o: number, o2 = o - A.face + A.nextFace): [number, number] => (A.left ? [endAt(A, o, o2), A.f.e.len] : [0, endAt(A, o, o2)]);

function glazing(A: Face, w: Opening, y0: number, y1: number) {
  A.wall.pane(w.s - w.w / 2, w.s + w.w / 2, y0, y1, A.glass, { over: true, frame: '#2e2b28', shape: 'punched' });
}

function window(k: SiteKit, A: Face, w: Opening, y0: number) {
  const f = A.f, s0 = w.s - w.w / 2, s1 = w.s + w.w / 2, y1 = HEAD, g = A.glass, bar = y1 - 0.64, fine = k.lod === 0 && k.raw.close;
  f.reveal(dim(BRONZE, 1.15), s0, s1, y0, y1, g, A.face);
  glazing(A, w, y0, y1);
  const cuts = w.wide ? [0.28, 0.72] : Array.from({ length: w.lights - 1 }, (_, i) => (i + 1) / w.lights);
  const at01 = (t: number) => s0 + w.w * t, edges = [0, ...cuts, 1].map(at01);
  if (w.drop) {
    const y = y1 - (y1 - y0) * w.drop;
    f.sheet(BLIND, s0, s1, [bar, y1], g + 0.006, 1, (_, h) => (h > bar ? 0.8 : 0.92));
    if (fine) for (let i = 0; i + 1 < edges.length; i++) {
      const h = hash(Math.round(edges[i] * 5), 4, 2), yy = y + (h - 0.5) * 0.08;
      f.sheet(BLIND, edges[i], edges[i + 1], [yy, bar], g + 0.006, 1, (_, q) => (q < bar ? 1 : 0.9) * (0.95 + 0.08 * h));
      f.front(dim(BLIND, 0.75), edges[i], edges[i + 1], yy, yy + 0.035, g + 0.01);
    } else f.sheet(BLIND, s0, s1, [y, bar], g + 0.006, 1, (_, q) => (q < bar ? 1 : 0.92));
  }
  if (k.lod > 0) {
    f.front(BRONZE, s0, s1, bar - 0.035, bar + 0.035, g + 0.03);
    f.front(BRONZE, s0, s0 + 0.1, y0, y1, g + 0.03); f.front(BRONZE, s1 - 0.1, s1, y0, y1, g + 0.03);
    for (const c of cuts) f.front(BRONZE, at01(c) - 0.03, at01(c) + 0.03, y0, y1, g + 0.025);
    return;
  }
  const t = 0.11, d = g + 0.08, mu = 0.032, ft = 0.12;
  const bar2 = (a: number, b: number, lo: number, hi: number, o: number, skip: string) => (fine ? f.box(BRONZE, a, b, lo, hi, g, o, skip) : f.front(BRONZE, a, b, lo, hi, o));
  bar2(s0, s1, y0, y0 + ft, d + 0.02, 'blr');
  bar2(s0, s1, y1 - t, y1, d, 'tlr');
  bar2(s0, s0 + t, y0 + ft, y1 - t, d, 'tbl');
  bar2(s1 - t, s1, y0 + ft, y1 - t, d, 'tbr');
  bar2(s0 + t, s1 - t, bar - 0.035, bar + 0.035, d - 0.005, 'tlr');
  for (const c of cuts) bar2(at01(c) - mu, at01(c) + mu, y0 + ft, y1 - t, d - 0.012, 'tb');
  if (!fine || !A.left) return;
  const sash = dim(BRONZE, 1.2), r = 0.03;
  for (let i = 0; i + 1 < edges.length; i++) {
    const a = edges[i] + (i ? mu : t), b = edges[i + 1] - (i + 2 < edges.length ? mu : t), lo = y0 + ft, hi = bar - 0.035;
    f.front(sash, a, b, lo, lo + r, g + 0.025); f.front(sash, a, b, hi - r, hi, g + 0.025);
    f.front(sash, a, a + r, lo + r, hi - r, g + 0.025); f.front(sash, b - r, b, lo + r, hi - r, g + 0.025);
  }
}

function piers(A: Face, a: number, b: number): [number, number][] {
  const out: [number, number][] = [];
  let s = a;
  for (const w of A.wins) { out.push([s, w.s - w.w / 2]); s = w.s + w.w / 2; }
  out.push([s, b]);
  return out;
}

function attic(k: SiteKit, A: Face) {
  const f = A.f, o = A.face, near = k.lod === 0, fine = near && k.raw.close, [a, b] = span(A, o);
  const end = A.left ? b : a, out = A.left ? 1 : -1, seed = A.left ? 11 : 23;
  const UPPER = k.surf('brick_buff_mottled', '#b8a288');

  if (k.lod > 1) {
    f.front(BRICK, a, b, SINK, HEAD, o);
    f.front(STONE, a, b, SINK, SILL, o + 0.03);
    f.front(STONE, a, b, HEAD, EAVE, o);
    f.front(UPPER, a, b, EAVE, CROWN, o);
    f.front(dim(BUFF, 0.85), a, b, CROWN, CAP, o);
    f.side(BRICK, end, SINK, CAP, 0, o, out);
    for (const w of A.wins) glazing({ ...A, glass: o + 0.04 }, w, SILL_W, HEAD);
    return;
  }
  const cutJ = (p: number) => (near && k.fine ? p : 0), spans = (l: number, p: number) => (fine ? Math.max(1, Math.round(l / p)) : 1);
  const brick = (s: number, y: number) => 1 + (drift(s * 0.9, y * 1.2, seed) - 0.5) * 0.12 - 0.14 * ease(SILL + 0.6, SILL, y) - 0.1 * ease(HEAD - 0.4, HEAD, y) * runs(s, seed);
  const sillK = (s: number, y: number) => 1 - 0.18 * ease(SILL - 0.08, SINK + 0.05, y) * (0.6 + 0.8 * drift(s * 1.4, 2, seed + 1));
  const headK = (s: number, y: number) => 0.98 - 0.22 * ease(HEAD, BAND, y) * (0.4 + runs(s, seed + 2));
  const upperK = (s: number, y: number) => 1.02 + (drift(s * 1.6, y * 2.4, seed + 3) - 0.5) * 0.2 + (drift(s * 4.5, y * 5.5, seed + 6) - 0.5) * 0.16 - 0.25 * ease(CROWN - 0.45, CROWN, y) * (0.3 + runs(s, seed + 4)) - 0.12 * ease(EAVE + 0.3, EAVE, y);


  const run = piers(A, a, b), lip = A.left ? 0.03 : 0;
  run.forEach(([p, q], i) => {
    f.sheet(BRICK, p, q, near ? [SILL, SILL + 0.6, HEAD - 0.4, HEAD] : [SILL, HEAD], o, spans(q - p, 1.0), brick);
    if (!lip) {
      f.sheet(STONE, p, q, [SILL_W, SILL], o, spans(q - p, 0.6), sillK, cutJ(0.9));
      if (i < run.length - 1) f.side(STONE, q, SILL_W, SILL, 0, o, 1);
      f.side(STONE, p, SILL_W, SILL, 0, o, -1);
      return;
    }
    const [p2, q2] = span(A, o + lip);
    const l = i === 0 ? p2 : p, r = i === run.length - 1 ? q2 : q;
    f.sheet(STONE, l, r, [SILL_W, SILL - 0.03], o + lip, spans(r - l, 0.6), sillK, cutJ(0.9));
    f.q(STONE, [[l, SILL - 0.03, o + lip], [r, SILL - 0.03, o + lip], [q, SILL, o], [p, SILL, o]], 0, 1, 1);
    if (i > 0 || !A.left) f.side(STONE, l, SILL_W, SILL - 0.03, 0, o + lip, -1);
    if (i < run.length - 1 || A.left) f.side(STONE, r, SILL_W, SILL - 0.03, 0, o + lip, 1);
  });
  const [sa, sb] = span(A, o + lip);
  f.sheet(STONE, sa, sb, [SINK, SILL_W], o + lip, spans(sb - sa, 0.8), sillK, cutJ(0.9));
  f.side(STONE, end, SINK, SILL_W, 0, o + lip, out);
  f.side(BRICK, end, lip ? SILL - 0.03 : SILL, HEAD, 0, o, out);
  for (const w of A.wins) window(k, A, w, SILL_W);

  f.sheet(STONE, a, b, [HEAD, BAND], o, spans(b - a, 0.8), headK, cutJ(1.3));
  f.side(STONE, end, HEAD, BAND, 0, o, out);

  const x = (t: number, d: number) => { const [l, r] = span(A, d); return l + (r - l) * t; };
  const band = (K: Knot[], sd: number) => {
    course(f.b, f.e, BUFF, K.map(([d, y, t, g]): Knot => [o + d, y, t, g]), spans(b - a, 3), x, 0, sd, f.Y);
    for (let i = 0; i + 1 < K.length; i++) {
      const [d0, y0] = K[i], [d1, y1] = K[i + 1];
      if (y1 - y0 > 1e-4) f.q(BUFF, [[end, y0, 0], [end, y0, o + d0], [end, y1, o + d1], [end, y1, 0]], out, 0, 0);
    }
  };
  const B0 = BAND, C0 = CROWN;
  band(near ? [[0, B0, 0.8, 0.25], [0.03, B0 + 0.04, 0.95, 0.15], [0.08, B0 + 0.1, 0.92, 0.3], [0.08, B0 + 0.15, 1.02, 0.35], [0, EAVE + 0.02, 0.95, 0.35]]
    : [[0, B0, 0.9], [0.08, B0 + 0.1, 0.95], [0, EAVE + 0.02, 0.95]], seed + 5);
  f.sheet(UPPER, a, b, fine ? [EAVE, EAVE + 0.25, EAVE + 0.5, CROWN] : [EAVE, CROWN], o, spans(b - a, 0.7), upperK);
  f.side(UPPER, end, EAVE, CROWN, 0, o, out);
  band(near ? [[0, C0, 0.8, 0.25], [0.04, C0 + 0.04, 0.95, 0.2], [0.05, C0 + 0.09, 0.92, 0.25], [0.14, C0 + 0.15, 0.88, 0.3], [0.15, CAP - 0.02, 1, 0.3], [0.13, CAP, 0.95, 0.25], [INNER - o, CAP, 0.85, 0.3]]
    : [[0, C0, 0.88], [0.05, C0 + 0.08, 0.92], [0.14, C0 + 0.15, 0.92], [0.15, CAP, 0.95], [INNER - o, CAP, 0.9]], seed + 7);
  const [ia, ib] = span(A, INNER, INNER);
  f.rear(dim(COPING, 0.85), ia, ib, BASE - 0.02, CAP, INNER);
}

function tablet(k: SiteKit, f: F, s: number, o: number) {
  const hw = 0.34, y0 = 8.2, y1 = 9.55, a = s - hw, b = s + hw, t = 0.1, d = o + 0.05, field = o + 0.025;
  const sunk = dim(PALE, 0.95);
  if (k.lod > 1) { f.front(PALE, a, b, y0, y1, o + 0.03); return; }
  if (k.lod === 1) { f.box(PALE, a, b, y0, y1, o, d); return; }
  f.box(PALE, a, b, y0, y0 + t, o, d);
  f.box(PALE, a, b, y1 - t, y1, o, d);
  f.box(PALE, a, a + t, y0 + t, y1 - t, o, d, 'tb');
  f.box(PALE, b - t, b, y0 + t, y1 - t, o, d, 'tb');
  f.front(sunk, a + t, b - t, y0 + t, y1 - t, field);
  if (k.raw.close) urn(f.b, f.e, s, y0 + t + 0.05 + f.Y, y1 - t - 0.05 + f.Y, field, 2 * (hw - t) - 0.08, sunk);
}

function bricked(k: SiteKit, f: F, s: number, o: number) {
  if (k.lod > 1) return;
  const hw = 0.32, y0 = 8.2, spring = 9.1, rise = 0.18, n = k.lod ? 4 : 8;
  const arch = (r: number, up: number): XZ[] => Array.from({ length: n + 1 }, (_, i) => { const u = 1 - (2 * i) / n; return [s + u * r, spring + up + rise * Math.sqrt(Math.max(0, 1 - u * u))] as XZ; });
  const infill = surf(SURF.brick3, 0xe8d2ac), ring = dim(BRICK, 0.9);
  f.shape(infill, [[s - hw, y0], [s + hw, y0], ...arch(hw, 0)], o + 0.012);
  const d = 0.04, t = 0.08, outer = arch(hw + t, 0.14), inner = arch(hw, 0);
  for (let i = 0; i < n; i++) {
    const c = k.raw.close && i % 2 ? dim(ring, 0.94) : ring;
    f.q(c, [[...inner[i], o + d], [...inner[i + 1], o + d], [...outer[i + 1], o + d], [...outer[i], o + d]]);
    if (k.lod === 0) {
      f.q(c, [[...inner[i], o], [...inner[i + 1], o], [...inner[i + 1], o + d], [...inner[i], o + d]], 0, -1, 0);
      f.q(c, [[...outer[i], o], [...outer[i + 1], o], [...outer[i + 1], o + d], [...outer[i], o + d]], 0, 1, 0);
    }
  }
  for (const k2 of [-1, 1]) {
    const a = Math.min(s + k2 * hw, s + k2 * (hw + t)), b = a + t;
    if (k.lod) f.front(ring, a, b, y0, spring, o + d); else f.box(ring, a, b, y0, spring, o, o + d, 'tb');
  }
}

function cartouche(k: SiteKit, A: Face) {
  const f = A.f, o = A.face + 0.1, c = 6.55, y = 10.8, sc = 0.94;
  const P = (x: number, v: number): XZ => [c + x * sc, y + v * sc];
  if (k.lod > 1) { f.shape(TRIM_S, [P(-0.3, 0.2), P(0.3, 0.2), P(0.3, 0.9), P(0, 1.21), P(-0.3, 0.9)], o + 0.16, 0.3, true); return; }
  const outer: XZ[] = [[0, 0], [0.14, 0.03], [0.22, 0.12], [0.25, 0.24], [0.31, 0.3], [0.33, 0.38], [0.28, 0.46], [0.28, 0.72], [0.34, 0.8], [0.33, 0.9], [0.24, 0.96], [0.17, 1.0], [0.15, 1.1], [0.09, 1.18], [0, 1.21]];
  const half = k.lod ? outer.filter((_, i) => i % 3 === 0 || i === outer.length - 1) : outer;
  const outline = [...half.map(([x, v]) => P(x, v)), ...half.slice(1, -1).reverse().map(([x, v]) => P(-x, v))];
  const oval = (rx: number, ry: number, n = 18): XZ[] => Array.from({ length: n }, (_, i) => P(Math.cos((i / n) * 6.283) * rx, 0.6 + Math.sin((i / n) * 6.283) * ry));
  const boss = (x: number, v: number, d: number, rx: number, ry: number, h: number, n: number) => { const [s, w] = P(x, v); f.boss(TRIM_S, s, w, d, rx * sc, ry * sc, h, n); };
  f.box(TRIM_S, c - 0.32, c + 0.32, 10.85, CAP + 0.06, INNER - 0.15, o + 0.14);
  f.rear(dim(TRIM_S, 0.9), c - 0.32, c + 0.32, BASE, CAP + 0.06, INNER - 0.15);
  const back = o - 0.12;
  f.shape(dim(TRIM_S, 0.95), outline, o + 0.17, o + 0.17 - back, true);
  if (k.lod) { f.shape(dim(TRIM_S, 1.06), oval(0.18, 0.3, 10), o + 0.19); return; }
  if (k.raw.close) { crest(f.b, f.e, c, y + f.Y, o + 0.17, TRIM_S); return; }
  f.shape(TRIM_S, oval(0.22, 0.35), o + 0.21, 0.04);
  f.shape(dim(TRIM_S, 0.86), oval(0.17, 0.29), o + 0.22);
  boss(0, 0.6, o + 0.22, 0.14, 0.25, 0.05, 10);
}

function party(f: F, prev: Edge, next: Edge, from: number, to: number) {
  const o = 0.06, y0 = CAP - 0.14;
  const S = (d: number): [number, number] => [meet(f.e, d, prev, from), meet(f.e, d, next, to)];
  const [a, b] = S(o), [ia, ib] = S(INNER), [wa, wb] = S(0);
  f.front(COPING, a, b, y0, CAP, o);
  f.q(dim(COPING, 0.97), [[a, CAP, o], [b, CAP, o], [ib, CAP, INNER], [ia, CAP, INNER]], 0, 1, 0);
  f.q(dim(COPING, 0.8), [[a, y0, o], [b, y0, o], [wb, y0, 0], [wa, y0, 0]], 0, -1, 0);
  f.rear(dim(COPING, 0.85), ia, ib, BASE - 0.02, CAP, INNER);
  if (!from) f.side(COPING, a, y0, CAP, INNER, o, -1);
  if (!to) f.side(COPING, b, y0, CAP, INNER, o, 1);
}


const SLOPE = surf(SURF.membrane, 0xcfd0ce), DECK_S = surf(SURF.membrane, 0xc8c8c4), SEAM = surf(SURF.membrane, 0xb4b5b3);
const SHELL = surf(SURF.metal, 0xb9b8b0), DARK = surf(SURF.plain, 0x2a2b2c), GALV = surf(SURF.metal, 0x9a9c9c);

function around(b: MeshBuf, Y: number, x: number, z: number, w: number, d: number): [F, number][] {
  const c: XZ[] = [[x - w / 2, z + d / 2], [x + w / 2, z + d / 2], [x + w / 2, z - d / 2], [x - w / 2, z - d / 2]];
  return c.map((p, i) => [new F(b, edgeAB(p, c[(i + 1) % 4]), Y), i % 2 ? d : w]);
}

function hvac(k: SiteKit, x: number, z: number, w: number, d: number, h: number) {
  const b = k.raw.m, Y = k.raw.model.base + DECK;
  if (k.lod > 1) { b.paint(SHELL).box(x, Y, z, w, h + 0.2, d); return; }
  b.paint(dim(GALV, 0.7)).box(x, Y, z, w - 0.1, 0.2, d - 0.1);
  b.paint(SHELL, k.fine ? FIN.enamel : 0).box(x, Y + 0.2, z, w, h, d, 1, 0, 0);
  const top = Y + 0.2 + h;
  const sides = around(b, Y + 0.2, x, z, w, d);
  sides.forEach(([f, L], i) => {
    const louv = surf(SURF.louver, 0x55585a);
    if (L > Math.min(w, d) + 0.01) {
      f.front(louv, L * 0.55, L - 0.12, 0.15, h - 0.15, 0.01);
      if (k.lod === 0) f.box(dim(SHELL, 0.95), 0.12, L * 0.48, 0.12, h - 0.12, 0, 0.015);
    } else f.front(louv, 0.15, L - 0.15, 0.15, h - 0.15, 0.01);
  });
  if (k.lod) return;
  b.paint(dim(SHELL, 1.05)).box(x, top, z, w + 0.04, 0.04, d + 0.04);
  const n = 2, fx = x, r = 0.42;
  for (let i = 0; i < n; i++) {
    const fz = z + (i - 0.5) * d * 0.46;
    const seg = 10;
    b.paint(dim(SHELL, 0.85)).cyl(fx, top + 0.04, fz, r + 0.04, r + 0.02, 0.08, seg);
    b.paint(DARK).cyl(fx, top + 0.12, fz, r - 0.02, r - 0.02, 0.01, seg);
  }
}

function vent(k: SiteKit, x: number, z: number, kind: number) {
  const b = k.raw.m, Y = k.raw.model.base + DECK, cap = surf(SURF.metal, 0xb4b6b6), n = k.lod ? 6 : 10;
  if (kind) {
    b.paint(GALV).cyl(x, Y, z, 0.12, 0.12, 0.5, n, false);
    b.paint(cap).cyl(x, Y + 0.5, z, 0.24, 0.24, 0.08, n);
    b.cyl(x, Y + 0.58, z, 0.24, 0.08, 0.1, n);
    if (!k.lod) b.paint(dim(DECK_S, 0.85)).cyl(x, Y, z, 0.28, 0.14, 0.08, n);
  } else if (!k.lod) {
    b.paint(dim(DECK_S, 0.85)).cyl(x, Y, z, 0.16, 0.08, 0.08, 8);
    b.paint(DARK).cyl(x, Y, z, 0.06, 0.06, 0.45, 8);
  }
}

function chimney(k: SiteKit, x: number, z: number) {
  const b = k.raw.m, Y = k.raw.model.base + BASE, w = 1.0, d = 1.3, h = 15.25 - BASE;
  const red = surf(SURF.brick, mixc(0x7a4636, 0x6e4a3a, 0.3)), cap = surf(SURF.concrete, 0x8d857a);
  if (k.lod > 1) { b.paint(red).box(x, Y, z, w, h, d); return; }
  b.paint(red).box(x, Y, z, w, h - 0.12, d, 1, 0, 3);
  b.paint(dim(red, 0.95)).box(x, Y + h - 0.3, z, w + 0.06, 0.16, d + 0.06, 1, 0, 0);
  b.paint(cap).box(x, Y + h - 0.14, z, w + 0.1, 0.12, d + 0.1, 1, 0, 0);
  b.paint(DARK).box(x, Y + h - 0.02, z, w - 0.4, 0.01, d - 0.4);
  const [f, L] = around(b, Y, x, z, w, d)[1];
  const heart = (sc: number): XZ[] => Array.from({ length: k.lod ? 12 : 28 }, (_, i) => {
    const t = (i / (k.lod ? 12 : 28)) * Math.PI * 2;
    const hx = 16 * Math.sin(t) ** 3, hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    return [L / 2 + hx * 0.032 * sc, h - 1.05 + hy * 0.038 * sc];
  });
  if (k.lod === 0) f.shape(surf(SURF.brick, 0x3a2422), heart(1.12), 0.01);
  f.shape(surf(SURF.brick, 0xb8343c), heart(1), 0.02);
  if (!k.raw.close) return;
  const m = L / 2, crack: XZ[] = ([[0, 1.02], [-0.06, 0.88], [0.05, 0.76], [-0.04, 0.6], [0, 0.36]] as XZ[]).map(([u, v]) => [m + u, v - 0.85 + h - 1.05]);
  for (let i = 0; i < 4; i++) { const [p, q] = [crack[i], crack[i + 1]]; f.q(surf(SURF.brick, 0x3a2422), [[p[0] - 0.02, p[1], 0.03], [p[0] + 0.02, p[1], 0.03], [q[0] + 0.02, q[1], 0.03], [q[0] - 0.02, q[1], 0.03]]); }
}

function hip(k: SiteKit) {
  const b = k.raw.m, Y = k.raw.model.base, ring = k.raw.mass.poly[0], n = ring.length;
  const lo = offsetRing(ring, INNER), hi = offsetRing(ring, INNER - RUN);
  const L = (i: number): P3 => [lo[i % n][0], Y + BASE, lo[i % n][1]], H = (i: number): P3 => [hi[i % n][0], Y + DECK, hi[i % n][1]];
  b.paint(SLOPE, k.fine ? FIN.slope : 0);
  for (let i = 0; i < n; i++) {
    if (k.lod > 0) { b.faceTo([L(i), L(i + 1), H(i + 1), H(i)], 0, 1, 0); continue; }
    const A = L(i), B = L(i + 1), C = H(i + 1), D = H(i), len = Math.hypot(B[0] - A[0], B[2] - A[2]), m = Math.max(2, Math.round(len / 2));
    const ux = B[0] - A[0], uz = B[2] - A[2], vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2];
    let nx = -uz * vy, ny = uz * vx - ux * vz, nz = ux * vy;
    const l = (ny < 0 ? -1 : 1) / Math.hypot(nx, ny, nz); nx *= l; ny *= l; nz *= l;
    const flip = -uz * vy < 0, r0 = b.nv;
    for (let q = 0; q <= m; q++) for (let j = 0; j < 2; j++) {
      const t = q / m, P = j ? D : A, Q = j ? C : B, px = P[0] + (Q[0] - P[0]) * t, pz = P[2] + (Q[2] - P[2]) * t;
      b.col = shade(SLOPE.c, (j ? 1.04 : 0.9) + (drift(t * len * 0.4, j + i * 3, 61) - 0.5) * 0.12);
      b.v(px, P[1], pz, nx, ny, nz, t * len, j * 2.25);
    }
    for (let q = 0; q < m; q++) { const v = r0 + q * 2; if (flip) b.q(v, v + 1, v + 3, v + 2); else b.q(v, v + 2, v + 3, v + 1); }
  }
  const v0 = b.nv;
  b.paint(DECK_S, k.fine ? FIN.deck : 0).faceTo(hi.map((_, i) => H(i)), 0, 1, 0);
  turnDeck(b, v0, 0, 1);
  if (k.lod > 0) return;
  const mix = (p: P3, q: P3, t: number, lift = 0.015): P3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t + lift, p[2] + (q[2] - p[2]) * t];
  const len = (p: P3, q: P3) => Math.hypot(q[0] - p[0], q[2] - p[2]);
  const w = 0.07;
  b.paint(SEAM);
  for (let i = 0; i < n; i++) {
    const j = i + 1, tl = w / len(L(i), L(j)), th = w / len(H(i), H(j));
    b.faceTo([mix(L(i), L(j), 0), mix(L(i), L(j), tl), mix(H(i), H(j), th), mix(H(i), H(j), 0)], 0, 1, 0);
    b.faceTo([mix(L(j), L(i), 0), mix(L(j), L(i), tl), mix(H(j), H(i), th), mix(H(j), H(i), 0)], 0, 1, 0);
    const r = 0.1 / RUN;
    b.faceTo([mix(H(i), L(i), 0), mix(H(j), L(j), 0), mix(H(j), L(j), r), mix(H(i), L(i), r)], 0, 1, 0);
    const laps = Math.round(len(L(i), L(j)) / 2);
    for (let q = 1; q < laps; q++) {
      const u = q / laps, du = 0.025 / len(L(i), L(j));
      const at2 = (s: number, v: number) => mix(mix(L(i), L(j), s, 0), mix(H(i), H(j), s, 0), v, 0.015);
      b.paint(dim(SLOPE, 0.9)).faceTo([at2(u - du, 0.05), at2(u + du, 0.05), at2(u + du, 1 - r), at2(u - du, 1 - r)], 0, 1, 0);
    }
    b.paint(SEAM);
  }
}

function roof(k: SiteKit) {
  const b = k.raw.m, Y = k.raw.model.base;
  hip(k);
  chimney(k, -161.0, -283.0);
  hvac(k, -160.9, -289.8, 1.8, 2.6, 1.1);
  if (k.lod > 1) return;
  vent(k, -164.9, -289.5, 1); vent(k, -164.9, -287.7, 1);
  if (k.lod > 0) return;
  b.paint(SHELL).box(-161.6, Y + DECK, -292.3, 0.8, 0.6, 1.0);
  vent(k, -165.4, -296.4, 0); vent(k, -163.8, -285.4, 0);
}

export function helper(k: SiteKit): void {
  if (k.raw.col) return;
  const N = k.wall('N'), E = k.wall('E');
  if (!N || !E) return;
  const b = k.raw.m, Y = k.raw.model.base, ne = N.raw.e, ee = E.raw.e;
  const north: Face = { f: new F(b, ne, Y), wall: N, face: 0.25, glass: 0.05, next: ee, nextFace: 0.15, left: true,
    wins: [{ s: 2.0, w: 2.1, lights: 3 }, { s: 6.55, w: 3.1, lights: 4 }, { s: 11.1, w: 2.1, lights: 3 }] };
  const east: Face = { f: new F(b, ee, Y), wall: E, face: 0.15, glass: -0.05, next: ne, nextFace: 0.25, left: false,
    wins: [2.2, 5.8, 9.4, 13.0, 16.6].map((s, i): Opening => ({ s, w: 2.6, lights: 3, wide: true, drop: [0, 0.95, 0.4, 0.75, 0.6][i] })) };

  attic(k, north);
  attic(k, east);
  cartouche(k, north);
  tablet(k, north.f, 4.42, north.face); tablet(k, north.f, 8.68, north.face);
  bricked(k, north.f, 3.52, north.face); bricked(k, north.f, 9.58, north.face);

  if (k.lod < 2) {
    const edges = k.raw.detail.walls.map((w) => w.e), S = edges.find((e) => e.nz > 0.7), W = edges.find((e) => e.nx < -0.7);
    if (S && W) { party(new F(b, S, Y), W, ee, 0.06, 0); party(new F(b, W, Y), ne, S, 0, 0.06); }
  }
  roof(k);
}
