
import { site, type KitWall, type SiteKit } from '../realism/mf-site-kit.ts';
import { hasModelledFront } from '../realism/mf-standin.ts';
import * as Parts from '../realism/mf-parts.ts';
import { ALL, B, L, R, T } from '../realism/facades-mesh.ts';
import { JOINT, joints } from '../realism/brickwork-kit.ts';
import type { Fit } from '../place.ts';
import { MODE, SURF, at, mixc, pt2, shade, type Edge, type MassSite, type MeshBuf, type P3, type Surf, type Wall } from './_api.ts';
import { helper } from './_631-e-green-st-helper.ts';
import { candelabrum, festoon, frieze, ionic, spandrel } from './_631-e-green-st-carving.ts';
import { bind, course as sweepCourse, drift, ease, hash, runs, sat, toned, type Knot } from './_631-e-green-st-stone.ts';

type Brush = Parts.Brush;
type V2 = [number, number];

const sf = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const dim = (a: Surf, k: number) => sf(shade(a.c, k), a.s);

const TRIM = sf(0xfff4e2, SURF.dressed), FIELD = dim(TRIM, 0.98);
const WARM = 0xfbebd2, GREY = 0xf4efe6;
const COURSE = 0.468, BLOCK = 1.2, DATUM = 1.82;
const BLIND = sf(0x84919b);
const BRICK = sf(0xdcc6a0, SURF.brick3);
const BRONZE = sf(0x43524b), BRONZE_HI = sf(0x6a7c72), BRONZE_LO = sf(0x3a4640);
const FROST = sf(0x6f7a74);
const FRAME = sf(0x363f3a, SURF.metal), STEEL = sf(0xa9aaa6, SURF.metal);
const CRIMSON = sf(0xc02a5c), VINYL = sf(0x8e2440), WHITE = sf(0xd9d6d0), IRON = sf(0x26282a, SURF.metal), BLACK = sf(0x1d1c1b);

const BASE = 0.7, FOOT = -0.8, SILL = 1.8, SP0 = 3.95, SP1 = 4.85, HEAD = 6.85, CORNICE = 8.3, DECK = 11.8;
const TOP = 6.57, LOW_BAR = SP1 + 0.34;
const WIDE = [0, 0.3, 0.7, 1], THIRDS = [0, 1 / 3, 2 / 3, 1];
const PLINTH = 1.6;

interface Face {
  e: Edge; w: KitWall;   f: number;   g: number;   c: number;
  turnL?: V2; turnR?: V2;
}
type Rect = [number, number, number, number];

const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
const north = (ws: Wall[]) => ws.find((w) => w.e.nz < -0.9)!.e;
const east = (ws: Wall[]) => ws.find((w) => w.e.nx > 0.9)!.e;

const N_F = 0.68, N_G = 0.47, N_C = 1.05, E_F = 0.3, E_G = 0.06, E_C = 0.7;
const DOOR = 6.55, BAY0 = 4.15, BAY1 = 8.95, COLS = [4.63, 8.47];
const COL_O = 0.5, COL_R = 0.27;
const N_WINS = [2.15, 10.95], E_WINS = [2.2, 5.8, 9.4, 13.0, 16.6];
const SIDE = 3, SIDE_S = 1, STEP = 0.88;
const SIDELIGHT = 0.26;
const SET = 0.06;
type Banner = [c: number, y0: number, y1: number, text: string];
const N_BANNERS: Banner[] = [[0.62, 1.95, 6.45, 'URGENT CARE'], [3.66, 1.95, 6.45, 'DOCTOR IS IN'], [9.44, 1.95, 6.45, 'WALK IN']];
const BANNER_W = 0.62;
const OVER = { over: true };
const BUTT = () => 0;

const PANE = { ...OVER, frame: '#363f3a', shape: 'punched' as const };

class Pen {
  m: MeshBuf; k: MassSite; w: KitWall; e: Edge; lod: number; fine: boolean; b: Brush;
  shade: ((s: number, y: number) => number) | null = null;
  constructor(k: MassSite, { e, w }: Face, b: Brush) {
    this.w = w; this.k = k; this.m = k.m; this.e = e; this.lod = k.lod; this.fine = k.lod === 0 && k.fine && k.close; this.b = b;
  }
  p(s: number, y: number, o: number): P3 { return at(this.e, s, y, o); }
  use(c: Surf) { this.m.paint(c); return this; }
  front(s0: number, s1: number, y0: number, y1: number, o: number) {
    if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) this.m.wall(this.e, s0, s1, y0, y1, s0, y0, o || 1e-3);
  }
  soil: ((s: number, y: number) => number) | null = null;
  ashlar(s0: number, s1: number, y0: number, y1: number, o: number, a0 = 1, a1 = a0, c: Surf = TRIM, course = COURSE, block = BLOCK, datum = DATUM) {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    const m = this.m, b = this.b, sh = this.shade, so = this.soil;
    const ao = (s: number, y: number) => (a0 + ((a1 - a0) * (y - y0)) / (y1 - y0)) * (sh ? sh(s, y) : 1);
    const v0 = m.nv, i0 = m.ni, len = s1 - s0, seed = this.e.nx > 0.5 ? 40 : 0;
    m.paint(c);
    const put = (s: number, y: number, base: Surf, k: number, u: number, w: number) => {
      const g = so ? sat(so(s, y)) : 0;
      m.col = toned(base, k * (1 - 0.45 * g));
      return b.v(s, y, o, 0, 0, 1, ao(s, y) * (1 - 0.5 * g), u, w);
    };
    if (this.lod || !this.k.fine) { m.q(b.v(s0, y0, o, 0, 0, 1, ao(s0, y0)), b.v(s1, y0, o, 0, 0, 1, ao(s1, y0)), b.v(s1, y1, o, 0, 0, 1, ao(s1, y1)), b.v(s0, y1, o, 0, 0, 1, ao(s0, y1))); return; }
    if (!this.fine) {
      m.paint(c, joints(JOINT.stone, course));
      const n = so ? Math.max(1, Math.round(len / 1.5)) : 1, r = y1 - y0 > 2 ? 2 : 1;
      for (let i = 0; i <= n; i++) for (let j = 0; j <= r; j++) {
        const s = s0 + (len * i) / n, y = y0 + ((y1 - y0) * j) / r, q = put(s, y, c, 0.98, y - datum + course * (20 + seed), s);
        if (i && j) m.q(q - r - 2, q - 1, q, q - r - 1);
      }
      this.use(TRIM);
      return;
    }
    const gap = 0.007, J = 0.8;
    const n = len < block * 0.75 ? 0 : Math.max(1, Math.round(len / block)), pitch = n ? len / n : 4;
    const seam = (a: number, z: number, l: number, h: number) => m.q(put(a, l, c, J, a, l), put(z, l, c, J, z, l), put(z, h, c, J, z, h), put(a, h, c, J, a, h));
    for (let i = Math.floor((y0 - datum) / course + 1e-6); datum + i * course < y1 - 1e-3; i++) {
      const c0 = datum + i * course, lo = Math.max(y0, c0), hi = Math.min(y1, c0 + course);
      if (hi - lo < 1e-3) continue;
      const bed = c0 > y0 + 1e-3 && hi - lo > 0.05 ? gap : 0, l = lo + bed;
      if (bed) seam(s0, s1, lo, l);
      const u = (n ? (i & 1 ? 0.5 : 0) * pitch : pitch * 0.5 - len / 2) - s0 + pitch * 8;
      for (let k = Math.floor((s0 + u) / pitch + 1e-6); k * pitch - u < s1 - 1e-3; k++) {
        let a = Math.max(s0, k * pitch - u);
        const z = Math.min(s1, (k + 1) * pitch - u);
        if (z - a < 1e-3) continue;
        if (a > s0 + 1e-3 && z - a > 0.05) { seam(a, a + gap, l, hi); a += gap; }
        const id = k + Math.round(s0 * 3) + seed, h1 = hash(id, i, 1), h2 = hash(id, i, 2), h3 = hash(id, i, 3);
        const base = sf(mixc(c.c, h1 < 0.5 ? WARM : GREY, Math.round(Math.abs(h1 - 0.5) * 4) / 4), c.s);
        const t = 1 - 0.06 * h2, du = h3 * 0.6, dv = h2 * 0.6;
        m.q(put(a, l, base, t, a + du, l + dv), put(z, l, base, t, z + du, l + dv), put(z, hi, base, t, z + du, hi + dv), put(a, hi, base, t, a + du, hi + dv));
      }
    }
    bind(m, v0, i0);
    this.use(TRIM);
  }
  coursed(s: number, y0: number, y1: number, o0: number, o1: number, d: number, a0: number, a1: number) {
    this.use(TRIM);
    if (this.lod || !this.k.fine) { this.side(s, y0, y1, o0, o1, d, a0, a1); return; }
    const m = this.m, b = this.b, v0 = m.nv, i0 = m.ni;
    const quad = (l: number, h: number, k: number) => {
      m.col = toned(TRIM, k);
      const v = (y: number, o: number, a: number) => b.v(s, y, o, d, 0, 0, a, o, y);
      const p = v(l, o0, a0), q = v(h, o0, a0), r = v(h, o1, a1), t = v(l, o1, a1);
      if (d > 0) m.q(p, q, r, t); else m.q(p, t, r, q);
    };
    if (!this.fine) {
      m.paint(TRIM, joints(JOINT.stone, COURSE));
      const v = (y: number, o: number, a: number) => b.v(s, y, o, d, 0, 0, a, y - DATUM + COURSE * 20, o);
      const p = v(y0, o0, a0), q = v(y1, o0, a0), r = v(y1, o1, a1), t = v(y0, o1, a1);
      if (d > 0) m.q(p, q, r, t); else m.q(p, t, r, q);
    } else for (let i = Math.floor((y0 - DATUM) / COURSE + 1e-6); DATUM + i * COURSE < y1 - 1e-3; i++) {
      const c0 = DATUM + i * COURSE, hi = Math.min(y1, c0 + COURSE);
      let lo = Math.max(y0, c0);
      if (c0 > y0 + 1e-3 && hi - lo > 0.05) { quad(lo, lo + 0.007, 0.8); lo += 0.007; }
      quad(lo, hi, 1 - 0.06 * hash(i, d, 5));
    }
    bind(m, v0, i0);
    this.use(TRIM);
  }
  blinds(s0: number, s1: number, y0: number, y1: number, o: number, drop: number) {
    if (drop <= 0 || this.lod > 1) return;
    const x = (i: number) => s0 + (s1 - s0) * WIDE[i];
    for (let i = 0; i < (this.fine ? 3 : 1); i++) {
      const a = x(i), z = this.fine ? x(i + 1) : s1, h = Parts.hash(Math.round(a * 5), 3.3);
      const y = y1 - (y1 - y0) * Math.min(1, drop + (drop < 1 ? (h - 0.5) * 0.06 : 0));
      this.use(dim(BLIND, 0.95 + 0.07 * h)).b.front(a, z, y, y1, o + 0.006, 0.9, 0.5);
      if (this.fine && y > y0 + 0.12) this.use(dim(BLIND, 0.7)).b.front(a, z, y, y + 0.035, o + 0.01, 0.8);
    }
  }
  side(s: number, y0: number, y1: number, o0: number, o1: number, d: number, a0 = 1, a1 = 1) {
    this.b.quad([s, y0, o0, s, y1, o0, s, y1, o1, s, y0, o1], d, 0, 0, a0, a1);
  }
  flat(s0: number, s1: number, y: number, o0: number, o1: number, d: number, a0 = 1, a1 = 1) {
    this.b.quad([s0, y, o0, s1, y, o0, s1, y, o1, s0, y, o1], 0, d, 0, a0, a1);
  }
  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, sides = ALL, bev = 0) {
    if (this.lod > 1) { this.front(s0, s1, y0, y1, o1); return; }
    this.b.block(s0, s1, y0, y1, o0, o1, this.fine ? bev : 0, 1, sides, 0.8);
  }
  reveal(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, sides = ALL, c: Surf = TRIM) {
    this.use(c);
    this.b.ring(s0, s1, y0, y1, o0, 0, o1, true, 0.6, 1, sides, 0.8);
  }
  skin(s0: number, s1: number, y0: number, y1: number, o: number, holes: Rect[], a0 = 1, a1 = 1) {
    const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h[2], h[3]]).filter((v) => v > y0 && v < y1)])].sort((a, b) => a - b);
    const ao = (y: number) => a0 + ((a1 - a0) * (y - y0)) / (y1 - y0);
    for (let j = 0; j + 1 < ys.length; j++) {
      const mid = (ys[j] + ys[j + 1]) / 2, lo = ao(ys[j]), hi = ao(ys[j + 1]);
      let s = s0;
      for (const h of holes.filter((h) => h[2] < mid && h[3] > mid).sort((a, b) => a[0] - b[0])) { this.ashlar(s, h[0], ys[j], ys[j + 1], o, lo, hi); s = h[1]; }
      this.ashlar(s, s1, ys[j], ys[j + 1], o, lo, hi);
    }
  }
  stroke(pts: [number, number][], w: number | ((t: number) => number), o0: number, o1: number) {
    const n = pts.length, L: [number, number][] = [], R: [number, number][] = [];
    const dir = (i: number): [number, number] => { const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    for (let i = 0; i < n; i++) {
      const d0 = dir(Math.max(0, i - 1)), d1 = dir(Math.min(n - 2, i));
      let mx = -(d0[1] + d1[1]), my = d0[0] + d1[0];
      const l = Math.hypot(mx, my) || 1; mx /= l; my /= l;
      const h = (typeof w === 'number' ? w : w(i / (n - 1))) / 2 / Math.max(0.6, -mx * d1[1] + my * d1[0]);
      L.push([pts[i][0] + mx * h, pts[i][1] + my * h]); R.push([pts[i][0] - mx * h, pts[i][1] - my * h]);
    }
    const e = this.e, q = (v: [number, number], o: number) => this.p(v[0], v[1], o);
    for (let i = 0; i + 1 < n; i++) {
      this.m.faceTo([q(L[i], o1), q(L[i + 1], o1), q(R[i + 1], o1), q(R[i], o1)], e.nx, 0, e.nz);
      if (o1 - o0 < 1e-3 || this.lod) continue;
      const [dx, dy] = dir(i);
      this.m.faceTo([q(L[i], o0), q(L[i + 1], o0), q(L[i + 1], o1), q(L[i], o1)], -e.tx * dy, dx, -e.tz * dy);
      this.m.faceTo([q(R[i], o0), q(R[i + 1], o0), q(R[i + 1], o1), q(R[i], o1)], e.tx * dy, -dx, e.tz * dy);
    }
  }
  mould(s0: number, s1: number, prof: V2[], c: Surf, extL?: (o: number) => number, extR?: (o: number) => number, joint = 0) {
    const Lx = (o: number) => s0 - (extL ? extL(o) : 0), Rx = (o: number) => s1 + (extR ? extR(o) : 0);
    const S = this.lod ? prof : this.b.sec(prof);
    this.m.paint(c, joint && this.lod === 0 && this.k.fine ? joints(JOINT.stone, joint) : 0);
    this.b.sweep(2, S, (i, o, y) => [i ? Rx(o) : Lx(o), y, o], () => [0, 0, 1], () => [0, 1, 0]);
    this.use(c);
    if (this.lod > 1) return;
    const back = Math.min(...S.map((q) => q[0]));
    const cap: V2[] = [...S, [back, S[S.length - 1][1]], [back, S[0][1]]];
    if (!extL) this.b.endCap(cap, (o, y) => [s0, y, o], [-1, 0, 0]);
    if (!extR) this.b.endCap(cap, (o, y) => [s1, y, o], [1, 0, 0]);
  }
  wrap(s0: number, s1: number, f: number, back: number, prof: V2[], c: Surf = TRIM) {
    this.use(c);
    this.b.wrap(s0, s1, f, prof, 1, back);
  }
  dentils(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, pitch: number, c: Surf = TRIM) {
    if (this.lod) return;
    if (!this.fine || this.e.nx > 0.5) {
      this.m.paint(c, this.k.fine ? joints(JOINT.dentil, pitch) : 0);
      this.b.front(s0, s1, y0, y1, (o0 + o1) / 2);
      this.use(c);
      return;
    }
    this.use(c);
    const v0 = this.m.nv, i0 = this.m.ni;
    for (const s of Parts.spaced(s0, s1, pitch)) this.b.block(s - pitch * 0.3, s + pitch * 0.3, y0, y1, o0, o1, 0, 1, L | R, 0.6);
    bind(this.m, v0, i0);
  }
  glass(s0: number, s1: number, y0: number, y1: number, o: number) {
    this.w.pane(s0, s1, y0 - BASE, y1 - BASE, o, PANE);
    this.use(FRAME);
  }
  bars(s0: number, s1: number, y0: number, y1: number, o: number, at: number[], rail: number, bar = 0.09, slim = false) {
    if (this.lod > 1) return;
    this.use(FRAME);
    const b = this.b, t = slim ? 0.06 : 0.075, mu = slim ? 0.036 : 0.055, foot = slim ? 0.07 : 0.1, d = o + 0.07, cols = at.length - 1, x = (i: number) => s0 + (s1 - s0) * at[i];
    if (this.lod) {
      for (let i = 1; i < cols; i++) this.front(x(i) - mu / 2, x(i) + mu / 2, y0, y1, o + 0.03);
      if (rail) this.front(s0, s1, rail - 0.035, rail + 0.035, o + 0.03);
      return;
    }
    b.frame(s0, s1, y0, y1, t, d, o, 1, ALL, foot, this.fine);
    for (let i = 1; i < cols; i++) b.post(x(i), mu, y0 + foot, y1 - t, d - 0.012, o, 1, !this.fine);
    if (rail) b.rail(rail, bar, s0 + t, s1 - t, d - 0.004, o, 1, !this.fine);
    if (slim || !this.fine || this.e.nx > 0.5) return;
    this.use(dim(FRAME, 1.2));
    for (let i = 0; i < cols; i++) {
      const a = x(i) + (i ? 0.0275 : t), z = x(i + 1) - (i < cols - 1 ? 0.0275 : t);
      b.frame(a, z, y0 + 0.1, rail ? rail - bar / 2 : y1 - t, 0.03, o + 0.045, o, 0.9, ALL, 0.03, false);
    }
  }
}

function cross(P: Pen, c: number, y: number, a: number, o: number) {
  const b = a / 3;
  if (P.lod) { P.front(c - a, c + a, y - b, y + b, o); P.front(c - b, c + b, y - a, y + a, o + 0.005); return; }
  P.front(c - a, c + a, y - b, y + b, o);
  P.front(c - b, c + b, y + b, y + a, o); P.front(c - b, c + b, y - a, y - b, o);
}

function mark(P: Pen, c: number, y: number, a: number, o: number) { cross(P.use(WHITE), c, y, a, o); }

function film(P: Pen, s0: number, w: number, i0: number, i1: number, o: number, size = 0.22) {
  const each = w / 3, a = s0 + each * i0, z = s0 + each * i1, y0 = SILL + 0.05, y1 = SP0 - 0.05, rail = SP0 - 0.45;
  P.use(VINYL).front(a + 0.02, z - 0.02, y0, y1, o + 0.012);
  if (P.lod > 1) return;
  mark(P, (a + z) / 2, (SILL + rail) / 2, Math.min(size, (z - a) * 0.3), o + 0.02);
}

function sideDoor(P: Pen, F: Face, s0: number, s1: number, o: number, rail: number) {
  const { f, g } = F, b = P.b, d = g + 0.07, w = (s1 - s0) * SIDELIGHT, a = s0 + w, z = s1 - w;
  P.glass(s0, s1, STEP, SP0, o);
  if (P.lod > 1) return;
  P.use(sf(toned(TRIM, 0.9), TRIM.s));
  P.b.front(s0, s1, FOOT, STEP, f, 0.7, 1);
  P.flat(s0, s1, STEP, g, f, 1, 0.8, 1);
  P.use(TRIM);
  P.side(s0, STEP, PLINTH, f - SET, f, 1, 0.8, 1); P.side(s1, STEP, PLINTH, f - SET, f, -1, 0.8, 1);
  P.use(FRAME);
  if (P.lod) { for (const s of [a, z]) P.front(s - 0.05, s + 0.05, STEP, rail, g + 0.03); P.front(s0, s1, rail - 0.05, rail + 0.05, g + 0.03); P.front(s0, s1, STEP, STEP + 0.25, g + 0.03); return; }
  b.frame(s0, s1, STEP, SP0, 0.08, d, g, 1, ALL, 0.2, P.fine);
  b.rail(rail, 0.12, s0 + 0.08, s1 - 0.08, d, g, 1, !P.fine);
  for (const s of [a, z]) b.post(s, 0.08, STEP + 0.2, SP0 - 0.08, d - 0.012, g, 1, !P.fine);
  b.frame(a + 0.04, z - 0.04, STEP + 0.2, rail - 0.06, 0.08, g + 0.05, g, 0.95, L | R | T, 0.1, P.fine);
  const h = z - 0.08;
  P.use(STEEL);
  if (P.fine) b.tube([[h, STEP + 0.85, g + 0.05], [h, STEP + 0.85, g + 0.11], [h, STEP + 1.25, g + 0.11], [h, STEP + 1.25, g + 0.05]], 0.015, 6, false);
  else P.front(h - 0.015, h + 0.015, STEP + 0.85, STEP + 1.25, g + 0.08);
  P.use(FRAME);
}

function notchedDoor(P: Pen, F: Face, s0: number, s1: number, o: number, rail: number, own: boolean) {
  const { f, g } = F, b = P.b, d = g + 0.07, w = (s1 - s0) * SIDELIGHT, a = s0 + w, z = s1 - w;
  const kick = 0.3;
  if (P.lod > 1) { P.glass(s0, s1, SILL, SP0, o); P.use(FROST).front(a, z, STEP + kick, SILL, o); P.use(FRAME).front(a, z, STEP, STEP + kick, o); return; }
  P.glass(s0, s1, STEP, SP0, o);
  P.use(TRIM);
  for (const [l, r, inner, dir] of [[s0 - 0.14, a, a, 1], [z, s1 + 0.14, z, -1]]) {
    if (P.lod) P.use(TRIM).front(l, r, PLINTH, SILL, f);
    else P.ashlar(l, r, PLINTH, SILL, f, 1, 1, TRIM, SILL - PLINTH, 4, PLINTH);
    P.use(TRIM).flat(l, r, SILL, g, f, 1, 0.85, 1);
    P.side(inner, STEP, SILL, g, f, dir, 0.6, 1);
  }
  P.use(sf(toned(TRIM, 0.9), TRIM.s));
  P.b.front(a, z, FOOT, STEP, f, 0.7, 1);
  P.flat(a, z, STEP, g, f, 1, 0.8, 1);
  P.use(FRAME);
  if (P.lod) {
    for (const s of [a, z]) P.front(s - 0.04, s + 0.04, STEP, rail, g + 0.03);
    P.front(s0, s1, rail - 0.045, rail + 0.045, g + 0.03); P.front(a, z, STEP, STEP + kick, g + 0.03);
    return;
  }
  b.frame(s0, s1, SILL, SP0, 0.075, d, g, 1, L | R | T, 0.1, P.fine);
  b.rail(rail, 0.09, s0 + 0.075, s1 - 0.075, d - 0.004, g, 1, !P.fine);
  for (const [l, r] of [[s0 + 0.075, a], [z, s1 - 0.075]]) b.rail(SILL + 0.05, 0.1, l, r, d, g, 1, !P.fine);
  for (const s of [a, z]) b.post(s, 0.08, STEP, rail - 0.045, d - 0.012, g, 1, !P.fine);
  b.frame(a + 0.04, z - 0.04, STEP, rail - 0.045, 0.07, g + 0.05, g, 0.95, ALL, kick, P.fine);
  if (own) P.use(STEEL).front(z - 0.075, z - 0.045, STEP + 0.9, STEP + 1.3, g + 0.08);
  P.use(FRAME);
}

const BLINDS = [0, 0, 0.7, 1, 0.94, 1, 0.8];

function opening(P: Pen, F: Face, c: number, w: number, i: number, cover: number) {
  const s0 = c - w / 2, s1 = c + w / 2, { f, g } = F, o = P.lod < 2 ? g : f + 0.05, b = P.b, door = i === SIDE + 2, notch = i === SIDE_S + 2;
  const w0 = f - SET, foot = door ? STEP : SILL;
  if (P.lod < 2) {
    if (P.lod) {
      P.reveal(s0, s1, foot, TOP, g, w0, L | R | T | (door ? B : 0));
    } else {
      P.reveal(s0, s1, foot, TOP, g, w0 - 0.03, L | R | T | (door ? B : 0));
      const sec: V2[] = P.fine ? [[0, w0 - 0.03], [0.03, w0 + 0.01], [0.1, w0 + 0.012], [0.125, w0 + 0.03], [0.14, w0 + 0.03]] : [[0, w0 - 0.03], [0.035, w0 + 0.015], [0.14, w0 + 0.015]];
      b.frameOn([[s0, foot], [s0, TOP], [s1, TOP], [s1, foot]], sec);
      P.use(TRIM).b.front(s0 - 0.14, s1 + 0.14, TOP + 0.14, HEAD, w0 + 0.01, 0.95, 0.9);
    }
    if (P.lod) P.ashlar(s0, s1, TOP, HEAD, w0, 0.95, 0.85, TRIM, HEAD - TOP, 4, TOP);
  }
  if (door) sideDoor(P, F, s0, s1, o, SP0 - 0.45); else if (notch) notchedDoor(P, F, s0, s1, o, SP0 - 0.45, cover === 3); else P.glass(s0, s1, SILL, SP0, o);
  P.glass(s0, s1, SP1, TOP, o);
  const rail = SP0 - 0.45;
  if (cover === 1) film(P, s0, w, 0, 3, o, i > 1 ? 0.27 : 0.22);
  if (cover === 2) {
    film(P, s0, w, 0, 1, o); film(P, s0, w, 2, 3, o);
    P.use(VINYL).front(s0 + w / 3 - 0.02, s1 - w / 3 + 0.02, rail, SP0 - 0.05, o + 0.012);
  }
  if (cover === 3) {
    P.use(VINYL).front(s0 + 0.05, s1 - 0.05, 2.97, rail, o + 0.012);
    P.use(sf(0x3a2c30)).front(s0 + 0.05, s1 - 0.05, 2.52, 2.97, o + 0.012);
    P.use(FROST).front(s0 + 0.05, s1 - 0.05, SILL + 0.05, 2.52, o + 0.012);
    if (notch && P.lod < 2) P.front(s0 + w * SIDELIGHT, s1 - w * SIDELIGHT, STEP + 0.25, SILL + 0.05, o + 0.012);
  }
  P.blinds(s0, s1, LOW_BAR, TOP, g, BLINDS[i]);
  if (P.lod > 1) { P.use(BRONZE).front(s0, s1, SP0, SP1, o); return; }
  if (!door && !notch) P.bars(s0, s1, SILL, SP0, g, THIRDS, rail);
  if (i < 2) P.bars(s0, s1, SP1, TOP, g, THIRDS, 0, 0, true); else P.bars(s0, s1, SP1, TOP, g, WIDE, LOW_BAR, 0.06, true);
  const y0 = SP0 + 0.11, y1 = SP1 - 0.11, face = g + 0.12, sunk = face - 0.045;
  if (P.lod) { P.use(BRONZE).front(s0, s1, SP0, SP1, g + 0.12); return; }
  P.use(BRONZE_LO).b.front(s0, s1, y0, y1, sunk, 0.9);
  P.mould(s0, s1, [[sunk, y1], [face, y1 + 0.015], [face, SP1 - 0.03], [face - 0.02, SP1], [g, SP1 + 0.01]], BRONZE, BUTT, BUTT);
  P.mould(s0, s1, [[g, SP0], [face, SP0], [face, y0 - 0.015], [sunk, y0]], BRONZE, BUTT, BUTT);
  P.use(BRONZE);
  b.frame(s0, s1, y0 - 0.015, y1 + 0.015, 0.13, face, sunk, 1, L | R, 0.06, P.fine);
  P.use(dim(BRONZE_HI, 0.85));
  b.frame(s0 + 0.14, s1 - 0.14, y0 + 0.012, y1 - 0.012, 0.018, sunk + 0.015, sunk, 1, ALL, 0.018, false);
  spandrel(P.m, P.e, s0 + 0.17, s1 - 0.17, y0 + 0.06, y1 - 0.06, sunk, BRONZE_HI, BRONZE_LO.c, P.fine ? (i < 2 ? 2 : 1) : 0);
  if (!door && !notch) {
    P.use(TRIM).flat(s0, s1, SILL, g, f, 1, 0.85, 1);
    if (P.lod === 0) P.ashlar(s0 - 0.14, s1 + 0.14, PLINTH, SILL, f, 1, 1, TRIM, SILL - PLINTH, 4, PLINTH);
    else P.use(TRIM).front(s0 - 0.14, s1 + 0.14, PLINTH, SILL, f);
    P.use(TRIM).flat(s0 - 0.14, s0, SILL, w0, f, 1); P.flat(s1, s1 + 0.14, SILL, w0, f, 1);
  }
}

const arc = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 10): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => { const t = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)]; });
type Glyph = [width: number, ...strokes: [number, number][][]];
const GLYPHS: Record<string, Glyph> = {
  A: [0.72, [[0, 0], [0.36, 1], [0.72, 0]], [[0.13, 0.32], [0.59, 0.32]]],
  C: [0.68, arc(0.4, 0.5, 0.4, 0.5, 45, 315, 12)],
  D: [0.66, [[0, 0], [0, 1], ...arc(0.24, 0.5, 0.42, 0.5, 90, -90, 8), [0, 0]]],
  E: [0.52, [[0.52, 1], [0, 1], [0, 0], [0.52, 0]], [[0, 0.52], [0.45, 0.52]]],
  G: [0.76, [...arc(0.42, 0.5, 0.42, 0.5, 45, 330, 12), [0.76, 0.42], [0.46, 0.42]]],
  I: [0, [[0, 0], [0, 1]]],
  K: [0.6, [[0, 0], [0, 1]], [[0.58, 1], [0.02, 0.4]], [[0.2, 0.58], [0.6, 0]]],
  L: [0.48, [[0, 1], [0, 0], [0.48, 0]]],
  N: [0.64, [[0, 0], [0, 1], [0.64, 0], [0.64, 1]]],
  O: [0.84, arc(0.42, 0.5, 0.42, 0.5, 0, 360, 16)],
  R: [0.6, [[0, 0], [0, 1], ...arc(0.32, 0.74, 0.26, 0.26, 90, -90, 6), [0, 0.48]], [[0.3, 0.48], [0.6, 0]]],
  S: [0.58, [...arc(0.29, 0.75, 0.27, 0.25, 25, 270, 8), ...arc(0.29, 0.25, 0.29, 0.25, 90, -155, 8)]],
  T: [0.64, [[0, 1], [0.64, 1]], [[0.32, 1], [0.32, 0]]],
  U: [0.62, [[0, 1], ...arc(0.31, 0.31, 0.31, 0.31, 180, 360, 8), [0.62, 1]]],
  W: [1.0, [[0, 1], [0.25, 0], [0.5, 1], [0.75, 0], [1, 1]]],
};

function downward(P: Pen, text: string, c: number, bottom: number, top: number, o: number) {
  const gap = 0.36, adv = (ch: string) => (ch === ' ' ? 0.45 : GLYPHS[ch][0] + gap);
  const len = [...text].reduce((t, ch) => t + adv(ch), -gap), size = Math.min(0.25, (top - bottom) / len);
  top = bottom + len * size;
  let x = 0;
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (g && P.lod) P.front(c - size * 0.4, c + size * 0.4, top - (x + Math.max(g[0], 0.2)) * size, top - x * size, o);
    else if (g) for (const st of g.slice(1) as [number, number][][]) P.stroke(st.map(([u, v]): [number, number] => [c + (v - 0.5) * size, top - (x + u) * size]), size * 0.21, o, o);
    x += adv(ch);
  }
}

function banner(P: Pen, F: Face, [c, y0, y1, text]: Banner) {
  const a = c - BANNER_W / 2, b = c + BANNER_W / 2, o = F.f + 0.04;
  P.use(CRIMSON); if (P.lod) P.front(a, b, y0, y1, o); else P.box(a, b, y0, y1, F.f - 0.03, o);
  if (P.lod < 2) { P.use(WHITE); downward(P, text, c, y0 + 0.3, y0 + 0.3 + (y1 - y0) * 0.55, o + 0.01); }
  if (P.lod === 0) { P.use(IRON); for (const y of [y0, y1]) P.box(a - 0.03, b + 0.03, y - 0.02, y + 0.02, F.f - 0.03, o + 0.03); }
  if (P.fine) { P.use(STEEL); for (let y = y0 + 0.5; y < y1 - 0.2; y += 0.6) for (const s of [a + 0.04, b - 0.04]) P.front(s - 0.015, s + 0.015, y - 0.015, y + 0.015, o + 0.01); }
}

function column(P: Pen, s: number, o: number, y0: number, y1: number, r: number) {
  const b = P.b, m = P.m, plinth = y0 + 0.06, base = plinth + 0.25, cap = y1 - 0.55, top = r * 0.86, n = P.fine ? 14 : 12;
  P.use(TRIM).box(s - r - 0.11, s + r + 0.11, FOOT, plinth, 0, o + r + 0.11, L | R | T);
  if (P.lod) b.lathe(s, o, [[r + 0.08, plinth], [r, base], [top, cap]], 10);
  else {
    b.lathe(s, o, P.fine ? [[r + 0.07, plinth], [r + 0.09, plinth + 0.03], [r + 0.09, plinth + 0.07], [r + 0.06, plinth + 0.1], [r + 0.02, plinth + 0.11], [r + 0.01, plinth + 0.14],
      [r + 0.05, plinth + 0.18], [r + 0.05, plinth + 0.21], [r + 0.02, plinth + 0.235], [r + 0.01, base]]
      : [[r + 0.08, plinth], [r + 0.09, plinth + 0.07], [r + 0.02, plinth + 0.13], [r + 0.05, plinth + 0.2], [r, base]], n, 1);
    const flutes = P.fine ? 20 : 16, rings: V2[] = P.fine ? [[base + 0.06, r], [base + 0.1, r], [cap, top]] : [[base, r], [cap, top]];
    if (P.fine) b.lathe(s, o, [[r, base], [r, base + 0.06]], n);
    const shape = P.fine ? [[0, 1, 0, 1], [0.24, 1, 0, 1], [0.24, 1, 0.8, 0.9], [0.62, 0.93, 0, 0.72], [1, 1, -0.8, 0.9]]
      : [[0, 1, 0, 1], [0.25, 1, 0, 1], [0.25, 1, 0.8, 0.85], [0.62, 0.93, 0, 0.7], [1, 1, -0.8, 0.85]];
    const ang = (i: number, t: number) => ((i + t) / flutes) * 6.2832;
    const v0 = m.nv, i0 = m.ni;
    for (let i = 0; i < flutes; i++) {
      if (Math.sin(ang(i, 0.5)) < -0.45) continue;
      for (let q = 0; q + 1 < shape.length; q++) {
        if (shape[q][0] === shape[q + 1][0]) continue;
        const v = (k: number, l: number) => {
          const [t, d, lean, ao] = shape[k], shut = P.fine && l === 0, a = ang(i, t), rad = rings[l][1] * (shut ? 1 : d), nn = a + lean, y = rings[l][0];
          return b.v(s + Math.cos(a) * rad, y, o + Math.sin(a) * rad, Math.cos(nn), shut && d < 1 ? 0.6 : 0, Math.sin(nn), ao, a * r, y);
        };
        for (let j = 0; j + 1 < rings.length; j++) m.q(v(q + 1, j), v(q, j), v(q, j + 1), v(q + 1, j + 1));
      }
    }
    bind(m, v0, i0);
  }
  b.lathe(s, o, P.lod ? [[top, cap], [top + 0.1, cap + 0.2]] : !P.fine ? [[top, cap], [top + 0.03, cap + 0.05], [top + 0.03, cap + 0.22]] : [[top, cap], [top + 0.03, cap + 0.04], [top, cap + 0.08], [top + 0.02, cap + 0.12], [top + 0.03, cap + 0.2], [top + 0.03, cap + 0.28]], n);
  const face = o + r * 0.9, back = 0.2, cy = y1 - 0.26, vr = 0.15, vx = r + 0.03;
  P.box(s - vx, s + vx, cy - 0.01, y1 - 0.1, back, face, B);
  if (P.lod) P.box(s - vx - 0.1, s + vx + 0.1, y1 - 0.1, y1, back, face + 0.06, L | R | B);
  else P.wrap(s - vx - 0.08, s + vx + 0.08, face, back, [[0, y1 - 0.1], [0.04, y1 - 0.07], [0.06, y1 - 0.05], [0.06, y1]]);
  for (const d of [-1, 1]) {
    const c = s + d * vx, k = P.lod ? 6 : P.fine ? 16 : 10;
    const ring: V2[] = Array.from({ length: k }, (_, i) => [c + vr * Math.cos((i / k) * 6.2832), cy + vr * Math.sin((i / k) * 6.2832)]);
    P.use(TRIM);
    if (!P.fine) b.poly(ring, face + 0.03, 0.8);
    b.loop(ring, face + 0.03, ring, back, false);
  }
  if (P.fine) ionic(m, P.e, s, cy, face + 0.03, vx, vr, TRIM);
}

function plate(P: Pen, s: number, y: number, w: number, h: number, o: number) {
  P.use(BLACK).box(s - w / 2, s + w / 2, y - h / 2, y + h / 2, o, o + 0.015, ALL, 0.004);
  return o + 0.02;
}

function threshold(P: Pen) {
  const a = COLS[0] + COL_R + 0.06, b = COLS[1] - COL_R - 0.06, o1 = 1.16, lip = 0.015;
  const g = (s: number, o: number) => P.k.groundY(...pt2(P.e, s, o));
  let top = g(DOOR, 0.8) + 0.025;
  for (const s of [a, DOOR, b]) for (const o of [0.45, 0.8, o1]) top = Math.max(top, g(s, o));
  top += 0.09;
  P.mould(a, b, [[o1, top - 0.4], [o1, top - lip], [o1 - lip, top], [0.25, top]], dim(TRIM, 0.95), BUTT, BUTT, 1.05);
  const m0 = DOOR - 0.8, m1 = DOOR + 0.8, q0 = 0.26, q1 = 0.78, y = top + 0.008;
  P.use(sf(0x2b2a28)).box(m0, m1, top, y, q0, q1, L | R | T);
  if (P.fine) { P.use(sf(0x3b3936)); for (let i = 1; i < 7; i++) { const q = q0 + ((q1 - q0) * i) / 7; P.flat(m0 + 0.05, m1 - 0.05, y + 0.004, q - 0.012, q + 0.012, 1); } }
  return top;
}

const tenantSigns = (k: MassSite) => hasModelledFront('campustown-urgent-care') || !!k.model.cover?.some((c) => c.width > 6 && c.top > 4.95);

function entrance(P: Pen, F: Face, own: boolean) {
  const { f } = F, b = P.b, d0 = DOOR - 0.95, d1 = DOOR + 0.95, dh = 3.42;
  const j = 0.32, p0 = d0 - j, p1 = d1 + j, panel = dh + 0.8, uy0 = panel + 0.4, uy1 = HEAD;
  const w0 = BAY0 + 0.02, w1 = BAY1 - 0.02, up0 = DOOR - 1.3, up1 = DOOR + 1.3;
  if (P.lod > 1) {
    P.use(dim(TRIM, 0.8)).front(BAY0, BAY1, FOOT, HEAD, f + 0.04);
    P.use(FRAME).front(d0, d1, 0.4, dh, f + 0.08);
    P.glass(up0, up1, uy0, uy1, f + 0.08);
    P.use(TRIM); for (const s of COLS) P.front(s - 0.33, s + 0.33, 0.4, HEAD, COL_O);
    return;
  }

  const back = 0.47, jf = back + 0.05, deep = 0.2, glass = 0.06;
  P.coursed(w0, 0.3, HEAD, deep, f, 1, 0.4, 0.9);
  P.coursed(w1, 0.3, HEAD, deep, f, -1, 0.4, 0.9);
  P.shade = (s, y) => (1 - 0.35 * Math.max(0, 1 - Math.min(s - w0, w1 - s) / 0.5)) * (1 - 0.4 * Math.max(0, 1 - (HEAD - y) / 1.6));
  P.skin(w0, w1, 0.3, uy0, back, [[p0, p1, 0.3, uy0]], 0.92, 0.85);
  P.skin(w0, w1, uy0, HEAD, deep, [[up0, up1, uy0, uy1]], 0.85, 0.8);
  P.shade = null;
  P.reveal(d0, d1, 0.3, dh, 0.2, jf, L | R | T);
  const step = threshold(P);
  P.reveal(up0, up1, uy0, uy1, glass, deep, L | R | T);
  P.glass(up0, up1, uy0, uy1, glass);
  P.bars(up0, up1, uy0, uy1, glass, THIRDS, 0, 0, true);
  if (P.lod === 0) b.frame(up0 + 0.06, up1 - 0.06, uy0 + 0.07, uy1 - 0.06, 0.09, glass + 0.06, glass, 1, L | R | T, 0.09, false);
  P.glass(d0, d1, 2.8, dh, 0.27);
  if (P.lod === 0) { P.use(FRAME); b.frame(d0, d1, 2.8, dh, 0.07, 0.33, 0.27); }
  const foot = step + 0.12;
  for (const [a, z, out] of [[d0 - j, d0, -1], [d1, d1 + j, 1]]) {
    P.use(TRIM).box(a, z, 0.3, dh, back, jf, out < 0 ? L : R);
    if (P.lod) continue;
    if (!P.fine) P.use(FIELD).b.front(a + 0.035, z - 0.035, foot, dh, jf + 0.006, 0.85);
    P.use(TRIM);
    b.block(a, a + 0.035, foot, dh + 0.04, jf, jf + 0.022, 0.006, 1, L | R);
    b.block(z - 0.035, z, foot, dh, jf, jf + 0.022, 0.006, 1, L | R);
    b.block(a - (out < 0 ? 0.015 : 0), z + (out > 0 ? 0.015 : 0), 0.3, foot, back, jf + 0.03, 0.008, 1, L | R | T);
    candelabrum(P.m, P.e, (a + z) / 2, foot + 0.03, dh - 0.03, jf + 0.006, j - 0.08, TRIM, P.fine);
  }
  P.use(TRIM).box(p0, p1, dh, panel, back, jf, L | R | B);
  if (P.lod === 0) {
    if (!P.fine) P.use(FIELD).b.front(p0 + 0.035, p1 - 0.035, dh + 0.04, panel, jf + 0.006, 0.9, 0.8);
    P.use(TRIM);
    b.block(d0 - 0.035, d1 + 0.035, dh, dh + 0.04, jf, jf + 0.022, 0.006, 1, T | B);
    for (const a of [p0, p1 - 0.035]) b.block(a, a + 0.035, dh + 0.04, panel, jf, jf + 0.022, 0.006, 1, L | R);
    festoon(P.m, P.e, p0 + 0.05, p1 - 0.05, dh + 0.05, panel - 0.03, jf + 0.006, TRIM, P.fine);
  }
  const S = new Parts.Section(panel, back - jf);
  S.to(0).up(0.04).add('cyma', 0.03, 0.02, 2).up(0.09).add('ovolo', 0.07, 0.07, 3).add('chamfer', 0.02, 0.04).up(0.08).add('ogee', 0.05, 0.04, 3).up(0.02);
  if (P.lod) P.use(TRIM).box(p0 - 0.1, p1 + 0.1, panel, uy0, back, jf + 0.17, L | R | B);
  else P.wrap(p0, p1, jf, back, S.p);
  P.use(TRIM).flat(p0 - 0.17, p1 + 0.17, uy0, glass, jf + 0.17, 1);
  P.flat(w0, p0, uy0, glass, back, 1); P.flat(p1, w1, uy0, glass, back, 1);
  if (P.fine) frieze(P.m, P.e, p0 + 0.02, p1 - 0.02, panel, jf + 0.02, TRIM);
  if (own) {
    P.use(VINYL).front(DOOR - 0.82, DOOR - 0.08, 0.67, 2.64, 0.25);
    mark(P, DOOR - 0.45, 1.95, 0.2, 0.258);
  }
  for (const s of COLS) column(P, s, COL_O, step, HEAD, COL_R);
  if (P.lod) return;
  const r = p1 + 0.12, q = plate(P, r, 2.0, 0.16, 0.16, back);
  if (P.fine) { P.use(sf(0xc03030)).front(r - 0.01, r + 0.01, 2.03, 2.05, q); P.use(STEEL).front(r - 0.04, r + 0.04, 1.96, 1.98, q); }
}

function entablature(f: number, c: number, lod: number): V2[] {
  const k = c - f, y = HEAD;
  if (lod > 1) return [[0, y], [f + 0.06, y], [f + 0.06, y + 1.0], [c, y + 1.15], [c, CORNICE], [0, CORNICE]];
  if (lod) return [[0.0, y], [f + 0.05, y], [f + 0.05, y + 0.95], [f + k * 0.5, y + 1.08], [c, y + 1.15], [c, CORNICE - 0.05], [0, CORNICE]];
  return new Parts.Section(y)
    .to(f + 0.03).up(0.34).add('cyma', 0.05, 0.035, 2).up(0.04)
    .add('chamfer', 0.07, -0.035).up(0.4).add('cyma', 0.08, 0.06, 2).up(0.12).add('ovolo', 0.05, 0.04, 2)
    .to(c - 0.08, y + 1.18).up(0.12).add('ogee', 0.1, 0.08, 3).to(c, CORNICE - 0.04).to(0, CORNICE).p;
}

function weathered(prof: V2[]): Knot[] {
  return prof.map(([o, y], i): Knot => {
    const h = y - HEAD, last = i === prof.length - 1;
    if (last) return [o, y, 0.8, 0.3];
    if (h > 1.16) return [o, y, 0.74, 0.35];
    if (h > 0.97) return [o, y, 0.84, 0.3];
    if (h > 0.89) return [o, y, 0.95, 0.4];
    if (h > 0.49) return [o, y, 0.98, 0.06];
    return [o, y, 1, 0.06];
  });
}

function pilaster(P: Pen, a: number, b: number, f: number) {
  const w = f - SET, y0 = DATUM, y1 = HEAD - 0.3;
  if (P.lod) {
    P.ashlar(a, b, PLINTH, HEAD, f);
    P.use(TRIM).side(a, PLINTH, HEAD, w, f, -1, 0.7, 1); P.side(b, PLINTH, HEAD, w, f, 1, 0.7, 1);
    return;
  }
  const inset = Math.min(0.3, (b - a) * 0.24), c0 = a + inset, c1 = b - inset, ch = f - 0.025;
  P.ashlar(a, c0, y0, y1, f, 1, 0.97); P.ashlar(c1, b, y0, y1, f, 1, 0.97);
  P.ashlar(c0, c1, y0, y1, ch, 0.97, 0.94, TRIM, COURSE, P.fine && c1 - c0 > 0.5 ? c1 - c0 : 4);
  P.use(TRIM).side(c0, y0, y1, ch, f, 1, 0.6, 0.9); P.side(c1, y0, y1, ch, f, -1, 0.6, 0.9);
  P.use(TRIM).side(a, y0, y1, w, f, -1, 0.7, 1); P.side(b, y0, y1, w, f, 1, 0.7, 1);
  const east = P.e.nx > 0.5;
  if (P.fine) {
    P.wrap(a, b, f, w, east ? [[0.025, PLINTH], [0.025, PLINTH + 0.11], [0.015, PLINTH + 0.13], [0.02, PLINTH + 0.16], [-0.03, y0]] : [[0.025, PLINTH], [0.025, PLINTH + 0.11], [0.012, PLINTH + 0.12], [0.025, PLINTH + 0.145], [0.01, PLINTH + 0.18], [-0.03, y0]]);
    P.wrap(a, b, f, w, east ? [[-0.03, y1], [0.02, y1 + 0.025], [0, y1 + 0.05], [0, y1 + 0.18], [0.04, y1 + 0.25], [0.04, HEAD]]
      : new Parts.Section(y1, -0.03).add('chamfer', 0.025, 0.05).add('chamfer', 0.03, -0.03).up(0.13).add('ovolo', 0.07, 0.04, 2).to(0.04, HEAD).p);
  } else {
    P.wrap(a, b, f, w, [[0.025, PLINTH], [0.025, PLINTH + 0.12], [0.01, PLINTH + 0.17], [-0.03, y0]]);
    P.wrap(a, b, f, w, [[-0.03, y1], [0.02, y1 + 0.03], [0, y1 + 0.18], [0.04, y1 + 0.25], [0.04, HEAD]]);
  }
}

function lower(P: Pen, F: Face, holes: Rect[]) {
  const { f } = F, len = P.e.len, w = f - SET;
  const tl = F.turnL ? F.turnL[0] - SET : 0, tr = F.turnR ? F.turnR[0] - SET : 0;
  const door = F.turnR ? holes[SIDE] : undefined, notch = F.turnR ? holes[SIDE_S] : undefined, isN = !!F.turnL, seed = isN ? 3 : 31;
  if (P.lod > 1) P.skin(-tl, len + tr, FOOT, HEAD, w, [], 1, 0.92);
  else {
    P.use(TRIM);
    if (!F.turnL) P.side(0, FOOT, HEAD, 0, w, -1);
    if (!F.turnR) P.side(len, FOOT, HEAD, 0, w, 1);
    const edges = [0, ...holes.flatMap((h) => [h[0], h[1]]), len];
    P.soil = (s, y) => 0.12 * ease(HEAD - 2.6, HEAD - 0.3, y) * runs(s, seed) + 0.03 * drift(s * 0.8, y * 0.6, seed);
    let from = -tl;
    for (let i = 0; i < edges.length; i += 2) {
      const first = i === 0, last = i + 2 === edges.length;
      const gap = (h: Rect) => (isN && h[0] === BAY0 ? 0.02 : 0.14);
      const a = first ? (isN ? 0.02 : 0.12) : edges[i] + gap(holes[i / 2 - 1]);
      const b = last ? (isN ? len - 0.12 : len + 0.1) : edges[i + 1] - gap(holes[i / 2]);

      const strip = (l: number, r: number, bay: boolean) => {
        if (bay && P.lod === 0) return;
        if (r - l > 0.2 || !P.fine) P.ashlar(l, r, PLINTH, HEAD, w, 0.95, 0.92);
        else P.use(TRIM).b.front(l, r, PLINTH, HEAD, w, 0.95, 0.92);
      };
      strip(from, a, !first && gap(holes[i / 2 - 1]) > 0.1);
      from = edges[i + 2];
      strip(b, last ? len + tr : edges[i + 1], !last && gap(holes[i / 2]) > 0.1);
      pilaster(P, a, b, f);
    }
    const tone = TRIM;
    P.soil = (s, y) => {
      let g = 0.1 * ease(1.0, 0.6, y) * (0.5 + 0.8 * drift(s * 1.3, 0.5, seed + 5));
      for (const h of holes) {
        if (h === door || h === notch || (isN && h[0] === BAY0)) continue;
        const inside = ease(h[0] - 0.3, h[0] + 0.1, s) * ease(h[1] + 0.3, h[1] - 0.1, s);
        if (inside > 0) g += 0.14 * inside * ease(PLINTH - 0.4 - 0.9 * runs(s, seed + 9), PLINTH, y);
      }
      return g;
    };
    const base = (a: number, b: number) => {
      P.ashlar(a, b, 0.1, PLINTH, f, 0.95, 1, tone, 0.5, 1.6, PLINTH);
      P.use(tone).flat(a, b, PLINTH, w, f, 1);
      P.use(TRIM);
      if (a >= 0) P.side(a, 0.1, PLINTH, w, f, -1, 0.8, 1);
      if (b <= len) P.side(b, 0.1, PLINTH, w, f, 1, 0.8, 1);
    };
    if (F.turnL) { base(-E_F, BAY0 + 0.02); base(BAY1 - 0.02, len); }
    else if (door && notch) { const w = (notch[1] - notch[0]) * SIDELIGHT; base(0, notch[0] + w); base(notch[1] - w, door[0]); base(door[1], len + N_F); }
    P.soil = null;
  }
  const map = (t: V2) => (o: number) => (o <= f ? (o / f) * t[0] : t[0] + ((o - f) / (F.c - f)) * (t[1] - t[0]));
  const extL = F.turnL && map(F.turnL), extR = F.turnR && map(F.turnR);
  if (P.lod) P.mould(0, len, entablature(f, F.c, P.lod), TRIM, extL, extR);
  else {
    const S = P.b.sec(entablature(f, F.c, 0));
    const x = (t: number, o: number) => { const a = extL ? -extL(o) : 0, b = len + (extR ? extR(o) : 0); return a + (b - a) * t; };
    sweepCourse(P.m, P.e, TRIM, weathered(S), P.fine ? Math.round(len / 6) : 1, x, P.k.fine ? 1.3 : 0, seed, 0, P.fine ? Math.round(len / (isN ? 0.3 : 0.45)) : 0);
    P.use(TRIM);
    const cap: V2[] = [...S, [0, S[S.length - 1][1]], [0, S[0][1]]];
    if (!extL) P.b.endCap(cap, (o, y) => [0, y, o], [-1, 0, 0]);
    if (!extR) P.b.endCap(cap, (o, y) => [len, y, o], [1, 0, 0]);
  }
  const teeth = dim(TRIM, 0.85);
  P.dentils(-tl + 0.05, len + tr + (F.turnR ? 0.1 : -0.05), HEAD + 1.0, HEAD + 1.085, f + 0.1, f + 0.16, 0.13, teeth);
}

function floods(P: Pen, c: number) {
  if (P.lod > 1) return;
  for (const s of [c - 1.2, c + 1.2]) {
    P.use(IRON);
    if (P.lod) { P.front(s - 0.1, s + 0.1, CORNICE - 0.04, CORNICE + 0.12, E_C); continue; }
    P.b.cheek([[E_C - 0.12, CORNICE + 0.02], [E_C + 0.02, CORNICE - 0.05], [E_C + 0.08, CORNICE + 0.07], [E_C - 0.06, CORNICE + 0.14]], s - 0.1, s + 0.1);
    P.use(sf(0xd8c0a0, SURF.lamp)).b.quad([s - 0.08, CORNICE - 0.06, E_C + 0.015, s + 0.08, CORNICE - 0.06, E_C + 0.015, s + 0.08, CORNICE - 0.02, E_C - 0.065, s - 0.08, CORNICE - 0.02, E_C - 0.065], 0, -1, -0.5);
  }
}

function vents(F: Face, wins: number[], w: number) {
  const vent = { ...OVER, o: F.g + 0.005, surf: FRAME, width: w / 3 - 0.11, h: 0.335 };
  wins.forEach((c, i) => { if (i === 2 || i === 3) Parts.vent(F.w, c - w / 2 + 0.08 + (w / 3 - 0.11) / 2, SP0 - 0.45 + 0.035 + 0.1675 - BASE, vent); });
}

function onFace(k: MassSite, F: Face, draw: (P: Pen) => void) {
  Parts.part(F.w, [0, F.e.len, 0, HEAD, 0, F.c], OVER, (b) => {
    b.base = 0;
    draw(new Pen(k, F, b));
  });
}

function build(kit: SiteKit) {
  helper(kit);
  const k = kit.raw;
  if (k.col) return;
  const nw = kit.wall('N'), ew = kit.wall('E');
  if (!nw || !ew) return;
  const own = !tenantSigns(k);
  const N: Face = { e: nw.raw.e, w: nw, f: N_F, g: N_G, c: N_C, turnL: [E_F, E_C] };
  const E: Face = { e: ew.raw.e, w: ew, f: E_F, g: E_G, c: E_C, turnR: [N_F, N_C] };
  onFace(k, N, (P) => {
    lower(P, N, [[N_WINS[0] - 0.95, N_WINS[0] + 0.95, SILL, HEAD], [BAY0, BAY1, FOOT, HEAD], [N_WINS[1] - 0.95, N_WINS[1] + 0.95, SILL, HEAD]]);
    opening(P, N, N_WINS[0], 1.9, 0, own ? 2 : 0); opening(P, N, N_WINS[1], 1.9, 1, own ? 1 : 0);
    entrance(P, N, own);
    if (own) for (const b of N_BANNERS) banner(P, N, b);
  });
  onFace(k, E, (P) => {
    lower(P, E, E_WINS.map((c): Rect => [c - 1, c + 1, SILL, HEAD]));
    E_WINS.forEach((c, i) => opening(P, E, c, 2, i + 2, own ? [0, 3, 1, 0, 1][i] : 0));
    floods(P, E_WINS[2]);
  });
  ew.castLight(E_WINS[2], HEAD + 0.3 - BASE, E_C + 1.4, { color: 0xffc48a, intensity: 2, range: 7 });
  if (!k.lod) vents(E, E_WINS, 2);
  const y = 12.45;
  if (k.lod < 2) {
    Parts.condenser(kit, -163.4, -290.7, { y, along: ew, width: 1.1, h: 1.0 });
    Parts.roofVent(kit, -162.7, -286.7, { y, kind: 'mushroom', h: 0.8 });
  }
  if (k.lod === 0) Parts.condenser(kit, -162.2, -295.5, { y, along: ew });
}

function collide(k: MassSite) {
  const ws = k.detail.walls, n = north(ws), e = east(ws), m = k.m;
  m.ebox(n, -E_F, BAY0, FOOT, HEAD, 0, N_F); m.ebox(n, BAY1, n.len, FOOT, HEAD, 0, N_F);
  m.ebox(n, BAY0, BAY1, FOOT, HEAD, 0, 0.45);
  for (const s of COLS) { const [x, z] = pt2(n, s, COL_O); m.cyl(x, FOOT, z, 0.36, 0.36, 4, 8); }
  m.ebox(e, 0, e.len, FOOT, HEAD, 0, E_F);
}

export default site({
  id: 'osm:way/265508792',
  far: true,
  style(st) {
    st.wall = { ...BRICK };
    st.trim = { ...TRIM };
    st.win = { ...st.win, mode: MODE.none };
    st.ground = st.top = st.second = undefined;
    st.bands = false; st.cornice = 0; st.plinthH = 0; st.feat = new Set(['no_clutter']);
  },
  arrange(_city, model) {
    const w = model.detail![0].walls.find((q) => q.e.nx > 0.9)!;
    fitOf(w).cuts.push({ s0: 0.3, s1: 18.5, y0: CORNICE, y1: DECK });
  },
  collide,
  build,
});
