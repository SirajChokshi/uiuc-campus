import type { XZ } from '../../../core/data.ts';
import { Edge, M, PANE, SURFACES, TILE, edgesOf, mat, offset, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';
import { E, N, S, W, groundAt } from './_shared.ts';

interface Fin extends Mat { sc?: P2; lime?: boolean; tone?: V3 }

const brick: Fin = { ...mat('brick', 0x654236, { r: 0.92 }), sc: [1.12, 1] };
const brickN: Fin = { ...mat('brick', 0x7a5446, { r: 0.92 }), sc: [1.1, 1.1] };
const stone: Fin = { ...mat('concrete', 0xc2a484, { r: 0.92 }), lime: true };
const stoneD: Fin = { ...mat('concrete', 0xaa8f70, { r: 0.92 }), lime: true };
const granite: Fin = { ...mat('soil', 0x929596, { r: 0.62 }), sc: [5.5, 5.5] };
const graniteD: Fin = { ...mat('soil', 0x848788, { r: 0.7 }), sc: [5.5, 5.5] };
const glass = mat('glass', 0x676a68, { r: 0.16, m: 0.35 });
const blind = mat('plain', 0x847c6e, { r: 0.8 });
const fr = mat('plain', 0xbcbab3, { r: 0.55 });
const muntin = mat('plain', 0x9c9c97, { r: 0.6 });
const frM = mat('plain', 0x8f908b, { r: 0.6 });
const acM = mat('plain', 0xbdbab1, { r: 0.55, m: 0.1 });
const dark = mat('plain', 0x2b2c2d, { r: 0.7 });
const roof = mat('concrete', 0x4a4a4c);
const hallRoof = mat('metal', 0xa6a6a8, { r: 0.6, m: 0.2 });
const leaf = mat('plain', 0x2a2e36, { r: 0.5 });
const doorGlass = mat('glass', 0x46525a, { glow: 1.2 });
const pull = mat('plain', 0xc4c6c6, { r: 0.4, m: 0.6 });
const steel = mat('plain', 0xa8abad, { r: 0.38, m: 0.55 });
const fin = mat('plain', 0x50555a, { r: 0.55, m: 0.2 });
const mull = mat('plain', 0x3a3f44, { r: 0.45, m: 0.35 });
const unit = mat('plain', 0xa4a6a4, { r: 0.5, m: 0.3 });
const lampM = mat('plain', 0xffe2b8, { glow: 2.6 });
const white = mat('concrete', 0xb9b7b2);
const mod = mat('glass', 0x4a5c66, { r: 0.1, m: 0.45 });
const pipe = mat('plain', 0x6a5244, { r: 0.6 });
const iron = mat('plain', 0x2e2c2a, { r: 0.5, m: 0.4 });

const XW = -124, XE = -59.4, ZN = -515, ZS = -457.8, WI = -108.6, EI = -74.8, HN = -493, HS = -471.8;
const BELT = 8, TOP = 17.2, CZ = -485.4, DECK = TOP - 0.4, BASE = 0.55;
const FLOOR = 0.9;
const ACCESS = 0.15;

type R = [number, number, number, number];
type F = number | number[];

const hash = (a: number, b = 0, c = 0) => { const s = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return s - Math.floor(s); };
const ih = (a: number, b: number, c: number) => {
  let h = Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ Math.imul(c, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const lin = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const rgbOf = (c: number): V3 => [lin((c >> 16) & 255), lin((c >> 8) & 255), lin(c & 255)];
const glow = (m: Mat, g: number): Mat => ({ ...m, glow: g });
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
function noise(x: number, y: number, s = 0) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const lo = ih(i, j, s) * (1 - a) + ih(i + 1, j, s) * a, hi = ih(i, j + 1, s) * (1 - a) + ih(i + 1, j + 1, s) * a;
  return lo * (1 - b) + hi * b;
}
const cuts = (a: number, b: number, step: number) => { const n = Math.max(1, Math.round((b - a) / step)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };
const tint = (m: Fin, f: number, warm = 0): Fin => { const t = m.tone ?? [1, 1, 1]; return { ...m, tone: [t[0] * f * (1 + warm), t[1] * f, t[2] * f * (1 - warm)] }; };
function block(a: number, b: number, c = 0, m: Fin = stone): Fin {
  const r = hash(a, b, c + 1.3), w = hash(b, a, c + 4.1);
  return tint(m, 0.9 + 0.16 * r, (w - 0.45) * 0.12);
}
const joint = tint(stoneD, 0.62);

interface Vtx { p: V3; n: V3; uv: P2; c: V3; g?: number }

class Draw {
  k: Kit;
  g = 0;
  onWall = false;
  inside = false;
  wash: ((p: V3) => number) | null = null;
  split = false;
  constructor(k: Kit) { this.k = k; }
  get hi() { return this.k.hi; }
  get mid() { return this.k.mid; }
  get lo() { return this.k.lo; }

  stain(w: V3) {
    const u = w[0] + w[2] * 0.83;
    return 0.9 + 0.14 * noise(u / 2.6, w[1] / 3.4, 5) + 0.06 * (noise(u / 0.9, w[1] / 2.2, 6) - 0.5) - 0.12 * clamp01(1 - (w[1] - this.g) / 1.2);
  }
  mesh(m: Fin, nu: number, nv: number, at: (i: number, j: number) => Vtx, flip = false) {
    const k = this.k, B = k.buf, base = B.count, o = k.world([0, 0, 0]);
    const ax = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map((p) => { const q = k.world(p); return [q[0] - o[0], q[1] - o[1], q[2] - o[2]]; });
    const L = SURFACES[m.s], r = m.r ?? 0.85, me = m.m ?? 0;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const q = at(i, j), W3 = k.world(q.p), n = this.inside ? [q.n[0] * 0.4, q.n[1] * 0.4, q.n[2] * 0.4 + 1] : q.n;
      const x = ax[0][0] * n[0] + ax[1][0] * n[1] + ax[2][0] * n[2], y = ax[0][1] * n[0] + ax[1][1] * n[1] + ax[2][1] * n[2], z = ax[0][2] * n[0] + ax[1][2] * n[1] + ax[2][2] * n[2];
      const l = Math.hypot(x, y, z) || 1;
      B.pos.push(W3[0], W3[1], W3[2]); B.nor.push(x / l, y / l, z / l); B.uv.push(q.uv[0], q.uv[1]);
      B.col.push(q.c[0], q.c[1], q.c[2]);
      const g = q.g ?? (this.wash && !m.glow ? this.lit(W3, q.c[1]) : m.glow ?? 0);
      B.srf.push(L, r, me, g);
    }
    const s = nu + 1;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * s + i;
      if (flip) B.idx.push(a, a + s + 1, a + 1, a, a + s, a + s + 1);
      else B.idx.push(a, a + 1, a + s + 1, a, a + s + 1, a + s);
    }
  }
  lit(p: V3, albedo: number) { return Math.min(1.9, this.wash!(p) * (0.12 + albedo)); }

  poly(m: Fin, p: V3[], f: F = 1, uv?: P2[], layer?: number, tilt?: V3) {
    if (this.wash && !this.split && this.hi && p.length === 4 && !uv && !m.glow && m.s !== 'glass') {
      const len = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      const U = Math.min(5, Math.max(1, Math.ceil(len(p[0], p[1]) / 1.1))), V = Math.min(5, Math.max(1, Math.ceil(len(p[1], p[2]) / 1.1)));
      if (U > 1 || V > 1) {
        const F4 = typeof f === 'number' ? [f, f, f, f] : f;
        const at = (u: number, v: number) => [0, 1, 2].map((i) => (p[0][i] * (1 - u) + p[1][i] * u) * (1 - v) + (p[3][i] * (1 - u) + p[2][i] * u) * v) as V3;
        const fa = (u: number, v: number) => (F4[0] * (1 - u) + F4[1] * u) * (1 - v) + (F4[3] * (1 - u) + F4[2] * u) * v;
        for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) {
          const a = i / U, b = (i + 1) / U, c = j / V, e = (j + 1) / V;
          this.split = true; this.poly(m, [at(a, c), at(b, c), at(b, e), at(a, e)], [fa(a, c), fa(b, c), fa(b, e), fa(a, e)], uv, layer, tilt); this.split = false;
        }
        return;
      }
    }
    const [a, b] = p, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    let nx = 0, ny = 0, nz = 0;
    for (let i = 2; i < p.length; i++) {
      const q = p[i], vx = q[0] - a[0], vy = q[1] - a[1], vz = q[2] - a[2];
      nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
      if (Math.hypot(nx, ny, nz) > 1e-7) break;
    }
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-7) return;
    nx /= l; ny /= l; nz /= l;
    const k = this.k, B = k.buf, o = k.world([0, 0, 0]);
    if (this.inside) tilt = [-nx * 0.6, -ny * 0.6, 1 - nz * 0.6];
    else if (!tilt && this.onWall) {
      const depth = Math.abs(p[0][2] - p[1][2]) + Math.abs(p[1][2] - p[2][2]);
      if (Math.abs(nx) > 0.99 && depth < 0.45) tilt = [0, 0, 2.5];
      else if (Math.abs(ny) > 0.99 && depth < 0.3 && p[0][1] > 2.5) tilt = [0, 0, 2.2];
      else if (ny < -0.99 && p[0][1] > 2.5) tilt = [0, 0.4, 1.2];
    }
    const t = tilt ? [nx + tilt[0], ny + tilt[1], nz + tilt[2]] : [nx, ny, nz];
    const w = k.world([t[0], t[1], t[2]]), wl = Math.hypot(w[0] - o[0], w[1] - o[1], w[2] - o[2]);
    const N3 = [(w[0] - o[0]) / wl, (w[1] - o[1]) / wl, (w[2] - o[2]) / wl];
    const tn = m.tone, cr = lin((m.c >> 16) & 255) * (tn ? tn[0] : 1), cg = lin((m.c >> 8) & 255) * (tn ? tn[1] : 1), cb = lin(m.c & 255) * (tn ? tn[2] : 1);
    const s = 1 / TILE[m.s], su = s * (m.sc ? m.sc[0] : 1), sv = s * (m.sc ? m.sc[1] : 1), flat = Math.abs(ny) > 0.999, hl = Math.hypot(nx, nz) || 1;
    const tx = flat ? 1 : nz / hl, tz = flat ? 0 : -nx / hl;
    const bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx;
    const L = layer ?? SURFACES[m.s], r = m.r ?? (m.s === 'glass' ? 0.12 : 0.85), me = m.m ?? (m.s === 'glass' ? 0.55 : 0);
    const base = B.count, down = ny < -0.5 ? (this.onWall ? 0.86 : 0.82) : 1, lime = m.lime && this.hi, wash = this.wash && !m.glow && m.s !== 'glass';
    for (let i = 0; i < p.length; i++) {
      const q = p[i], W3 = k.world(q);
      let e = (typeof f === 'number' ? f : f[i]) * down, warm = 0;
      if (lime) { const st = this.stain(W3); e *= st; warm = (1 - st) * 0.5; }
      B.pos.push(W3[0], k.sink && W3[1] < -2.9 + k.sink ? W3[1] - k.sink : W3[1], W3[2]); B.nor.push(N3[0], N3[1], N3[2]);
      if (uv) B.uv.push(uv[i][0], uv[i][1]);
      else B.uv.push((q[0] * tx + q[2] * tz) * su, (q[0] * bx + q[1] * by + q[2] * bz) * sv);
      B.col.push(cr * e * (1 + warm * 0.4), cg * e, cb * e * (1 - warm)); B.srf.push(L, r, me, wash ? this.lit(W3, cg * e) : m.glow ?? 0);
    }
    for (let i = 1; i < p.length - 1; i++) B.idx.push(base, base + i, base + i + 1);
  }
  to(m: Fin, p: V3[], to: V3, f: F = 1) {
    const [a, b, c] = p, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const d = (uy * vz - uz * vy) * to[0] + (uz * vx - ux * vz) * to[1] + (ux * vy - uy * vx) * to[2];
    if (d >= 0) this.poly(m, p, f);
    else this.poly(m, [...p].reverse(), typeof f === 'number' ? f : [...f].reverse());
  }
  face(m: Fin, x0: number, y0: number, x1: number, y1: number, z = 0, f: number | [number, number] = 1) {
    if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) return;
    const [lo, hi] = typeof f === 'number' ? [f, f] : f;
    this.poly(m, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [lo, lo, hi, hi]);
  }
  worn(m: Fin, x0: number, y0: number, x1: number, y1: number, z: number, grime = 0.2, step = 0.6) {
    if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) return;
    if (!this.hi) return this.face(m, x0, y0, x1, y1, z);
    const xs = cuts(x0, x1, step), seed = Math.round(x0 * 13 + y0 * 7);
    const lo = xs.map((_, i) => 1.0 - grime * (0.15 + 1.2 * ih(i, seed, 3) ** 1.6)), hi = xs.map((_, i) => 1.04 - grime * 0.8 * ih(i, seed, 8) ** 1.4);
    for (let i = 0; i < xs.length - 1; i++) this.poly(m, [[xs[i], y0, z], [xs[i + 1], y0, z], [xs[i + 1], y1, z], [xs[i], y1, z]], [lo[i], lo[i + 1], hi[i + 1], hi[i]]);
  }
  wall(m: Fin, x0: number, y0: number, x1: number, y1: number, z = 0, f = 1) {
    const g = this.g, top = g + 1.6, at = (y: number) => f * (0.72 + 0.28 * clamp01((y - g) / 1.6));
    if (this.lo || y0 >= top) return this.face(m, x0, y0, x1, y1, z, f);
    if (y0 < g - 0.05 && y1 > g) { this.face(m, x0, y0, x1, g, z, at(g)); y0 = g; }
    if (y1 > top + 0.05) { this.face(m, x0, y0, x1, top, z, [at(y0), f]); this.face(m, x0, top, x1, y1, z, f); }
    else this.face(m, x0, y0, x1, y1, z, [at(y0), at(y1)]);
  }
  box(m: Fin, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'b', top: Fin = m, f = 1) {
    if (x0 > x1) [x0, x1] = [x1, x0];
    if (y0 > y1) [y0, y1] = [y1, y0];
    if (z0 > z1) [z0, z1] = [z1, z0];
    const h = (c: string) => !skip.includes(c);
    if (h('s')) this.poly(m, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], f);
    if (h('n')) this.poly(m, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], f);
    if (h('e')) this.poly(m, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], f);
    if (h('w')) this.poly(m, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], f);
    if (h('t')) this.poly(top, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], f);
    if (h('b')) this.poly(m, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], f);
  }
  out(m: Fin, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, skip = 'n') {
    if (this.lo) return this.face(m, x0, y0, x1, y1, z0 + Math.max(0.08, (z1 - z0) * 0.6));
    this.box(m, x0, y0, z0, x1, y1, z1, this.hi ? skip : skip + 'b');
  }
  ease(m: Fin, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, e = 0.025, ends = true) {
    if (!this.hi) return this.out(m, x0, y0, x1, y1, z0, z1);
    const zc = z1 - e;
    this.face(m, x0, y0 + e, x1, y1 - e, z1);
    this.poly(m, [[x0, y1 - e, z1], [x1, y1 - e, z1], [x1, y1, zc], [x0, y1, zc]], 1.05);
    this.poly(m, [[x0, y1, zc], [x1, y1, zc], [x1, y1, z0], [x0, y1, z0]]);
    this.poly(m, [[x0, y0, zc], [x1, y0, zc], [x1, y0 + e, z1], [x0, y0 + e, z1]], 0.85);
    this.poly(m, [[x0, y0, z0], [x1, y0, z0], [x1, y0, zc], [x0, y0, zc]], 0.9);
    if (ends) {
      this.poly(m, [[x0, y0, z0], [x0, y0, zc], [x0, y0 + e, z1], [x0, y1 - e, z1], [x0, y1, zc], [x0, y1, z0]], 0.92);
      this.poly(m, [[x1, y1, z0], [x1, y1, zc], [x1, y1 - e, z1], [x1, y0 + e, z1], [x1, y0, zc], [x1, y0, z0]], 0.92);
    }
  }
  under(m: Fin, x0: number, x1: number, y: number, h: number, z = 0, f = 0.62, base = 1) {
    if (this.hi) this.face(m, x0, y - h, x1, y, z + 0.006, [base, f]);
  }
  reveal(m: Fin, x0: number, y0: number, x1: number, y1: number, z: number, d: number, skip = '', deep = 0.6) {
    const b = z - d, o = 0.88, was = this.inside;
    this.inside = true;
    if (!skip.includes('l')) this.poly(m, [[x0, y0, z], [x0, y0, b], [x0, y1, b], [x0, y1, z]], [o, deep, deep * 0.85, o * 0.9]);
    if (!skip.includes('r')) this.poly(m, [[x1, y0, b], [x1, y0, z], [x1, y1, z], [x1, y1, b]], [deep, o, o * 0.9, deep * 0.85]);
    if (!skip.includes('t')) this.poly(m, [[x0, y1, b], [x1, y1, b], [x1, y1, z], [x0, y1, z]], [deep * 0.7, deep * 0.7, o * 0.75, o * 0.75]);
    if (!skip.includes('b')) this.poly(m, [[x0, y0, z], [x1, y0, z], [x1, y0, b], [x0, y0, b]], [1.05, 1.05, deep + 0.2, deep + 0.2]);
    this.inside = was;
  }
  pieces([x0, y0, x1, y1]: R, holes: R[]): R[] {
    const hs = holes.map(([a, b, c, d]): R => [Math.max(a, x0), Math.max(b, y0), Math.min(c, x1), Math.min(d, y1)]).filter((h) => h[2] > h[0] && h[3] > h[1]);
    const ys = [...new Set([y0, y1, ...hs.flatMap((h) => [h[1], h[3]])])].sort((a, b) => a - b);
    let open: R[] = [];
    const done: R[] = [];
    for (let j = 0; j < ys.length - 1; j++) {
      const a = ys[j], b = ys[j + 1];
      if (b - a < 1e-4) continue;
      const cut = hs.filter((h) => h[1] <= a + 1e-4 && h[3] >= b - 1e-4).sort((p, q) => p[0] - q[0]);
      const row: R[] = [];
      let x = x0;
      for (const h of cut) { if (h[0] > x + 1e-4) row.push([x, a, h[0], b]); x = Math.max(x, h[2]); }
      if (x1 > x + 1e-4) row.push([x, a, x1, b]);
      const next: R[] = [];
      for (const r of row) {
        const i = open.findIndex((o) => Math.abs(o[0] - r[0]) < 1e-4 && Math.abs(o[2] - r[2]) < 1e-4);
        if (i >= 0) { const o = open.splice(i, 1)[0]; o[3] = b; next.push(o); } else next.push(r);
      }
      done.push(...open); open = next;
    }
    return [...done, ...open];
  }
  pane(m: Mat, x0: number, y0: number, x1: number, y1: number, z: number, cell: number, room: R = [x0, y0, x1, y1], f: number | [number, number] = 1) {
    if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) return;
    const cu = cell & 3, cv = cell >> 2, [a, b, c, d] = room;
    const U = (x: number) => (cu + 0.03 + (0.94 * (x - a)) / (c - a)) / 4, V = (y: number) => (cv + 0.03 + (0.94 * (y - b)) / (d - b)) / 4;
    const [lo, hi] = typeof f === 'number' ? [f, f] : f;
    this.poly(m, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [lo, lo, hi, hi], [[U(x0), V(y0)], [U(x1), V(y0)], [U(x1), V(y1)], [U(x0), V(y1)]], PANE);
  }
  post(m: Mat, x: number, y0: number, y1: number, z: number, w = 0.08, d = 0.08) {
    if (this.hi) this.box(m, x - w / 2, y0, z, x + w / 2, y1, z + d, 'ntb');
    else if (this.mid) this.face(m, x - w * 0.7, y0, x + w * 0.7, y1, z + 0.05);
  }
  bar(m: Mat, x0: number, x1: number, y: number, z: number, w = 0.08, d = 0.06) {
    if (this.hi) this.box(m, x0, y - w / 2, z, x1, y + w / 2, z + d, 'new');
    else if (this.mid) this.face(m, x0, y - w * 0.7, x1, y + w * 0.7, z + 0.06);
  }
  adopt(m: Fin, v0: number, f?: (w: V3, n: V3) => number) {
    const B = this.k.buf, t = m.tone ?? [1, 1, 1];
    for (let i = v0; i < B.count; i++) {
      if (m.sc) { B.uv[i * 2] *= m.sc[0]; B.uv[i * 2 + 1] *= m.sc[1]; }
      const w: V3 = [B.pos[i * 3], B.pos[i * 3 + 1], B.pos[i * 3 + 2]];
      let e = m.lime && this.hi ? this.stain(w) : 1;
      if (f) e *= f(w, [B.nor[i * 3], B.nor[i * 3 + 1], B.nor[i * 3 + 2]]);
      const warm = m.lime && this.hi ? (1 - e) * 0.5 : 0;
      B.col[i * 3] *= t[0] * e * (1 + warm * 0.4); B.col[i * 3 + 1] *= t[1] * e; B.col[i * 3 + 2] *= t[2] * e * (1 - warm);
      if (this.wash && !m.glow) B.srf[i * 4 + 3] = this.lit(w, B.col[i * 3 + 1]);
    }
  }
  kit(m: Fin, fn: (k: Kit) => void, f?: (w: V3, n: V3) => number) { const v0 = this.k.buf.count; fn(this.k); this.adopt(m, v0, f); }
}

const cellOf = (s: number) => Math.floor(hash(s, 7.1) * 16);
function lit(s: number, share = 0.35, m = glass): Mat {
  const v = 0.94 + hash(s, 2.2) * 0.2, c = (sh: number) => Math.min(255, Math.round(((m.c >> sh) & 255) * v)) << sh;
  return { ...m, c: c(16) | c(8) | c(0), glow: hash(s, 3.3) < share ? 0.5 + hash(s, 9.7) * 0.7 : 0 };
}
function glaze(d: Draw, m: Mat, pts: P2[], z: number, cell: number, [a, b, c, e]: R, f = 1) {
  const cu = cell & 3, cv = cell >> 2;
  d.poly(m, pts.map(([x, y]): V3 => [x, y, z]), f, pts.map(([x, y]): P2 => [(cu + 0.03 + (0.94 * (x - a)) / (c - a)) / 4, (cv + 0.03 + (0.94 * (y - b)) / (e - b)) / 4]), PANE);
}
const arc = (cx: number, cy: number, r: number, n: number, a0 = 0, a1 = Math.PI, ry = r): P2[] =>
  Array.from({ length: n + 1 }, (_, i) => { const t = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(t) * r, cy + Math.sin(t) * ry]; });
const shape = (d: Draw, m: Fin, pts: P2[], z: number, f: F = 1) => d.poly(m, pts.map(([x, y]): V3 => [x, y, z]), f);
function ring(d: Draw, m: Fin, cx: number, cy: number, r0: number, r1: number, z0: number, z1: number, n: number, o: { a0?: number; a1?: number; sides?: string; ry?: number; vary?: boolean } = {}) {
  const ry = o.ry ?? 1, A = arc(cx, cy, r0, n, o.a0, o.a1, r0 * ry), B = arc(cx, cy, r1, n, o.a0, o.a1, r1 * ry), sd = o.sides ?? 'io';
  const P = (p: P2, z: number): V3 => [p[0], p[1], z];
  for (let i = 0; i < n; i++) {
    const mm = o.vary ? block(cx, cy, i, m) : m;
    d.poly(mm, [P(A[i], z1), P(B[i], z1), P(B[i + 1], z1), P(A[i + 1], z1)]);
    if (z1 - z0 < 0.005) continue;
    if (sd.includes('o')) d.poly(mm, [P(B[i], z0), P(B[i + 1], z0), P(B[i + 1], z1), P(B[i], z1)], 0.9);
    if (sd.includes('i')) { d.inside = true; d.poly(mm, [P(A[i], z1), P(A[i + 1], z1), P(A[i + 1], z0), P(A[i], z0)], [0.82, 0.82, 0.58, 0.58]); d.inside = false; }
  }
}
function spoke(d: Draw, m: Fin, a: P2, b: P2, w: number, z: number, f = 1) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (-(b[1] - a[1]) / l) * w / 2, y = ((b[0] - a[0]) / l) * w / 2;
  shape(d, m, [[a[0] - x, a[1] - y], [b[0] - x, b[1] - y], [b[0] + x, b[1] + y], [a[0] + x, a[1] + y]], z, f);
}
function key(d: Draw, cx: number, y0: number, y1: number, w0: number, w1: number, z0: number, z1: number, lean = 0) {
  const p: P2[] = [[cx - w0 / 2, y0], [cx + w0 / 2, y0], [cx + lean + w1 / 2, y1], [cx + lean - w1 / 2, y1]], m = block(cx, y0, 3);
  shape(d, m, p, z1, [0.88, 0.92, 1.04, 1.02]);
  if (!d.hi) return;
  for (const i of [0, 1, 3]) { const a = p[i], b = p[(i + 1) % 4]; d.poly(m, [[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]], 0.85); }
}
function mould(d: Draw, m: Fin, x0: number, x1: number, prof: P2[], ends = 'lr', flare = 0) {
  for (let i = 0; i < prof.length - 1; i++) {
    const [za, ya] = prof[i], [zb, yb] = prof[i + 1], ea = flare * za, eb = flare * zb;
    d.poly(m, [[x0 - ea, ya, za], [x1 + ea, ya, za], [x1 + eb, yb, zb], [x0 - eb, yb, zb]], yb - ya < 0.01 ? 0.95 : 1);
  }
  if (flare) return;
  if (ends.includes('l')) d.to(m, prof.map(([z, y]): V3 => [x0, y, z]), [-1, 0, 0], 0.9);
  if (ends.includes('r')) d.to(m, prof.map(([z, y]): V3 => [x1, y, z]), [1, 0, 0], 0.9);
}
function rod(d: Draw, m: Mat, a: V3, b: V3, w = 0.05) {
  const t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(t[0], t[1], t[2]) || 1, T = t.map((v) => v / l);
  const X = (p: number[], q: number[]) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const nz = (p: number[]) => { const n = Math.hypot(p[0], p[1], p[2]); return p.map((v) => v / n); };
  const s = nz(X(T, Math.abs(T[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), u = X(s, T), h = w / 2;
  const off = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [0, 1, 2].map((c) => (s[c] * i + u[c] * j) * h));
  const at = (p: V3, i: number): V3 => [p[0] + off[i][0], p[1] + off[i][1], p[2] + off[i][2]];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; d.to(m, [at(a, i), at(a, j), at(b, j), at(b, i)], [off[i][0] + off[j][0], off[i][1] + off[j][1], off[i][2] + off[j][2]]); }
}
function tube(d: Draw, m: Mat, path: V3[], r = 0.022, seg = 6, caps = false) {
  if (d.hi) d.k.tube(m, path, r, seg, caps);
  else if (d.mid) for (let i = 1; i < path.length; i++) rod(d, m, path[i - 1], path[i], r * 2.4);
}
function rail(d: Draw, a: V3, b: V3, h = 0.9, m = steel, bars = 1) {
  if (d.lo) return;
  const up = (t: number, y: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + y, a[2] + (b[2] - a[2]) * t];
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 1.8));
  tube(d, m, [up(0, h), up(1, h)], 0.022, 6);
  for (let i = d.hi && bars < 3 ? 0 : 1; i <= n; i++) tube(d, m, [up(i / n, -0.2), up(i / n, h)], 0.02, 5);
  if (d.hi) for (let i = 1; i <= bars; i++) tube(d, m, [up(0, (h * i) / (bars + 1)), up(1, (h * i) / (bars + 1))], 0.011, 3);
}
function runs(x0: number, x1: number, y: number, holes: R[]): P2[] {
  const out: P2[] = [];
  let a = x0;
  for (const h of holes.filter((q) => q[1] < y && q[3] > y).sort((p, q) => p[0] - q[0])) { if (h[0] > a + 0.01) out.push([a, h[0]]); a = Math.max(a, h[2]); }
  if (x1 > a + 0.01) out.push([a, x1]);
  return out;
}

function boss(d: Draw, m: Fin, cx: number, cy: number, rx: number, ry: number, z: number, h: number, n = 8, rings = 2, rot = 0) {
  const c = rgbOf(m.c), t = m.tone ?? [1, 1, 1], cs = Math.cos(rot), sn = Math.sin(rot), s = 1 / TILE[m.s];
  d.mesh(m, n, rings, (i, j) => {
    const a = (i / n) * Math.PI * 2, q = (j / rings) * Math.PI * 0.5, r = Math.cos(q), ex = Math.cos(a), ey = Math.sin(a);
    const x = ex * rx * r, y = ey * ry * r, nx = ex * r, ny = ey * r;
    const X = cx + x * cs - y * sn, Y = cy + x * sn + y * cs, f = 0.72 + 0.34 * (j / rings) + 0.06 * (nx * sn + ny * cs);
    return { p: [X, Y, z + h * Math.sin(q)], n: [nx * cs - ny * sn, nx * sn + ny * cs, Math.sin(q) + 0.35], uv: [X * s, Y * s], c: [c[0] * t[0] * f, c[1] * t[1] * f, c[2] * t[2] * f] };
  });
}
function garland(d: Draw, m: Fin, path: P2[], w: (t: number) => number, z: number, h: number, lobes = 0, sides = 3) {
  const c = rgbOf(m.c), t = m.tone ?? [1, 1, 1], n = path.length - 1, s = 1 / TILE[m.s];
  d.mesh(m, sides, n, (i, j) => {
    const a = path[Math.max(0, j - 1)], b = path[Math.min(n, j + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const px = -(b[1] - a[1]) / l, py = (b[0] - a[0]) / l, u = j / n, q = (i / sides) * Math.PI;
    const lobe = lobes ? 0.82 + 0.3 * (0.5 + 0.5 * Math.cos(u * lobes * Math.PI * 2)) : 1;
    const r = w(u) * lobe, o = Math.cos(q), up = Math.sin(q), X = path[j][0] + px * o * r, Y = path[j][1] + py * o * r;
    const f = (0.66 + 0.4 * up + 0.08 * py * o) * (lobes ? 0.55 + 0.45 * lobe : 1);
    return { p: [X, Y, z + h * up * lobe * Math.min(1.2, 0.5 + w(u) * 4)], n: [px * o, py * o, up + 0.3], uv: [X * s, Y * s], c: [c[0] * t[0] * f, c[1] * t[1] * f, c[2] * t[2] * f] };
  });
}

 
const COURSE = 0.07, SCAN = 1.4, STRETCH = SCAN / 6 / 1.12;
const jointAt = (r: number) => ((((r % 2) + 2) % 2 ? 0.032 : 0.115) * SCAN) / 1.12;
const BU = 1.12 / 2.4, BV = 1 / 2.4;
const FIRED: V3[] = [[0.6, 0.6, 0.64], [0.66, 0.63, 0.66], [0.7, 0.72, 0.8], [0.74, 0.68, 0.68], [0.8, 0.86, 0.94], [1.4, 1.24, 1.08], [1.24, 1.32, 1.36], [1.42, 1.22, 1.06], [1.28, 1.28, 1.26], [1.02, 1.14, 1.24], [0.64, 0.65, 0.7], [1.34, 1.28, 1.18]];
const BRICK = rgbOf(brick.c);

interface Run { x: number; w: number; top: number; len: number; s: number; salt: boolean }

class Wall {
  d: Draw; e: Edge; holes: R[] = []; seed: number; plain: boolean;
  rich = 1;
  drips: V3[] = [];
  cover: R[] = [];
  ledges: R[] = [];
  runs: Run[] = [];
  n: number;
  constructor(d: Draw, e: Edge, plain = false, rich = 1) { this.d = d; this.e = e; this.plain = plain; this.rich = rich; this.seed = e.a[0] * 0.37 + e.a[1] * 0.91; this.n = Math.round(e.a[0] * 3 + e.a[1] * 7); }
  id(x: number, y: number) { return this.seed + x * 1.31 + y * 0.77; }
  z(dep = 0.18) { return this.d.hi ? -dep : this.d.mid ? 0.05 : 0.08; }
  cut(r: R) { this.holes.push(r); }

  weather() {
    for (const [p, q, t] of this.drips) {
      const n = Math.max(3, Math.round((q - p) / 0.6) + 1), st = (q - p - 0.3) / (n - 1), key = Math.round(p * 10 + t * 31);
      for (let i = 0; i < n; i++) {
        const end = i === 0 || i === n - 1, h = ih(i, key, this.n);
        if (!end && h < 0.2) continue;
        this.runs.push({ x: p + 0.15 + i * st + (end ? 0 : (ih(i, key, 4) - 0.5) * 0.2), w: 0.26 + 0.24 * ih(i, key, 9), top: t, len: end ? 1.25 : 0.6 + 0.6 * h, s: end ? 0.85 : 0.45 + 0.55 * h, salt: !end && ih(i, key, 6) < 0.28 });
      }
    }
  }
  tone(x: number, y: number, near: Run[] = this.runs): V3 {
    let f = 0, salt = 0;
    for (const r of near) {
      const dd = r.top - y;
      if (dd < -1e-4 || dd > r.len) continue;
      const u = Math.abs(x - r.x) / (r.w * (1 - 0.4 * (dd / r.len)));
      if (u >= 1) continue;
      const v = r.s * (1 - u) * (1 - dd / r.len);
      if (r.salt) salt = Math.max(salt, v); else f = Math.max(f, 0.4 * v);
    }
    for (const [p, q, t] of this.drips) if (x > p && x < q && y <= t + 1e-4 && y > t - 0.5) f = Math.max(f, 0.2 * (1 - (t - y) / 0.5));
    let ao = 1;
    for (const [p, q, t, h] of this.ledges) if (x >= p - 0.01 && x <= q + 0.01 && y <= t + 1e-4 && y > t - h) ao = Math.min(ao, 0.7 + 0.3 * ((t - y) / h));
    const n = this.n, broad = noise(x / 5, y / 3.5, n) - 0.5, hue = noise(x / 4, y / 3, n + 9) - 0.5;
    const damp = 1 - 0.24 * clamp01(1 - (y - BASE) / (0.5 + 0.9 * noise(x / 2.2, 0.5, n + 8)));
    const g = ao * damp * (1 - f) * (1.03 + broad * 0.22);
    return [g * (1 + hue * 0.12 + salt * 0.22), g * (1 + salt * 0.38), g * (1 - hue * 0.1 + salt * 0.42)];
  }
}

const mixc = (a: V3, b: V3, c: V3 = [1, 1, 1]): V3 => [a[0] * b[0] * c[0], a[1] * b[1] * c[1], a[2] * b[2] * c[2]];
const UPZ: V3 = [0, 0, 1];

function masonry(w: Wall, rect: R) {
  const d = w.d;
  w.weather();
  const [X0, Y0, X1, Y1] = rect;
  const ys = new Set<number>([Y0, Y1, Y0 + 0.5, Y0 + 1.4]);
  for (const h of w.holes) { ys.add(h[1]); ys.add(h[3]); }
  for (const [, , t] of w.drips) for (const o of [0, 0.5, 1.25]) ys.add(t - o);
  for (const [, , t, h] of w.ledges) { ys.add(t); ys.add(t - h); }
  for (let y = Y0 + 3; y < Y1 - 1; y += 2.6) ys.add(y);
  const rows: number[] = [];
  const fixed = new Set<number>([Y0, Y1, ...w.holes.flatMap((h) => [h[1], h[3]]), ...w.drips.map((q) => q[2]), ...w.ledges.map((q) => q[2])]);
  for (const y of [...ys].filter((v) => v >= Y0 && v <= Y1).sort((a, b) => a - b)) {
    const last = rows[rows.length - 1];
    if (last !== undefined && y - last < 0.12) { if (fixed.has(y)) { if (fixed.has(last)) { if (y - last > 1e-4) rows.push(y); } else rows[rows.length - 1] = y; } continue; }
    rows.push(y);
  }
  const coarse = w.rich > 0.6 ? 1.8 : 2.8;
  for (let j = 0; j + 1 < rows.length; j++) {
    const p = rows[j], q = rows[j + 1];
    for (const [a, b] of runs(X0, X1, (p + q) / 2, w.holes)) {
      const near = w.runs.filter((r) => p < r.top - 1e-4 && q > r.top - r.len && r.x + r.w > a && r.x - r.w < b);
      const xs = [a];
      const cand: number[] = [];
      for (const r of near) for (const x of [r.x - r.w, r.x, r.x + r.w]) if (x > a + 0.08 && x < b - 0.08) cand.push(x);
      for (let x = Math.ceil(a / coarse) * coarse; x < b - 0.4; x += coarse) if (x > a + 0.4 && !cand.some((c) => Math.abs(c - x) < 0.5)) cand.push(x);
      cand.sort((u, v) => u - v);
      for (const x of cand) if (x - xs[xs.length - 1] > 0.12 && b - x > 0.1) xs.push(x);
      xs.push(b);
      d.mesh(brick, xs.length - 1, 1, (i, k) => { const x = xs[i], y = k ? q : p; return { p: [x, y, 0], n: UPZ, uv: [x * BU, y * BV], c: mixc(BRICK, w.tone(x, y, near)) }; });
    }
  }
  fired(w, rect);
}

function fired(w: Wall, [a, p, b, q]: R) {
  const d = w.d, B = d.k.buf, o = d.k.world([0, 0, 0]), ex = d.k.world([1, 0, 0]), ez = d.k.world([0, 0, 1]);
  const ax = ex[0] - o[0], az = ex[2] - o[2], nx = ez[0] - o[0], nz = ez[2] - o[2], z = 0.004;
  const block = [...w.holes, ...w.cover];
  const r0 = Math.ceil(p / COURSE), r1 = Math.floor((q - 0.05) / COURSE);
  for (let r = r0; r < r1; r++) {
    const y = r * COURSE - 0.004, lo = y + 0.008, hi = y + COURSE - 0.008, my = y + COURSE / 2;
    const every = Math.max(3, Math.round((my < 4.6 ? 4.5 : my < 8 ? 7.5 : 20) / w.rich));
    const off = jointAt(r), c0 = Math.ceil((a - off) / STRETCH), c1 = Math.floor((b - off) / STRETCH);
    const here = block.filter((h) => h[1] < hi && h[3] > lo), near = w.runs.filter((s) => my <= s.top && my > s.top - s.len);
    for (let g = Math.floor(c0 / every); g * every < c1; g++) {
      const c = g * every + Math.floor(ih(g, r, w.n) * every);
      if (c < c0 || c >= c1) continue;
      const batch = noise((c * STRETCH) / 1.6, my / 0.9, w.n + 31);
      if (ih(c, r, w.n + 17) > 0.35 + batch * 0.8) continue;
      const len = ih(c, r, w.n + 11) < (my > 8 ? 0.4 : 0.12) && c + 1 < c1 ? 2 : 1;
      const x0 = off + c * STRETCH + 0.009, x1 = off + (c + len) * STRETCH - 0.009;
      if (here.some((h) => h[0] < x1 && h[2] > x0)) continue;
      const col = mixc(BRICK, FIRED[Math.floor(((ih(c, r, w.n + 5) + (batch > 0.55 ? 0.4 : 0)) % 1) * FIRED.length)], w.tone(x0 + 0.1, my, near));
      const gl = d.wash ? d.lit([o[0] + ax * x0, o[1] + my, o[2] + az * x0], col[1]) : 0, v = B.count;
      for (let i = 0; i < 4; i++) {
        const X = i === 1 || i === 2 ? x1 : x0, Y = i > 1 ? hi : lo;
        B.pos.push(o[0] + ax * X + nx * z, o[1] + Y, o[2] + az * X + nz * z); B.nor.push(nx, 0, nz);
        B.uv.push(X * BU, Y * BV); B.col.push(col[0], col[1], col[2]); B.srf.push(1, 0.92, 0, gl);
      }
      B.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
    if (w.rich > 0.6) for (const [p, q, t] of w.drips) {
      const dd = t - my;
      if (dd < 0 || dd > 1.1) continue;
      const e0 = Math.ceil((p - off) / STRETCH), e1 = Math.floor((q - off) / STRETCH);
      for (let c = e0; c < e1; c++) {
        const h = ih(c, r, w.n + 23), edge = c === e0 || c === e1 - 1;
        if (h > (edge ? 0.5 : 0.26) * (1 - dd / 1.2)) continue;
        const x0 = off + c * STRETCH + 0.009, x1 = off + (c + 1) * STRETCH - 0.009;
        if (here.some((o2) => o2[0] < x1 && o2[2] > x0)) continue;
        const k = 0.62 + 0.2 * (dd / 1.1), col = mixc(BRICK, [k, k, k * 1.05], w.tone(x0 + 0.1, my, near));
        const gl = d.wash ? d.lit([o[0] + ax * x0, o[1] + my, o[2] + az * x0], col[1]) : 0, v = B.count;
        for (let i = 0; i < 4; i++) {
          const X = i === 1 || i === 2 ? x1 : x0, Y = i > 1 ? hi : lo;
          B.pos.push(o[0] + ax * X + nx * (z + 0.001), o[1] + Y, o[2] + az * X + nz * (z + 0.001)); B.nor.push(nx, 0, nz);
          B.uv.push(X * BU, Y * BV); B.col.push(col[0], col[1], col[2]); B.srf.push(1, 0.92, 0, gl);
        }
        B.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      }
    }
  }
}

function brickwork(d: Draw, x0: number, y0: number, x1: number, y1: number, z: number, seed: number) {
  d.face(brick, x0, y0, x1, y1, z, [0.84, 0.98]);
  for (let r = Math.ceil((y0 + 0.004) / COURSE); r * COURSE + COURSE - 0.012 <= y1; r++) {
    const y = r * COURSE - 0.004, off = jointAt(r), sh = 0.84 + (0.14 * (y - y0)) / (y1 - y0);
    for (let c = Math.floor((x0 - off) / STRETCH); off + c * STRETCH < x1; c++) {
      if (ih(c, r, seed) > 0.3) continue;
      const a = Math.max(x0, off + c * STRETCH + 0.009), b = Math.min(x1, off + (c + 1) * STRETCH - 0.009);
      if (b - a < 0.04) continue;
      const t = FIRED[Math.floor(ih(c, r, seed + 5) * FIRED.length)];
      d.face({ ...brick, tone: [t[0] * sh, t[1] * sh, t[2] * sh] }, a, y + 0.008, b, y + COURSE - 0.008, z + 0.003);
    }
  }
}

function ashlar(d: Draw, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, len = 1.4, skip = 'n', m: Fin = stone, grime = 0.2) {
  if (!d.hi) return d.out(m, x0, y0, x1, y1, z0, z1, skip);
  const xs = cuts(x0, x1, len), n = xs.length - 1, g = 0.007;
  for (let i = 0; i < n; i++) {
    const b = block(x0 + i * 1.7, y0, z1, m);
    d.box(b, xs[i], y0, z0, xs[i + 1], y1, z1, skip + 's' + (i ? 'w' : '') + (i < n - 1 ? 'e' : ''));
    d.worn(b, xs[i] + (i ? g : 0), y0, xs[i + 1] - (i < n - 1 ? g : 0), y1, z1, grime);
    if (i) d.face(joint, xs[i] - g, y0, xs[i] + g, y1, z1);
  }
}
function stack(d: Draw, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, h = 0.6, skip = 'ntb', m: Fin = stone, reveal = '') {
  if (!d.hi) return d.out(m, x0, y0, x1, y1, z0, z1, skip);
  const ys = cuts(y0, y1, h), n = ys.length - 1, g = 0.006;
  for (let i = 0; i < n; i++) {
    const b = block(x0, y0 + i * 0.9, 2, m), a = ys[i], c = ys[i + 1];
    d.poly(b, [[x0, a + (i ? g : 0), z1], [x1, a + (i ? g : 0), z1], [x1, c - (i < n - 1 ? g : 0), z1], [x0, c - (i < n - 1 ? g : 0), z1]], [0.93, 0.9 + 0.08 * hash(i, x0), 1.03, 1.0]);
    if (i) d.face(joint, x0, a - g, x1, a + g, z1);
    if (reveal) {
      d.inside = true;
      if (reveal === 'e') d.poly(b, [[x1, a, z1], [x1, a, z0], [x1, c, z0], [x1, c, z1]], [0.85, 0.6, 0.6, 0.85]);
      else d.poly(b, [[x0, a, z0], [x0, a, z1], [x0, c, z1], [x0, c, z0]], [0.6, 0.85, 0.85, 0.6]);
      d.inside = false;
    }
  }
  d.box(m, x0, y0, z0, x1, y1, z1, skip + 's' + reveal);
}

const fillM = mat('plain', 0xa9a8a2, { r: 0.6, m: 0.1 });
const grille = mat('plain', 0x6a6a66, { r: 0.7 });
function cooler(w: Wall, x0: number, x1: number, y: number, h: number, z: number, s: number) {
  const d = w.d, v = hash(s, 6.1), hw = Math.min(0.3 + 0.05 * v, (x1 - x0) / 2 - 0.12), c = (x0 + x1) / 2 + (hash(s, 6.7) - 0.5) * 0.2;
  const bh = Math.min(0.36, h - 0.02), yb = y + 0.01, out = 0.2 + 0.1 * v, body = tint(acM, 0.9 + 0.15 * hash(s, 3.9));
  if (!d.hi) { d.box(body, c - hw, yb, z, c + hw, yb + bh, out, 'nbt'); return; }
  const full = x1 - x0 < 1.5 || hash(s, 2.9) < 0.3, fa = full ? x0 : Math.max(x0, c - hw - 0.16), fb = full ? x1 : Math.min(x1, c + hw + 0.16);
  d.face(fillM, fa, y, fb, y + h, z + 0.045, [0.92, 0.8]);
  d.box(body, c - hw, yb, z + 0.04, c + hw, yb + bh, out, y > 4 ? 'nt' : 'nb');
  d.face(grille, c - hw + 0.035, yb + 0.04, c + hw - 0.035, yb + bh - 0.04, out + 0.005);
  const slats = w.rich > 0.6 && y < 12 ? 4 : 2;
  for (let i = 0; i < slats; i++) { const yy = yb + 0.06 + (i * (bh - 0.12)) / slats; d.face(body, c - hw + 0.04, yy, c + hw - 0.04, yy + (bh - 0.12) / slats * 0.55, out + 0.01, 0.92); }
  d.face(body, c + hw * 0.35, yb + 0.04, c + hw * 0.35 + 0.03, yb + bh - 0.04, out + 0.014, 0.95);
}

const MUNTIN = rgbOf(muntin.c);
function feather(d: Draw, x0: number, y0: number, x1: number, y1: number, z: number, upright: boolean, edge: number) {
  const hi: V3 = [MUNTIN[0] * 1.08, MUNTIN[1] * 1.08, MUNTIN[2] * 1.08], lo: V3 = [MUNTIN[0] * edge, MUNTIN[1] * edge, MUNTIN[2] * edge];
  d.mesh(muntin, upright ? 2 : 1, upright ? 1 : 2, (i, j) => {
    const x = x0 + ((x1 - x0) * i) / (upright ? 2 : 1), y = y0 + ((y1 - y0) * j) / (upright ? 1 : 2), mid = (upright ? i : j) === 1;
    return { p: [x, y, mid ? z + 0.008 : z], n: UPZ, uv: [x / 4, y / 4], c: mid ? hi : lo };
  });
}

function sash(w: Wall, x0: number, y0: number, x1: number, y1: number, z: number, cols: number, rows: number, o: { ac?: number; head?: boolean; s?: number; ext?: number; m?: Mat; heavy?: number[]; short?: boolean } = {}) {
  const d = w.d, s = o.s ?? w.id(x0, y0), g = lit(s), m = o.m ?? fr, rm: R = [x0, y0, x1, y1 + (o.ext ?? 0)];
  if (d.lo) { d.pane(g, x0, y0, x1, y1, z, cellOf(s), rm, 1.5); return; }
  const heavy = o.heavy ?? [Math.floor(rows / 2)], head = o.head !== false;
  const wts = Array.from({ length: rows }, (_, j) => (o.short !== false && head && rows >= 5 && j === rows - 1 ? 0.72 : 1)), tot = wts.reduce((a, b) => a + b, 0);
  const Y = [y0];
  for (const t of wts) Y.push(Y[Y.length - 1] + ((y1 - y0) * t) / tot);
  const hasAc = hash(s, 8.8) < (o.ac ?? 0), pick = hash(s, 1.7);
  const row = !hasAc ? -1 : pick < 0.6 ? 0 : pick < 0.9 ? heavy[0] : 1;
  const r = hash(s, 4.4), drop = r < 0.24 && head ? 0.12 + hash(s, 5.1) * 0.5 : 0;
  const yb = drop ? Math.min(y1, Math.max(y1 - (y1 - y0) * drop, hasAc ? Y[row] + 0.6 : y0)) : y1;
  d.pane(g, x0, y0, x1, yb, z, cellOf(s), rm, [1.08, 0.85]);
  if (yb < y1 - 0.01) {
    const bl = tint(g.glow ? glow(blind, g.glow * 0.6) : blind, 0.78 + 0.4 * hash(s, 5.5), (hash(s, 5.9) - 0.4) * 0.12);
    d.face(bl, x0, yb, x1, y1, z, [1, 0.78]);
  }
  if (!d.hi) {
    const zz = z + 0.04;
    for (const j of heavy) d.face(frM, x0, Y[j] - 0.05, x1, Y[j] + 0.05, zz);
    if (!w.plain) for (const i of cols >= 5 ? [1, cols - 1] : [cols / 2]) { const x = x0 + ((x1 - x0) * i) / cols; d.face(frM, x - 0.04, y0, x + 0.04, y1, zz + 0.01, 0.85); }
    if (hasAc && !w.plain) cooler(w, x0, x1, Y[row], Y[row + 1] - Y[row], z, s);
    return;
  }
  const f = 0.05, was = d.inside, wash = d.wash;
  d.inside = z < 0; d.wash = null;
  if (w.plain || (y0 > 8 && w.rich < 0.6)) {
    d.face(m, x0, y0, x0 + f, y1, z + 0.03); d.face(m, x1 - f, y0, x1, y1, z + 0.03);
    d.face(m, x0, y0, x1, y0 + f, z + 0.035); if (head) d.face(m, x0, y1 - f, x1, y1, z + 0.035, 0.75);
  } else {
    d.box(m, x0, y0, z, x0 + f, y1, z + 0.06, 'ntbw', m, 0.95);
    d.box(m, x1 - f, y0, z, x1, y1, z + 0.06, 'ntbe', m, 0.95);
    d.box(m, x0 + f, y0, z, x1 - f, y0 + 0.06, z + 0.06, y0 > 4 ? 'newbt' : 'newb');
    if (head) d.box(m, x0 + f, y1 - f, z, x1 - f, y1, z + 0.06, 'newt', m, 0.75);
  }
  const t = y0 > 8 ? 0.026 : 0.022, mm = w.plain ? tint(muntin, 0.9) : muntin, vent = cols >= 5 && !w.plain;
  const soft = w.rich > 0.8 && !w.plain, X = (i: number) => x0 + ((x1 - x0) * i) / cols;
  const vbar = (x: number) => (soft ? feather(d, x - t * 1.4, y0, x + t * 1.4, y1, z + 0.02, true, 0.62) : d.face(mm, x - t, y0, x + t, y1, z + 0.025));
  const hbar = (y: number) => (soft ? feather(d, x0, y - t * 1.4, x1, y + t * 1.4, z + 0.022, false, 0.62) : d.face(mm, x0, y - t, x1, y + t, z + 0.03));
  for (let i = 1; i < cols; i++) {
    const x = X(i);
    if (vent && (i === 1 || i === cols - 1)) d.face(m, x - 0.031, y0, x + 0.031, y1, z + 0.035, 0.85);
    else vbar(x);
  }
  for (let j = 1; j < rows; j++) {
    if (j === heavy[0]) {
      if (w.plain) d.face(m, x0, Y[j] - 0.034, x1, Y[j] + 0.034, z + 0.035);
      else d.box(m, x0 + f, Y[j] - 0.034, z, x1 - f, Y[j] + 0.034, z + 0.05, y0 > 4 ? 'newt' : 'newb', m, 0.92);
    } else if (heavy.includes(j)) {
      hbar(Y[j]);
      d.face(m, vent ? X(1) - 0.03 : x0 + f, Y[j] - 0.03, vent ? X(cols - 1) + 0.03 : x1 - f, Y[j] + 0.03, z + 0.04, 0.88);
    } else hbar(Y[j]);
  }
  d.inside = was; d.wash = wash;
  if (hasAc) { const a = Y[row] + (row ? 0.03 : 0.06); cooler(w, x0 + f, x1 - f, a, Math.max(0.4, Y[row + 1] - a - 0.02), z, s); }
}

function sill(w: Wall, x0: number, x1: number, y: number, z: number) {
  const d = w.d;
  w.drips.push([x0, x1, y - 0.1]);
  if (d.hi) {
    const m = block(x0, y, w.seed);
    d.box(m, x0 - 0.06, y - 0.1, z, x1 + 0.06, y, 0.05, y > 4 ? 'nt' : 'nb');
  } else if (d.mid) d.face(stone, x0 - 0.06, y - 0.12, x1 + 0.06, y, 0.1);
}

function lower(w: Wall, c: number, y: number, ww = 1.9, h = 2.2, ac = 0.4) {
  const d = w.d, x0 = c - ww / 2, x1 = c + ww / 2, z = w.z(0.22);
  w.cut([x0, y, x1, y + h]);
  if (d.hi) {
    d.reveal(brick, x0, y, x1, y + h, 0, 0.22, '', 0.55);
    if (y > 3 && y - 1.25 > BELT + 0.2 || (y > 3 && y < BELT)) w.drips.push([x0, x1, y]);
  }
  const wide = ww > 1.6;
  sash(w, x0, y, x1, y + h, z, wide ? 5 : 4, 5, { ac, heavy: wide ? [2, 4] : [2] });
}

function arched(w: Wall, c: number, y: number, r: number, ys: number, z: number, cols: number, rows: number, ac = 0, heavy?: number[]) {
  const d = w.d, s = w.id(c, y), g = lit(s), n = d.k.pick(10, 6, 4), rm: R = [c - r, y, c + r, ys + r];
  glaze(d, g, arc(c, ys, r, n), z, cellOf(s), rm, d.lo ? 1.5 : 0.85);
  sash(w, c - r, y, c + r, ys, z, cols, rows, { ac, head: false, s, ext: r, heavy });
  if (d.lo) return;
  const zz = z + (d.hi ? 0.03 : 0.05), t = d.hi ? 0.05 : 0.09, m = d.hi ? muntin : frM;
  d.face(d.hi ? fr : frM, c - r, ys - 0.04, c + r, ys + 0.04, zz + 0.012);
  if (d.hi) ring(d, fr, c, ys, r - 0.06, r, zz, zz, n);
  ring(d, m, c, ys, r * 0.6, r * 0.6 + t, zz, zz, d.hi ? 10 : 4);
  const hub = r * 0.22;
  if (d.hi) ring(d, m, c, ys, hub, hub + t, zz, zz, 5);
  for (const a of d.hi ? [0.5, 1, 1.5] : [1]) {
    const q = (Math.PI * a) / 2, cs = Math.cos(q), sn = Math.sin(q);
    spoke(d, m, [c + cs * hub, ys + sn * hub], [c + cs * r, ys + sn * r], t, zz);
  }
}

function surround(w: Wall, c: number, y: number, r: number, ys: number, dep: number, t = 0.22) {
  const d = w.d, n = d.k.pick(10, 6, 4), R1 = r + t;
  if (!d.hi) {
    const z = d.mid ? 0.03 : 0.05;
    shape(d, stone, [[c - R1, y], [c + R1, y], ...arc(c, ys, R1, n)], z);
    return;
  }
  w.cut([c - R1, y, c + R1, ys + R1]);
  const o = 0.04, h = w.rich > 0.6 ? 0.75 : 1.3;
  stack(d, c - R1, y, c - r, ys, -dep, o, h, 'ntbw', stone, 'e');
  stack(d, c + r, y, c + R1, ys, -dep, o, h, 'ntbe', stone, 'w');
  ring(d, stone, c, ys, r, R1, -dep, o, n, { sides: 'i', vary: true });
  const A = arc(c, ys, R1, n), half = n / 2;
  for (let i = 0; i < n; i++) {
    const k: P2 = [i < half ? c + R1 : c - R1, ys + R1];
    shape(d, { ...brick, tone: w.tone(k[0], ys + R1 * 0.7) }, [A[i], k, A[i + 1]], 0);
  }
}

function upper(w: Wall, c: number, ww = 2) {
  const d = w.d, y0 = BELT + 0.2, y1 = BELT + 0.3, sp = 11.15, ya = 12.6, ys = 14.6, r = ww / 2, dep = 0.2, z = w.z(dep) + (d.hi ? 0 : 0.03);
  surround(w, c, y0, r, ys, dep);
  if (d.lo) {
    const s = w.id(c, 12.7);
    glaze(d, lit(s), [[c - r, y1 + 0.15], [c + r, y1 + 0.15], ...arc(c, ys, r, 4)], z, cellOf(s), [c - r, y1, c + r, ys + r], 1.5);
    d.face(stoneD, c - r, sp, c + r, ya, z + 0.05);
    return;
  }
  sash(w, c - r, y1 + 0.15, c + r, sp, z, 5, 6, { ac: 0.5, heavy: [3, 5] });
  arched(w, c, ya, r, ys, z, 5, 4, 0.6, [2]);
  if (d.hi) {
    d.face(block(c, y0, w.seed), c - r, y0, c + r, y1 + 0.15, -0.06, [0.9, 1]);
    const m = block(c, sp, w.seed);
    d.box(m, c - r, sp, -dep, c + r, ya, -0.05, 'newts');
    d.worn(m, c - r, sp, c + r, ya - 0.08, -0.05, 0.26, w.rich > 0.6 ? 0.4 : 0.7);
    d.box(block(c, ya, w.seed), c - r, ya - 0.08, -0.05, c + r, ya, 0.02, 'newt');
  } else d.face(stoneD, c - r, sp, c + r, ya, z + 0.01);
  key(d, c, ys + r + 0.16, ys + r + 0.72, 0.24, 0.4, 0, 0.1);
}

function narrow(w: Wall, c: number, y: number, ww = 1.2, h = 2.1, keys = 3) {
  const d = w.d, x0 = c - ww / 2, x1 = c + ww / 2, z = w.z(0.18);
  if (d.lo) return;
  w.cut([x0, y, x1, y + h]);
  if (d.hi) d.reveal(brick, x0, y, x1, y + h, 0, 0.18, 'b', 0.55);
  sash(w, x0, y, x1, y + h, z, 3, 4, { ac: y > 8 ? 0.5 : 0, heavy: [2] });
  sill(w, x0, x1, y, z);
  const kz = d.hi ? 0.04 : 0.08;
  key(d, c, y + h, y + h + 0.48, 0.18, 0.3, 0, kz);
  if (keys > 1 && d.hi) for (const s of [-1, 1]) key(d, c + s * 0.42, y + h, y + h + 0.48, 0.18, 0.3, 0, kz, s * 0.24);
  w.cover.push([c - 0.8, y + h, c + 0.8, y + h + 0.5]);
}

function quoins(w: Wall) {
  const d = w.d;
  w.cover.push([0, 0, 0.6, TOP], [w.e.len - 0.6, 0, w.e.len, TOP]);
  for (const [u, s] of [[0, 1], [w.e.len, -1]]) {
    for (const [a, b] of [[BASE, BELT - 0.3], [BELT + 0.2, TOP - 0.75]]) {
      if (!d.hi) { if (d.mid) d.face(stone, Math.min(u, u + s * 0.55), a, Math.max(u, u + s * 0.55), b, 0.04); continue; }
      const n = Math.round((b - a) / 0.5), h = (b - a) / n;
      for (let i = 0; i < n; i++) {
        const y = a + i * h, l = i % 2 ? 0.42 : 0.68, x0 = Math.min(u - s * 0.03, u + s * l), x1 = Math.max(u - s * 0.03, u + s * l), m = block(u, y, w.seed);
        d.poly(m, [[x0, y, 0.03], [x1, y, 0.03], [x1, y + h - 0.02, 0.03], [x0, y + h - 0.02, 0.03]], [0.9, 0.93, 1.03, 1.0]);
        d.box(m, x0, y, 0, x1, y + h - 0.02, 0.03, 'nstb' + (s > 0 ? 'w' : 'e'));
      }
      d.face(joint, Math.min(u - s * 0.02, u + s * 0.42), a, Math.max(u - s * 0.02, u + s * 0.42), b, 0.015, 1.2);
    }
  }
}

function lengths(d: Draw, m: Fin, x0: number, x1: number, prof: P2[], len: number, flare = 0, seed = 0) {
  const xs = cuts(x0, x1, len), n = xs.length - 1;
  for (let i = 0; i < n; i++) {
    const b = block(x0 + i, prof[0][1], seed, m), fa = i === 0 ? flare : 0, fb = i === n - 1 ? flare : 0;
    for (let j = 0; j < prof.length - 1; j++) {
      const [za, ya] = prof[j], [zb, yb] = prof[j + 1], f = yb - ya < 0.01 ? 0.95 : 1, g = 0.94 + 0.1 * ih(i, j >> 2, 3);
      d.poly(b, [[xs[i] - fa * za, ya, za], [xs[i + 1] + fb * za, ya, za], [xs[i + 1] + fb * zb, yb, zb], [xs[i] - fa * zb, yb, zb]], [f * g, f, f * 1.03, f * g]);
    }
  }
}

function courses(w: Wall, doors: R[] = []) {
  const d = w.d, L = w.e.len;
  w.cover.push([0, BELT - 0.3, L, BELT + 0.2]);
  w.ledges.push([0, L, BELT - 0.3, 0.45]);
  if (d.lo) { d.face(stone, 0, BELT - 0.25, L, BELT + 0.2, 0.12); d.face(stoneD, 0, -3, L, BASE, 0.06); return; }
  if (d.hi) lengths(d, stone, 0, L, [[0, BELT - 0.3], [0.1, BELT - 0.3], [0.1, BELT - 0.18], [0.2, BELT - 0.1], [0.2, BELT + 0.16], [0.16, BELT + 0.2], [-0.2, BELT + 0.2]], w.rich > 0.6 ? 2.2 : 3.5, 1, w.seed);
  else d.box(stone, -0.15, BELT - 0.25, 0, L + 0.15, BELT + 0.2, 0.15, 'n');
  for (const [a, b] of runs(-0.06, L + 0.06, BASE - 0.1, doors)) {
    d.poly(stoneD, [[a, BASE, 0.06], [b, BASE, 0.06], [b, BASE + 0.06, 0], [a, BASE + 0.06, 0]], 1.1);
    if (!d.hi) { d.wall(stoneD, a, -3, b, BASE, 0.06); continue; }
    const lo = Math.min(d.g, BASE - 0.3) - 0.4, xs = cuts(a, b, 1.5);
    d.face(joint, a, -3, b, BASE, 0.05, 0.9);
    for (let i = 0; i < xs.length - 1; i++) d.worn(block(xs[i], 1, w.seed, stoneD), xs[i] + 0.008, lo, xs[i + 1] - 0.008, BASE, 0.06, 0.3, 0.75);
  }
}

 
function slab(d: Draw, m: Fin, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'bn') {
  if (!d.hi) return d.box(m, x0, y0, z0, x1, y1, z1, skip);
  const e = 0.012;
  d.face(m, x0, y0, x1, y1 - e, z1, [0.86, 1]);
  d.poly(m, [[x0, y1 - e, z1], [x1, y1 - e, z1], [x1, y1, z1 - e], [x0, y1, z1 - e]], 1.1);
  d.box(m, x0, y0, z0, x1, y1, z1, skip + 'st');
  d.poly(m, [[x0, y1, z1 - e], [x1, y1, z1 - e], [x1, y1, z0], [x0, y1, z0]], 1.05);
}

function stair(d: Draw, m: Fin, c: number, w: number, y: number, g: number, d0: number, run = 0.32, widen = 0, from = 99) {
  const k = d.k, rise = y - g, base = g - 1;
  if (d0 > 0) {
    const x0 = c - w / 2, x1 = c + w / 2;
    k.solid(x0, base, 0, x1, y, d0);
    if (d.hi && w > 3) {
      const xs = cuts(x0, x1, 1.2);
      d.box(m, x0, base, 0, x1, y, d0, 'bnts');
      for (let i = 0; i < xs.length - 1; i++) d.poly(tint(m, 0.95 + 0.1 * hash(c, i, 3)), [[xs[i], y, d0], [xs[i + 1], y, d0], [xs[i + 1], y, 0], [xs[i], y, 0]], [1.04, 1.04, 0.85, 0.85]);
    } else d.box(m, x0, base, 0, x1, y, d0, 'bn');
  }
  if (rise < 0.08) return d0;
  const n = Math.max(1, Math.round(rise / 0.16)), end = d0 + n * run, st = rise / n;
  k.ramp(c - w / 2, c + w / 2, d0, end + 0.3, y, g - 0.1);
  if (d.lo) { d.poly(m, [[c - w / 2, g, end], [c + w / 2, g, end], [c + w / 2, y, d0], [c - w / 2, y, d0]]); return end; }
  for (let i = 0; i < n; i++) {
    const hw = w / 2 + (i >= from ? widen : 0), x0 = c - hw, x1 = c + hw;
    const t = y - st * i, a = d0 + i * run, b = a + run, nb = i === n - 1 ? base : t - st;
    if (d.hi) {
      const e = 0.01, xs = cuts(x0, x1, i % 2 ? 1.7 : 1.25), cnt = xs.length - 1;
      for (let j = 0; j < cnt; j++) {
        const mm = tint(m, 0.93 + 0.12 * hash(c, i, j)), p = xs[j] + (j ? 0.005 : 0), q = xs[j + 1] - (j < cnt - 1 ? 0.005 : 0);
        d.poly(mm, [[p, t, b - e], [q, t, b - e], [q, t, a], [p, t, a]], [1.08, 1.08, 0.86, 0.86]);
        d.poly(mm, [[p, t - e, b], [q, t - e, b], [q, t, b - e], [p, t, b - e]], 1.12);
        d.face(mm, p, nb, q, t - e, b, [0.74, 0.96]);
        if (j) {
          d.poly(graniteD, [[p - 0.01, t, b], [p, t, b], [p, t, a], [p - 0.01, t, a]], 0.6);
          d.face(graniteD, p - 0.01, nb, p, t, b, 0.6);
        }
      }
    } else {
      d.poly(m, [[x0, t, b], [x1, t, b], [x1, t, a], [x0, t, a]], [1.05, 1.05, 0.85, 0.85]);
      d.face(m, x0, nb, x1, t - 0, b, [0.75, 0.95]);
    }
    d.poly(m, [[x0, base, a], [x0, base, b], [x0, t, b], [x0, t, a]], 0.88);
    d.poly(m, [[x1, base, b], [x1, base, a], [x1, t, a], [x1, t, b]], 0.88);
  }
  return end;
}

function handrail(d: Draw, x: number, y: number, g: number, d0: number, end: number) {
  if (d.lo) return;
  const h = 0.9, z0 = d0 - 0.3, z1 = end - 0.12, yb = g + 0.14, r = 0.021;
  if (!d.hi) { rod(d, steel, [x, y + h, d0], [x, yb + h, z1], 0.05); rod(d, steel, [x, yb, z1], [x, yb + h, z1], 0.05); return; }
  const k = d.k;
  k.tube(steel, [[x, y, z0], [x, y + h - 0.06, z0], [x, y + h - 0.015, z0 + 0.015], [x, y + h, z0 + 0.06], [x, y + h, d0], [x, yb + h, z1 - 0.06], [x, yb + h - 0.02, z1 - 0.012], [x, yb + h - 0.07, z1], [x, yb - 0.2, z1]], r, 8, false);
  k.cyl(steel, x, y, z0, 0.045, 0.012, 8);
}

function panedDoors(d: Draw, c: number, y: number) {
  const w = 0.99, h = 2.55, f = 0.06, z = 0.08, x0 = c - w, x1 = c + w, t0 = y + h + f, t1 = t0 + 0.73, F = z + 0.06;
  const bar = (a: number, b: number, p: number, q: number, e = 0.02) => d.face(leaf, a, b, p, q, z + e);
  const member = (a: number, b: number, p: number, q: number) => d.box(leaf, a, b, z, p, q, F, 'n');
  if (!d.hi) d.face(leaf, c - 1.1, y, c + 1.1, y + 3.4, z);
  for (const a of [x0, c]) {
    const l = a + w * 0.17, r = a + w * 0.83, b = y + h * 0.13, t = y + h * 0.92;
    d.pane(doorGlass, l, b, r, t, z + 0.01, 9, [x0, y, x1, t1], [0.9, 0.75]);
    if (!d.hi) continue;
    member(a, y, l, y + h); member(r, y, a + w, y + h);
    d.box(leaf, l, y, z, r, b, F, 'new'); d.box(leaf, l, t, z, r, y + h, F, 'new');
    const m = (l + r) / 2;
    bar(m - 0.02, b, m + 0.02, t, 0.035);
    for (let j = 1; j < 5; j++) { const v = b + ((t - b) * j) / 5; bar(l, v - 0.02, r, v + 0.02, 0.04); }
    const px = c + (a < c ? -0.09 : 0.09);
    d.box(pull, px - 0.035, y + 0.8, F, px + 0.035, y + 1.3, F + 0.008, 'n', pull, 0.8);
    d.k.tube(pull, [[px, y + 0.88, F], [px, y + 0.88, F + 0.06], [px, y + 1.22, F + 0.06], [px, y + 1.22, F]], 0.013, 6, false);
    const hx = a < c ? a + 0.012 : a + w - 0.012;
    for (const hy of [0.3, 1.25, 2.2]) d.k.cyl(pull, hx, y + hy, F, 0.012, 0.12, 5);
  }
  d.pane(doorGlass, x0, t0, x1, t1, z + 0.01, 9, [x0, y, x1, t1], [0.9, 0.7]);
  if (!d.hi) return;
  member(c - 1.1, y, x0, y + 3.4); member(x1, y, c + 1.1, y + 3.4);
  d.box(leaf, x0, y + h, z, x1, t0, F, 'new'); d.box(leaf, x0, t1, z, x1, y + 3.4, F, 'new');
  for (let i = 1; i < 8; i++) { const x = x0 + (2 * w * i) / 8; bar(x - 0.02, t0, x + 0.02, t1, 0.035); }
  for (let j = 1; j < 3; j++) { const v = t0 + (0.73 * j) / 3; bar(x0, v - 0.02, x1, v + 0.02, 0.04); }
  d.face(mat('plain', 0x3a3d42), c - 0.42, y + 1.62, c - 0.28, y + 1.76, z + 0.016);
  d.face(mat('plain', 0xb8b8b4), c - 0.37, y + 1.65, c - 0.33, y + 1.73, z + 0.018);
}

function pair(d: Draw, c: number, y: number, w: number, h: number, m: Mat, z = 0.08, top = 0) {
  const x0 = c - w / 2, x1 = c + w / 2, y1 = y + h + top;
  d.pane(doorGlass, x0, y, x1, y1, z, 9, [x0, y, x1, y1], [0.95, 0.8]);
  if (d.lo) return;
  for (const x of [x0 + 0.05, c, x1 - 0.05]) d.post(m, x, y, y1, z, 0.1, 0.08);
  d.bar(m, x0, x1, y + h - 0.05, z, 0.1, 0.08);
  if (top) d.bar(m, x0, x1, y1 - 0.05, z, 0.1, 0.08);
  if (!d.hi) return;
  for (const s of [-1, 1]) {
    const a = s < 0 ? x0 + 0.1 : c + 0.05, b = s < 0 ? c - 0.05 : x1 - 0.1;
    d.box(m, a, y, z, a + 0.08, y + h - 0.1, z + 0.05, 'ntbw');
    d.box(m, b - 0.08, y, z, b, y + h - 0.1, z + 0.05, 'ntbe');
    d.box(m, a + 0.08, y, z, b - 0.08, y + 0.28, z + 0.05, 'newb');
    d.box(m, a + 0.08, y + h - 0.2, z, b - 0.08, y + h - 0.1, z + 0.05, 'newt');
    d.box(pull, a + 0.08, y + 1, z + 0.05, b - 0.08, y + 1.05, z + 0.11, 'n');
  }
}

function wallLamp(d: Draw, x: number, y: number, z = 0) {
  if (!d.hi) return;
  d.box(dark, x - 0.16, y, z, x + 0.16, y + 0.2, z + 0.16, 'n');
  d.poly(lampM, [[x - 0.12, y - 0.005, z + 0.02], [x + 0.12, y - 0.005, z + 0.02], [x + 0.12, y - 0.005, z + 0.14], [x - 0.12, y - 0.005, z + 0.14]]);
  d.face(lampM, x - 0.12, y + 0.03, x + 0.12, y + 0.1, z + 0.165);
}

const pool = (d: Draw, pts: V3[], reach: number, gain: number) => { const at = pts.map((q) => d.k.world(q)); return (p: V3) => {
  let g = 0;
  for (const q of at) { const t = clamp01(1 - Math.hypot(p[0] - q[0], (p[1] - q[1]) * 0.85, p[2] - q[2]) / reach); g = Math.max(g, t * t); }
  return g * gain;
}; };

function rosette(d: Draw, x: number, y: number, r: number, z: number, petals = 8) {
  const m = block(x, y, 7);
  shape(d, stoneD, arc(x, y, r, petals, 0, (Math.PI * 2 * (petals - 1)) / petals), z + 0.008, 0.7);
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2;
    boss(d, m, x + Math.cos(a) * r * 0.58, y + Math.sin(a) * r * 0.58, r * 0.4, r * 0.26, z, r * 0.3, 5, 1, a);
  }
  boss(d, m, x, y, r * 0.3, r * 0.3, z + r * 0.1, r * 0.35, 6, 2);
}
function wreath(d: Draw, x: number, y: number, r: number, z: number) {
  const m = block(x, y, 5);
  shape(d, stoneD, arc(x, y, r * 1.15, 12, 0, (Math.PI * 22) / 12), z + 0.006, 0.72);
  garland(d, m, arc(x, y, r, 24, 0, Math.PI * 2), () => r * 0.34, z, r * 0.45, 12, 3);
  boss(d, m, x, y, r * 0.55, r * 0.55, z, r * 0.3, 8, 2);
  for (const s of [-1, 1]) garland(d, m, [[x + s * r * 0.1, y - r * 1.05], [x + s * r * 0.5, y - r * 1.3], [x + s * r * 0.95, y - r * 1.3]], (t) => r * (0.16 - 0.06 * t), z, r * 0.25, 0, 2);
}

function column(d: Draw, x: number, y: number, z: number, r: number, h: number) {
  const k = d.k, top = h - 0.14;
  slab(d, stone, x - r * 1.3, y, z - r * 1.3, x + r * 1.3, y + 0.13, z + r * 1.3);
  if (d.hi) {
    const arcO = { a0: -Math.PI * 1.2, a1: Math.PI * 0.2 }, wy = k.world([0, y, 0])[1];
    const prof: P2[] = [[r * 1.24, 0.13], [r * 1.3, 0.17], [r * 1.29, 0.21], [r * 1.2, 0.25], [r * 1.1, 0.27], [r * 1.07, 0.31], [r * 1.14, 0.34], [r * 1.13, 0.38], [r, 0.43], [r * 0.995, h * 0.3], [r * 0.97, h * 0.5], [r * 0.93, h * 0.7], [r * 0.86, top - 0.52], [r * 0.95, top - 0.49], [r * 0.95, top - 0.46], [r * 0.86, top - 0.43], [r * 0.87, top - 0.26], [r * 0.94, top - 0.23], [r * 1.08, top - 0.15], [r * 1.22, top - 0.06], [r * 1.25, top]];
    d.kit(stone, () => k.lathe(stone, x, y, z, prof, 16, arcO), (w, n) => {
      const v = w[1] - wy, a = Math.atan2(n[2], n[0]);
      const streak = 0.9 + 0.14 * noise(a * 2.2 + x, v / 1.6, 21);
      return streak * (v < 0.45 ? 0.9 : 1) * (v > top - 0.3 ? 0.86 : 1) * (Math.abs(v - (top - 0.43)) < 0.01 || Math.abs(v - 0.31) < 0.01 ? 0.78 : 1);
    });
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI * 0.95 + (i / 6) * Math.PI * 0.9, cs = Math.cos(a), sn = -Math.sin(a);
      k.face(x + cs * r * 1.1, z + sn * r * 1.1, cs, sn, () => boss(d, stone, 0, y + top - 0.13, 0.045, 0.055, 0, 0.035, 5, 1));
    }
  } else k.lathe(stone, x, y, z, [[r * 1.25, 0.12], [r, 0.4], [r * 0.86, top - 0.3], [r * 1.25, top]], 12);
  d.box(stone, x - r * 1.35, y + top, z - r * 1.35, x + r * 1.35, y + h, z + r * 1.35, 'nt');
}

function pediment(d: Draw, c: number, y: number, hw: number, rise: number, z: number) {
  const k = d.k;
  if (d.lo) {
    shape(d, stone, [[c - hw, y], [c + hw, y], [c, y + rise]], z);
    for (const s of [-1, 1]) d.to(stoneD, [[c + s * hw, y, 0], [c, y + rise, 0], [c, y + rise, z], [c + s * hw, y, z]], [s, 2, 0]);
    return;
  }
  d.kit(stoneD, () => k.extrude(stoneD, [[c - hw, y], [c + hw, y], [c, y + rise - 0.08]], 0, z - 0.12));
  const t = 0.24, zf = z + 0.14, P = (p: P2, q: number): V3 => [p[0], p[1], q];
  for (const s of [-1, 1]) {
    const A: P2 = [c + s * (hw + 0.14), y], B: P2 = [c, y + rise], C: P2 = [c, y + rise - t], D: P2 = [c + s * (hw + 0.14 - ((hw + 0.14) * t) / rise), y];
    const L = (p: P2, q: P2, u: number): P2 => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
    if (d.hi) {
      const n = 3;
      for (let i = 0; i < n; i++) {
        const m = block(c + s, i, 11), u = i / n, v = (i + 1) / n;
        const a = L(A, B, u), b = L(A, B, v), dd = L(D, C, u), cc = L(D, C, v);
        d.to(m, [P(a, zf), P(b, zf), P(L(b, cc, 0.6), zf), P(L(a, dd, 0.6), zf)], [0, 0, 1]);
        d.to(m, [P(L(a, dd, 0.6), zf), P(L(b, cc, 0.6), zf), P(cc, zf - 0.07), P(dd, zf - 0.07)], [0, -0.3, 1], 0.82);
        d.to(stoneD, [P(a, 0), P(b, 0), P(b, zf), P(a, zf)], [s, 2, 0], 0.9);
      }
      d.to(stone, [P(D, 0), P(C, 0), P(C, zf - 0.07), P(D, zf - 0.07)], [-s * 0.3, -1, 0], 0.75);
    } else {
      d.to(stone, [P(A, zf), P(B, zf), P(C, zf), P(D, zf)], [0, 0, 1]);
      d.to(stoneD, [P(A, 0), P(B, 0), P(B, zf), P(A, zf)], [s, 2, 0]);
      d.to(stone, [P(D, 0), P(C, 0), P(C, zf), P(D, zf)], [-s * 0.3, -1, 0], 0.7);
    }
  }
  if (d.hi) {
    const i = hw - 1.05, yb = y + 0.1;
    shape(d, stone, [[c - i, yb], [c + i, yb], [c, y + rise - t - 0.14]], z - 0.11, [1.0, 0.95, 0.8]);
  }
}

const ink = 0x6a5a44;
const carve = (d: Draw, text: string, x: number, y: number, w: number, h: number, z: number, stretch = 1, fg = ink, bg: number | null = stone.c, g = 0) => {
  if (d.lo) return;
  d.k.sign({ text, fg, bg, font: 'serif', glow: g }, x, y, w, h, z);
  d.k.signs[d.k.signs.length - 1].aspect = (w / h) * stretch;
};

function portal(w: Wall, c: number, dy: number, gg: number, east: boolean, link = 0) {
  const d = w.d, k = d.k, cy = dy + 4.3, D = 0.5;
  w.cover.push([c - 2.15, 0, c + 2.15, cy + 0.9]);
  if (d.hi) {
    stack(d, c - 2.15, dy, c - 1.25, cy, 0, D, 0.86, 'ntb', stone, 'e');
    stack(d, c + 1.25, dy, c + 2.15, cy, 0, D, 0.86, 'ntb', stone, 'w');
    ashlar(d, c - 1.25, dy + 3.55, c + 1.25, cy, 0, D, 1.3, 'ntew');
    d.box(stoneD, c - 1.25, dy, 0, c - 1.1, dy + 3.55, 0.3, 'ntbw');
    d.box(stoneD, c + 1.1, dy, 0, c + 1.25, dy + 3.55, 0.3, 'ntbe');
    d.box(stoneD, c - 1.1, dy + 3.4, 0, c + 1.1, dy + 3.55, 0.3, 'ntew');
    d.ease(stone, c - 1.4, dy + 3.55, c + 1.4, dy + 3.65, D, D + 0.05, 0.02, false);
  } else if (d.lo) d.box(stone, c - 2.15, dy, 0, c + 2.15, cy, D, 'ntb');
  else {
    d.box(stone, c - 2.15, dy, 0, c - 1.1, cy, D, 'ntb');
    d.box(stone, c + 1.1, dy, 0, c + 2.15, cy, D, 'ntb');
    d.box(stone, c - 1.1, dy + 3.4, 0, c + 1.1, cy, D, 'ntew');
  }
  const zf = 0.72, ze = 1.12, crown = (z: number): P2[] => [[0, cy + 0.72], [z, cy + 0.72], [z + 0.1, cy + 0.76], [z + 0.1, cy + 0.86], [z + 0.17, cy + 0.9], [z + 0.17, cy + 0.95], [0, cy + 0.95]];
  if (d.lo) d.box(stone, c - 2.3, cy, 0, c + 2.3, cy + 0.95, 1.0, 'n');
  else {
    ashlar(d, c - 2.2, cy, c + 2.2, cy + 0.72, 0, zf, 2.3, 'nt', stone, 0.12);
    for (const s of [-1, 1]) {
      const x = c + s * 1.75;
      ashlar(d, x - 0.45, cy, x + 0.45, cy + 0.72, 0, ze, 1, 'nt', stone, 0.15);
      if (d.hi) {
        d.ease(stone, x - 0.5, cy + 0.12, x + 0.5, cy + 0.2, 0, ze + 0.05, 0.02);
        wreath(d, x, cy + 0.43, 0.12, ze);
        for (let i = 0; i < 6; i++) d.box(stone, x - 0.41 + i * 0.15, cy + 0.64, ze, x - 0.34 + i * 0.15, cy + 0.72, ze + 0.07, 'nt');
        mould(d, block(x, cy, 1), x - 0.6, x + 0.6, crown(ze));
      } else d.box(stone, x - 0.6, cy + 0.72, 0, x + 0.6, cy + 0.95, ze + 0.15, 'n');
    }
    if (d.hi) {
      d.ease(stone, c - 1.3, cy + 0.12, c + 1.3, cy + 0.2, zf, zf + 0.05, 0.02, false);
      for (let i = 0; i < 17; i++) d.box(stone, c - 1.25 + i * 0.152, cy + 0.64, zf, c - 1.18 + i * 0.152, cy + 0.72, zf + 0.07, 'nt');
      mould(d, stone, c - 1.3, c + 1.3, crown(0.86), '');
    } else d.box(stone, c - 1.3, cy + 0.72, 0, c + 1.3, cy + 0.95, 1.02, 'new');
    carve(d, '   MATERIALS TESTING   ', c, cy + 0.42, 2.6, 0.44, zf + 0.015, 1.25, ink, stone.c, 0.05);
  }
  pediment(d, c, cy + 0.95, 2.3, 1.0, 0.95);
  if (d.mid) {
    for (const o of [-1.75, 1.75]) { column(d, c + o, dy + 0.3, 0.72, 0.28, 4.0); k.solid(c + o - 0.3, dy, 0, c + o + 0.3, cy, 0.9); }
    const keep = d.wash; d.wash = null;
    panedDoors(d, c, dy);
    d.wash = keep;
    if (d.hi) k.light([c, dy + 3.6, 1.4], 0xffc98a, 0.55, 8);
  } else d.face(leaf, c - 1.1, dy, c + 1.1, dy + 3.4, D + 0.08);

  const n = Math.max(1, Math.round((dy - gg) / 0.16));
  if (east) {
    const end = stair(d, granite, c, 3.4, dy, gg, 1.6);
    const keep = d.wash; d.wash = null;
    for (const s of [-1, 1]) {
      const reach = link * s > 0 ? Math.abs(link) : 4.2, x0 = Math.min(c + s * 1.7, c + s * reach), x1 = Math.max(c + s * 1.7, c + s * reach);
      const inner = c + s * 1.3, cap = dy + 0.14, foot = Math.max(gg + 0.45, dy - 0.42), top = cap - 0.13, e1 = 1.6;
      slab(d, granite, s < 0 ? x1 : inner, gg - 1, 0, s < 0 ? inner : x0, dy + 0.3, 1.2);
      slab(d, granite, x0 - 0.02, gg - 1, 0, x1 + 0.02, foot, e1 + 0.02);
      if (d.hi) {
        const seed = w.n + s;
        brickwork(d, x0, foot, x1, top, e1, seed);
        k.at(x0, 0, 0, -Math.PI / 2, () => brickwork(d, 0, foot, e1, top, 0, seed + 3));
        k.at(x1, 0, e1, Math.PI / 2, () => brickwork(d, 0, foot, e1, top, 0, seed + 5));
      } else d.box(brick, x0, foot, 0, x1, top, e1, 'bnt');
      slab(d, granite, x0 - 0.04, top, 0, x1 + 0.04, cap, e1 + 0.04, 'n');
      k.solid(x0, gg - 1, 0, x1, cap, e1);
    }
    d.wash = keep;
    handrail(d, c, dy, gg, 1.6, end);
  } else {
    const from = Math.max(1, n - 2), d0 = 1.2;
    const end = stair(d, granite, c, 2.6, dy, gg, d0, 0.32, 0.95, from);
    for (const s of [-1, 1]) {
      const x0 = Math.min(c + s * 1.3, c + s * 2.2), x1 = x0 + 0.9;
      slab(d, granite, x0, gg - 1, 0, x1, dy + 0.3, d0 + from * 0.32);
      if (s > 0 && d.hi) carve(d, '1928', (x0 + x1) / 2, dy - 0.02, 0.7, 0.3, d0 + from * 0.32 + 0.01, 1, 0x6c6e70, null);
    }
    handrail(d, c, dy, gg, d0 + 0.05, end);
  }
}

function swag(d: Draw, c: number, y: number) {
  if (!d.hi) { d.face(stone, c - 0.45, y - 0.3, c + 0.45, y + 0.3, 0.06); return; }
  const m = block(c, y, 4), hw = 0.42;
  const path: P2[] = Array.from({ length: 17 }, (_, i) => { const t = i / 16; return [c + (t - 0.5) * 2 * hw, y + 0.26 - Math.sin(t * Math.PI) * 0.36]; });
  garland(d, m, path, (t) => 0.05 + 0.07 * Math.sin(t * Math.PI), 0.01, 0.12, 8);
  for (const s of [-1, 1]) {
    const x = c + s * hw;
    garland(d, m, Array.from({ length: 11 }, (_, i): P2 => [x + s * 0.02 * (i / 10), y + 0.26 - i * 0.068]), (t) => 0.075 - 0.03 * t, 0.01, 0.1, 5);
    boss(d, m, x, y + 0.28, 0.11, 0.11, 0.04, 0.1, 8, 2);
  }
  rosette(d, c, y + 0.2, 0.15, 0.0, 6);
}

function cartouche(d: Draw, c: number, y: number, s = 1) {
  if (d.lo) return;
  const oval = (r: number, n: number): P2[] => arc(c, y, r * s, n, 0, (Math.PI * 2 * n) / (n + 1), r * s * 1.3);
  if (!d.hi) { shape(d, stone, oval(0.5, 7), 0.08); return; }
  const m = block(c, y, 8), P = (x: number, v: number): P2 => [c + x * s, y + v * s];
  boss(d, stoneD, c, y, 0.5 * s, 0.64 * s, 0, 0.08, 12, 1);
  boss(d, m, c, y, 0.3 * s, 0.4 * s, 0.06, 0.1, 12, 2);
  garland(d, m, arc(c, y, 0.33 * s, 16, 0, Math.PI * 2, 0.43 * s), () => 0.045 * s, 0.07, 0.1, 0, 2);
  for (const q of [-1, 1]) {
    const sc: P2[] = Array.from({ length: 11 }, (_, i) => { const t = i / 10, a = -1.9 + t * 3.8; return P(q * (0.3 + 0.2 * Math.cos(a)), 0.42 * Math.sin(a)); });
    garland(d, m, sc, (t) => (0.05 + 0.035 * Math.sin(t * Math.PI)) * s, 0.03, 0.1, 5, 2);
    boss(d, m, c + q * 0.3 * s, y + 0.5 * s, 0.1 * s, 0.1 * s, 0.04, 0.1, 6, 1);
    boss(d, m, c + q * 0.28 * s, y - 0.5 * s, 0.09 * s, 0.09 * s, 0.04, 0.09, 6, 1);
  }
  for (let i = -1; i <= 1; i++) boss(d, m, c + i * 0.12 * s, y + (0.66 - Math.abs(i) * 0.05) * s, 0.08 * s, 0.14 * s, 0.03, 0.1, 6, 1, -i * 0.5);
  boss(d, m, c, y - 0.68 * s, 0.12 * s, 0.16 * s, 0.02, 0.1, 6, 1);
}

function attic(d: Draw, c: number, half: number) {
  const k = d.k, A0 = TOP + 0.1, hw = half - 0.2, zf = 0.1;
  const rise = (x: number) => A0 + 0.85 + 0.6 * clamp01(1 - (Math.abs(x) - 0.8) / 4.2) ** 1.3;
  if (d.lo) { d.box(stone, c - hw, TOP - 0.3, -0.5, c + hw, A0 + 1.0, zf, 'b'); return; }
  const xs = [-hw, -5, -4, -3, -2.2, -1.5, -0.8, 0.8, 1.5, 2.2, 3, 4, 5, hw];
  for (let i = 0; i < xs.length - 1; i++) {
    const a = c + xs[i], b = c + xs[i + 1], ya = rise(xs[i]), yb = rise(xs[i + 1]), m = d.hi ? block(c, i, 13) : stone;
    d.poly(m, [[a, TOP - 0.3, zf], [b, TOP - 0.3, zf], [b, yb, zf], [a, ya, zf]], [0.9, 0.92, 1.0, 0.96]);
    d.poly(stoneD, [[b, TOP - 0.3, -0.5], [a, TOP - 0.3, -0.5], [a, ya, -0.5], [b, yb, -0.5]]);
    const t = 0.18, o = zf, cm = stone;
    d.poly(cm, [[a, ya, o], [b, yb, o], [b, yb + t, o], [a, ya + t, o]], [0.8, 0.8, 1.08, 1.08]);
    d.poly(cm, [[a, ya + t, o], [b, yb + t, o], [b, yb + t, -0.5], [a, ya + t, -0.5]], 0.95, undefined, undefined, [0, 0, 1.5]);
    d.poly(stoneD, [[b, yb, -0.5], [a, ya, -0.5], [a, ya + t, -0.5], [b, yb + t, -0.5]]);
  }
  for (const s of [-1, 1]) d.to(stone, [[c + s * hw, TOP - 0.3, -0.5], [c + s * hw, TOP - 0.3, zf], [c + s * hw, rise(hw) + 0.18, zf], [c + s * hw, rise(hw) + 0.18, -0.5]], [s, 0, 0], 0.9);
  const y = rise(0) + 0.1, n = d.hi ? 10 : 5;
  const out: P2[] = [[c + 1.3, y - 0.3], [c + 1.3, y + 0.15], [c + 0.95, y + 0.3], [c + 0.7, y + 0.6], ...arc(c, y + 0.85, 0.6, n, 0, Math.PI, 0.7), [c - 0.7, y + 0.6], [c - 0.95, y + 0.3], [c - 1.3, y + 0.15], [c - 1.3, y - 0.3]];
  d.kit(stone, () => k.extrude(stone, out, -0.45, 0.2, [], true));
  d.poly(stone, [[c - 1.3, y - 0.6, zf], [c + 1.3, y - 0.6, zf], [c + 1.3, y - 0.3, 0.2], [c - 1.3, y - 0.3, 0.2]], 0.97, undefined, undefined, [0, 0.33, 0]);
  for (const s of [-1, 1]) d.to(stone, [[c + s * 1.3, y - 0.6, zf], [c + s * 1.3, y - 0.3, 0.2], [c + s * 1.3, y - 0.3, zf]], [s, 0, 0], 0.9);
  if (!d.hi) return;
  k.at(0, 0, 0.2, 0, () => cartouche(d, c, y + 0.72, 0.9));
  for (const s of [-1, 1]) {
    garland(d, stone, [[c + s * 0.55, y + 0.8], [c + s * 0.75, y + 0.5], [c + s * 1.0, y + 0.3], [c + s * 1.25, y + 0.2]], (t) => 0.11 - 0.03 * t, 0.18, 0.12, 0);
    boss(d, stone, c + s * 1.2, y + 0.2, 0.16, 0.16, 0.2, 0.14, 8, 2);
  }
}

function front(d: Draw, s: Site, e: Edge, east: boolean) {
  const k = d.k, c = e.u(e.a[0], CZ), half = 6.6, gg = groundAt(s, e, c, 6), dy = Math.max(gg + 0.9, FLOOR);
  const side = s.doors.find((q) => Math.abs((q.raw ?? q.at)[0] - e.a[0]) < 3 && Math.abs((q.raw ?? q.at)[1] - CZ) > 5 && Math.abs((q.raw ?? q.at)[1] - CZ) < 28);
  const su = side ? e.u(...(side.raw ?? side.at)) : -99;
  const w = new Wall(d, e, false, east ? 1 : 0.5), doors: R[] = [[c - (east ? 1.7 : 1.3), -3, c + (east ? 1.7 : 1.3), 5]];
  let link = 0;
  onWall(d, s, e, () => {
    quoins(w);
    for (const q of [-1, 1]) {
      const len = (q < 0 ? c : e.len - c) - half - 1.2, p = len / 5;
      for (let i = 0; i < 5; i++) {
        const u = c + q * (half + p * (i + 0.5));
        upper(w, u);
        lower(w, u, 4.9);
        if (Math.abs(u - su) > p / 2) { lower(w, u, 1); continue; }
        const gy = groundAt(s, e, u), sy = !east ? gy + 0.5 : s.surveyed ? ACCESS : groundAt(s, e, u, 0.5);
        const hw = east ? 0.8 : 0.75, x0 = u - hw, x1 = u + hw, y1 = east ? Math.max(sy + 2.6, 3.2) : sy + 2.6, z = d.hi ? -0.2 : 0.08;
        doors.push([x0, -3, x1, 4]);
        w.cut([x0, sy, x1, y1]);
        if (d.hi) { d.reveal(brick, x0, sy, x1, y1, 0, 0.2, 'b', 0.55); d.box(granite, x0, sy - 0.3, -0.2, x1, sy, 0, 'nsewb'); }
        d.face(leaf, x0, sy, x1, y1, z, [0.9, 0.8]);
        if (d.mid) {
          const lx = x0 + (east ? 1.12 : 1.08), ly = sy + (east ? 2.35 : 2.2);
          d.pane(doorGlass, x0 + 0.2, sy + 0.35, lx - 0.18, ly - 0.18, z + 0.01, 9, [x0, sy, x1, y1], [0.8, 0.65]);
          d.pane(doorGlass, lx + 0.06, sy + 0.3, x1 - 0.08, ly - 0.06, z + 0.01, 9, [x0, sy, x1, y1], [0.8, 0.65]);
          d.pane(doorGlass, x0 + 0.08, ly + 0.06, x1 - 0.08, y1 - 0.08, z + 0.01, 9, [x0, sy, x1, y1], [0.8, 0.65]);
          if (d.hi) {
            d.box(pull, lx - 0.13, sy + 0.9, z, lx - 0.09, sy + 1.3, z + 0.06, 'n');
            k.light([u, y1 + 0.2, 1.0], 0xffc98a, 0.45, 6);
          }
        }
        if (east) {
          link = u - c - q * (hw + 0.12);
          d.face(stoneD, x0, sy - 1, x1, sy, 0, 0.8);
          if (d.mid) for (const [x, o] of [[x0, 1], [x1, -1]]) d.to(stoneD, [[x, -3, 0], [x, -3, 0.06], [x, BASE, 0.06], [x, BASE + 0.06, 0]], [o, 0, 0], 0.9);
          const rx = u + q * (hw + 0.25), ga = groundAt(s, e, rx, 0.3), gb = groundAt(s, e, rx, 1.8);
          rail(d, [rx, ga, 0.3], [rx, gb, 1.8], 0.9, iron, 0);
          continue;
        }
        link = u - c - q * 1.1;
        const end = stair(d, granite, u, 2.2, sy, gy, 1.2);
        rail(d, [u + 1, sy, 0.3], [u + 1, sy, 1.2]); rail(d, [u + 1, sy, 1.2], [u + 1, gy + 0.12, end - 0.15]);
      }
    }
    courses(w, doors);

    const E0 = 15.3;
    ashlar(d, c - half, E0, c + half, TOP - 0.75, 0, 0.2, 1.65, 'nt', stone, 0.22);
    w.cover.push([c - half, E0, c + half, TOP]);
    w.ledges.push([c - half, c + half, E0, 0.4]);
    for (const o of [-6, -2.5, 2.5, 6]) {
      const x = c + o;
      w.cover.push([x - 0.45, BELT, x + 0.45, E0]);
      stack(d, x - 0.45, BELT + 0.2, x + 0.45, E0, 0, 0.16, 0.8);
      if (d.mid) {
        d.out(stone, x - 0.58, E0 - 0.2, x + 0.58, E0, 0, 0.28, 'nt');
        d.out(stone, x - 0.55, BELT + 0.2, x + 0.55, BELT + 0.5, 0, 0.26, 'nb');
      }
      if (d.hi) {
        mould(d, stone, x - 0.47, x + 0.47, [[0, E0 - 0.38], [0.17, E0 - 0.38], [0.2, E0 - 0.3], [0.25, E0 - 0.24], [0.26, E0 - 0.2]], 'lr');
        d.box(stone, x - 0.48, E0 - 0.64, 0, x + 0.48, E0 - 0.57, 0.2, 'n', stone, 0.95);
        mould(d, stone, x - 0.48, x + 0.48, [[0, BELT + 0.5], [0.24, BELT + 0.5], [0.24, BELT + 0.56], [0.2, BELT + 0.6], [0.21, BELT + 0.64], [0.16, BELT + 0.7]], 'lr');
        rosette(d, x, E0 + 0.68, 0.24, 0.2);
      }
    }
    attic(d, c, half);
    if (d.mid) {
      const z = w.z(0.2) + (d.hi ? 0 : 0.03);
      surround(w, c, 10.5, 1.2, 13.7, 0.2, 0.24);
      arched(w, c, 10.5, 1.2, 13.7, z, 5, 7, 0, [2, 4, 6]);
      key(d, c, 14.98, 15.3, 0.26, 0.4, 0, 0.14);
      w.cover.push([c - 1.65, BELT + 0.2, c + 1.65, 10.5]);
      d.out(stone, c - 1.65, BELT + 0.2, c + 1.65, 10.36, 0, 0.1, 'ntb');
      if (d.hi) {
        mould(d, stone, c - 1.75, c + 1.75, [[-0.2, 10.3], [0.14, 10.3], [0.2, 10.38], [0.24, 10.42], [0.24, 10.5], [-0.2, 10.5]]);
        d.ease(stone, c - 1.7, BELT + 0.2, c + 1.7, BELT + 0.5, 0, 0.14, 0.02);
      }
      carve(d, '  ARTHUR NEWELL  \nT A L B O T\nLABORATORY', c, 9.4, 3.2, 1.7, 0.115, 1.35, 0x5a4a36);
      for (const o of [-4.25, 4.25]) {
        const x = c + o;
        narrow(w, x, 8.6, 1.1, 1.9, 1); narrow(w, x, 12.3, 1.1, 2); narrow(w, x, 5.2, 1.1, 1.8);
        swag(d, x, 11.55);
        const gz = w.z(0.18) + (d.hi ? 0 : 0.03);
        if (d.hi) {
          w.cut([x - 0.95, 1, x + 0.95, 3.4]);
          stack(d, x - 0.95, 1, x - 0.7, 3.15, -0.18, 0.04, 0.7, 'ntbw', stone, 'e');
          stack(d, x + 0.7, 1, x + 0.95, 3.15, -0.18, 0.04, 0.7, 'ntbe', stone, 'w');
          ashlar(d, x - 0.95, 3.15, x + 0.95, 3.4, -0.18, 0.04, 2, 'nt');
          d.box(stoneD, x - 0.7, 1, -0.18, x + 0.7, 1.15, 0.04, 'newb');
        } else d.face(stone, x - 0.95, 1, x + 0.95, 3.4, 0.03);
        sash(w, x - 0.7, 1.15, x + 0.7, 3.15, gz, 3, 4);
      }
    } else {
      d.face(stone, c - 1.5, BELT + 0.2, c + 1.5, 15, 0.05); d.pane(lit(w.seed), c - 1.2, 10.5, c + 1.2, 14.6, 0.1, 9, undefined, 1.5);
    }
    const light = d.hi ? pool(d, [[c, dy + 3.6, 0.8]], 4.2, 0.5) : null;
    d.wash = light;
    portal(w, c, dy, gg, east, link);
    lay(w);
    d.wash = null;
  });
}

function onWall(d: Draw, s: Site, e: Edge, fn: () => void) {
  d.g = groundAt(s, e, e.len / 2, 1.5); d.onWall = true;
  d.k.on(e, fn);
  d.onWall = false; d.g = 0;
}
function lay(w: Wall, top = TOP - 0.75) {
  if (w.d.hi) { w.ledges.push([0, w.e.len, top, 0.6]); masonry(w, [0, BASE, w.e.len, top]); }
  else w.d.wall(brick, 0, -3, w.e.len, top);
}

function wingEnd(d: Draw, s: Site, e: Edge, rich: number) {
  const w = new Wall(d, e, false, rich), k = d.k, c = e.len / 2, L = e.len;
  onWall(d, s, e, () => {
    quoins(w);
    courses(w);
    upper(w, c, 1.9);
    lower(w, c, 4.9, 1.8); lower(w, c, 1, 1.8);
    if (d.mid) for (const o of [-4.3, 4.3]) for (const y of [1, 4.9, 8.7, 12.8]) lower(w, c + o, y, 1.5, 2, 0.35);
    lay(w);
    const y0 = TOP - 0.75, rise = 1.5, a = 0.9, b = 5.6;
    const prof: P2[] = [[0, y0], [a, y0], [b, y0 + rise], [L - b, y0 + rise], [L - a, y0], [L, y0]];
    const out: P2[] = [[a, y0], [L - a, y0], [L - b, y0 + rise], [b, y0 + rise]];
    if (d.lo) shape(d, brick, out, 0);
    else if (!d.hi) k.extrude(brick, out, -0.45, 0, [], true);
    else {
      const xs = [a, a + 2.4, b, c, L - b, L - a - 2.4, L - a];
      const top = (x: number) => y0 + rise * clamp01(Math.min(x - a, L - a - x) / (b - a));
      d.mesh(brick, xs.length - 1, 1, (i, j) => { const x = xs[i], y = j ? top(x) : y0; return { p: [x, y, 0], n: UPZ, uv: [x * BU, y * BV], c: mixc(BRICK, w.tone(x, y + 1, [])) }; });
      d.to(brick, out.map(([x, y]): V3 => [x, y, -0.45]), [0, 0, -1], 0.85);
    }
    for (let i = 0; i < prof.length - 1; i++) cornice(d, prof[i], prof[i + 1], i === 0 ? 1 : 0, i === prof.length - 2 ? 1 : 0, 3);
    cartouche(d, c, 17.1, 1.0);
    if (d.hi && e.side === 'S') wallLamp(d, c, 7.3);
    if (d.hi && e.side === 'S' && e.a[0] === EI) {
      const x = c + 1.45;
      k.tube(pipe, [[c + 1.2, 10.85, 0.08], [x - 0.08, 10.85, 0.08], [x, 10.77, 0.08], [x, 8.6, 0.08], [x, 8.3, 0.28], [x, 7.6, 0.28], [x, 7.3, 0.08], [x, 0.2, 0.08]], 0.045, 6, false);
      for (const y of [2, 4.5, 6.5, 9.8]) d.box(iron, x - 0.06, y, 0, x + 0.06, y + 0.05, 0.135, 'n');
    }
  });
}

function cornice(d: Draw, a: P2, b: P2, ea: number, eb: number, len = 0) {
  const prof: P2[] = d.hi
    ? [[0, 0], [0.12, 0], [0.12, 0.2], [0.22, 0.3], [0.42, 0.42], [0.42, 0.62], [0.5, 0.7], [0.5, 0.85], [-0.45, 0.85]]
    : d.mid ? [[0, 0], [0.15, 0.1], [0.45, 0.4], [0.45, 0.85], [-0.45, 0.85]] : [[0.4, 0], [0.4, 0.85], [-0.45, 0.85]];
  const P = (p: P2, q: P2, ext: number): V3 => [p[0] + ext * q[0], p[1] + q[1], q[0]];
  const n = d.hi && len ? Math.max(1, Math.round((b[0] - a[0]) / len)) : 1;
  const at = (i: number): P2 => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n];
  for (let j = 0; j < n; j++) {
    const p = at(j), q = at(j + 1), m = n > 1 ? block(p[0], d.k.world([0, 0, 0])[2] + p[1], 17) : stone, g = 0.92 + 0.1 * ih(j, Math.round(a[0]), 2);
    for (let i = 0; i < prof.length - 1; i++) {
      const A = prof[i], B = prof[i + 1], fa = j ? 0 : -ea, fb = j < n - 1 ? 0 : eb, f = B[1] - A[1] < 0.01 ? 0.9 : 1;
      d.poly(m, [P(p, A, fa), P(q, A, fb), P(q, B, fb), P(p, B, fa)], n > 1 ? [f * g, f, f * 1.03, f * g] : f);
    }
  }
  const ia = a[0] + 0.45 * ea, ib = b[0] - 0.45 * eb;
  d.poly(brick, [[ib, DECK, -0.45], [ia, DECK, -0.45], [ia, a[1] + 0.85, -0.45], [ib, b[1] + 0.85, -0.45]], 0.85);
  if (d.hi && !len && a[1] === b[1]) d.under(brick, a[0], b[0], a[1], 0.5, 0, 0.68);
}

class Cuts {
  list: { a: XZ; b: XZ; y0: number; y1: number; nx: number; nz: number }[] = [];
  add(e: Edge, [x0, y0, x1, y1]: R) { this.list.push({ a: e.at(x0), b: e.at(x1), y0, y1, nx: e.nx, nz: e.nz }); }
  on(e: Edge): R[] {
    return this.list.filter((h) => h.nx * e.nx + h.nz * e.nz > 0.999 && Math.abs((h.a[0] - e.a[0]) * e.nx + (h.a[1] - e.a[1]) * e.nz) < 0.01)
      .map((h): R => [e.u(h.a[0], h.a[1]), h.y0, e.u(h.b[0], h.b[1]), h.y1]).filter((h) => h[2] > 0 && h[0] < e.len);
  }
  lay(d: Draw, s: Site, m: Fin, e: Edge, top: number) {
    const holes = d.hi ? this.on(e) : [];
    if (!holes.length) return d.kit(m, (k) => k.wall(m, e, -3, top));
    onWall(d, s, e, () => {
      const shade = (y: number) => (m === brick ? 0.82 + 0.2 * clamp01((y - Math.max(d.g, 0)) / 3) : 1);
      for (const [a, p, b, q] of d.pieces([0, -3, e.len, top], holes)) {
        const ym = Math.max(d.g, 0) + 3;
        if (p < ym - 0.1 && q > ym + 0.1) { d.face(m, a, p, b, ym, 0, [shade(p), shade(ym)]); d.face(m, a, ym, b, q, 0, [shade(ym), q > TOP - 1 ? 0.9 : shade(q)]); }
        else d.face(m, a, p, b, q, 0, [shade(p), q > TOP - 1 ? 0.9 : shade(q)]);
      }
      if (m !== brick || top < 10) d.face(dark, 0.3, -3, e.len - 0.3, top, -0.5);
    });
  }
}

function grid(d: Draw, s: Site, cut: Cuts, e: Edge, y0: number, y1: number, o: { w: number; h: number; bay: number; storey: number; cols: number; rows: number; trim: boolean }) {
  const k = d.k;
  if (d.lo) { k.facade(e, y0, y1, { w: o.w, h: o.h, bay: o.bay, storey: o.storey, glass }); return; }
  const span = e.len - 2.4, n = Math.max(1, Math.round(span / o.bay)), bw = span / n, nf = Math.max(1, Math.round((y1 - y0) / o.storey)), sh = (y1 - y0) / nf;
  const w = new Wall(d, e, true, 0.3);
  onWall(d, s, e, () => {
    for (let f = 0; f < nf; f++) for (let i = 0; i < n; i++) {
      const c = 1.2 + bw * (i + 0.5), y = y0 + f * sh + (sh - o.h) * 0.45, x0 = c - o.w / 2, x1 = c + o.w / 2;
      const z = w.z(0.2);
      if (d.hi) { cut.add(e, [x0, y, x1, y + o.h]); d.reveal(brick, x0, y, x1, y + o.h, 0, 0.2, o.trim ? 'b' : '', 0.55); }
      sash(w, x0, y, x1, y + o.h, z, o.cols, o.rows, { ac: 0.2 });
      if (o.trim) { if (d.hi) d.box(stoneD, x0 - 0.06, y - 0.1, z, x1 + 0.06, y, 0.05, 'nt'); else d.face(stoneD, x0 - 0.06, y - 0.1, x1 + 0.06, y, 0.1); }
    }
  });
}

function court(d: Draw, s: Site, cut: Cuts, e: Edge) {
  const w = new Wall(d, e, true, 0.3), r = 1.0, y = 12.6, ys = 14.4;
  onWall(d, s, e, () => {
    d.out(stone, 0, BELT - 0.25, e.len, BELT + 0.2, 0, 0.15, 'n');
    for (const c of [4.4, 9.6]) {
      const z = w.z(0.2);
      if (d.hi) { cut.add(e, [c - r, 8.8, c + r, 11.0]); d.reveal(brick, c - r, 8.8, c + r, 11.0, 0, 0.2, '', 0.55); }
      sash(w, c - r, 8.8, c + r, 11.0, z, 5, 5, { ac: 0.3 });
      if (d.hi) {
        cut.add(e, [c - r, y, c + r, ys + r]);
        d.reveal(brick, c - r, y, c + r, ys, 0, 0.2, 't', 0.55);
        const A = arc(c, ys, r, 10);
        for (let i = 0; i < 10; i++) {
          shape(d, brick, [A[i], [i < 5 ? c + r : c - r, ys + r], A[i + 1]], 0, 0.9);
          d.poly(brick, [[A[i][0], A[i][1], z], [A[i + 1][0], A[i + 1][1], z], [A[i + 1][0], A[i + 1][1], 0], [A[i][0], A[i][1], 0]], 0.55);
        }
      }
      arched(w, c, y, r, ys, z, 5, 4);
    }
  });
}

const louver = mat('plain', 0x55585a, { r: 0.7 });
function vent(d: Draw, x0: number, y0: number, x1: number, y1: number, z: number, m: Mat = unit, step = 0.12) {
  d.face(louver, x0, y0, x1, y1, z + 0.01);
  if (!d.hi) return;
  const n = Math.max(2, Math.round((y1 - y0) / step)), h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) { const y = y0 + i * h; d.poly(m, [[x0, y + h * 0.1, z + 0.04], [x1, y + h * 0.1, z + 0.04], [x1, y + h * 0.85, z + 0.015], [x0, y + h * 0.85, z + 0.015]], 0.9); }
}

function plant(d: Draw, x: number, y: number, z: number, w = 3, dp = 2, h = 1.6) {
  if (d.lo) return;
  const k = d.k, hw = w / 2, hd = dp / 2, y0 = y + 0.25;
  d.box(unit, x - hw, d.hi ? y0 : y, z - hd, x + hw, y + h, z + hd);
  if (!d.hi) return;
  d.box(louver, x - hw + 0.1, y, z - hd + 0.1, x + hw - 0.1, y0, z + hd - 0.1, 'bt');
  d.box(unit, x - hw - 0.04, y + h - 0.06, z - hd - 0.04, x + hw + 0.04, y + h + 0.02, z + hd + 0.04, '', unit, 1.08);
  const H = h - 0.25;
  for (const [px, pz, nx, nz, L] of [[x, z + hd, 0, 1, hw], [x, z - hd, 0, -1, hw], [x + hw, z, 1, 0, hd], [x - hw, z, -1, 0, hd]]) k.face(px, pz, nx, nz, () => {
    vent(d, -L + 0.15, y0 + 0.2, nz ? L * 0.25 : L - 0.15, y0 + H - 0.2, 0, unit, 0.16);
    if (nz) {
      d.face(unit, L * 0.35, y0 + 0.15, L - 0.15, y0 + H - 0.15, 0.01, [0.85, 0.95]);
      d.face(dark, L * 0.4, y0 + H * 0.5, L * 0.4 + 0.04, y0 + H * 0.5 + 0.12, 0.02);
    }
  });
  const r = Math.min(dp * 0.34, w * 0.2), fans = y < 10 && w > 2.6 ? 2 : 1;
  for (let i = 0; i < fans; i++) {
    const fx = x + (fans > 1 ? (i - 0.5) * w * 0.46 : 0);
    k.cyl(unit, fx, y + h + 0.02, z, r, 0.14, 10);
    k.cap(louver, arc(fx, z, r * 0.88, 9, 0, (Math.PI * 18) / 10), y + h + 0.17);
    d.box(unit, fx - r * 0.9, y + h + 0.17, z - 0.02, fx + r * 0.9, y + h + 0.19, z + 0.02, 'b');
    d.box(unit, fx - 0.02, y + h + 0.17, z - r * 0.9, fx + 0.02, y + h + 0.19, z + r * 0.9, 'b');
  }
  const duct = mat('metal', 0xa8aaa8, { r: 0.5, m: 0.4 });
  d.box(duct, x + hw, y0 + 0.3, z - 0.4, x + hw + 1.4, y0 + 0.9, z + 0.4, 'w');
  d.box(duct, x + hw + 0.8, y, z - 0.4, x + hw + 1.4, y0 + 0.3, z + 0.4, 'bt');
}
function annexRamp(d: Draw, s: Site) {
  const k = d.k;
  const cuts: [XZ, XZ][] = [[[-69.4, -455.8], [-71.9, -452.9]], [[-68.3, -454.4], [-70.5, -451.6]], [[-67, -453.2], [-69, -450.7]], [[-65.6, -452.1], [-67.1, -449.8]], [[-63.95, -451.2], [-65.2, -448.95]]];
  const mid = cuts.map(([l, r]): XZ => [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2]), last = cuts.length - 1;
  const foot = Math.min(0, Math.max(...cuts[last].map((q) => s.ground(...q))) + 0.13), run = [0];
  for (let i = 1; i <= last; i++) run.push(run[i - 1] + Math.hypot(mid[i][0] - mid[i - 1][0], mid[i][1] - mid[i - 1][1]));
  const edge = cuts.map((q, i) => q.map(([x, z]): V3 => [x, (foot * run[i]) / run[last], z]));
  const xz = (p: V3): XZ => [p[0], p[2]], down = (p: V3): V3 => [p[0], -3, p[2]];
  const [l0, r0] = edge[0], landing: XZ[] = [[-74.2, ZS - 0.1], [-71.6, ZS - 0.1], xz(l0), xz(r0), [-74.2, -454.6]];
  k.prism(M.concrete, landing, -3, 0);
  k.solidPrism(landing, -3, 0);
  const span = (a: V3[], b: V3[]) => {
    k.solidQuad(a[0], a[1], b[1], b[0]);
    k.polyTo(M.concrete, [a[0], a[1], b[1], b[0]], [0, 1, 0]);
    for (const i of [0, 1]) k.polyTo(M.concrete, [down(a[i]), down(b[i]), b[i], a[i]], [a[i][0] - a[1 - i][0], 0, a[i][2] - a[1 - i][2]]);
  };
  for (let i = 1; i <= last; i++) span(edge[i - 1], edge[i]);
  const end = edge[last], toe = (p: V3): V3 => { const x = p[0] + 0.87, z = p[2] + 0.49; return [x, Math.min(p[1], s.ground(x, z)) - 0.05, z]; };
  span(end, [toe(end[0]), toe(end[1])]);
  if (k.lo) return;
  const inset = (i: number, j: number): V3 => { const p = edge[i][j], q = edge[i][1 - j], t = 0.1 / Math.hypot(q[0] - p[0], q[2] - p[2]); return [p[0] + (q[0] - p[0]) * t, p[1], p[2] + (q[2] - p[2]) * t]; };
  rail(d, [-71.65, 0, ZS + 0.1], inset(0, 0), 0.9, steel, 3);
  for (const p of [[-71.65, 0, ZS + 0.1], inset(0, 1)] as V3[]) if (d.hi) tube(d, steel, [p, [p[0], p[1] + 0.9, p[2]]], 0.02, 5);
  for (let i = 1; i <= last; i++) for (const j of [0, 1]) rail(d, inset(i - 1, j), inset(i, j), 0.9, steel, 3);
}

const FW = 0.93, FH = 2.7;
function fins(d: Draw, x0: number, y: number, n: number, seed: number) {
  const x1 = x0 + n * FW, h = FH;
  const z = d.hi ? -0.16 : d.lo ? 0.1 : 0.06;
  d.pane(lit(seed, 0.6, mod), x0, y, x1, y + h, z, cellOf(seed), undefined, [1, 0.8]);
  if (d.lo) return;
  if (d.hi) d.reveal(brickN, x0, y, x1, y + h, 0, 0.16, '', 0.55);
  for (let i = 0; i <= n; i++) d.box(fin, x0 + i * FW - 0.04, y - 0.05, Math.min(0, z), x0 + i * FW + 0.04, y + h + 0.05, 0.4, d.hi ? 'n' : 'nb');
  if (d.hi) { d.bar(fin, x0, x1, y + 0.05, z, 0.1, 0.1); d.bar(fin, x0, x1, y + h - 0.05, z, 0.1, 0.1); }
}

function picket(d: Draw, m: Mat, a: V3, b: V3, o: V3) {
  const p: V3[] = [[a[0] - o[0], a[1] - o[1], a[2] - o[2]], [a[0] + o[0], a[1] + o[1], a[2] + o[2]], [b[0] + o[0], b[1] + o[1], b[2] + o[2]], [b[0] - o[0], b[1] - o[1], b[2] - o[2]]];
  d.poly(m, p); d.poly(m, [...p].reverse());
}

function towerStair(d: Draw, t: XZ[]) {
  const e = new Edge(t[0], t[1]);
  const body = mat('plain', 0xc6c5c0, { r: 0.6, glow: 0.3 }), soffit = mat('plain', 0xaeaeaa, { r: 0.8, glow: 0.24 });
  const tread = mat('plain', 0x9a9c9c, { r: 0.7, glow: 0.16 }), guard = mat('plain', 0x5f656b, { r: 0.45, m: 0.4, glow: 0.08 });
  d.k.on(e, () => {
    const X0 = 0.2, X1 = 3.92, xa = 0.95, xb = 3.2, Z0 = 1.7, ZM = 2.88, Z1 = 4.08, rise = 1.8, th = 0.24, n = 10;
    const up = (p: V3, h: number): V3 => [p[0], p[1] + h, p[2]];
    const guardRun = (a: V3, b: V3, along: 'x' | 'z', gap = 0.15) => {
      const o: V3 = along === 'z' ? [0, 0, 0.013] : [0.013, 0, 0];
      if (d.hi) rod(d, guard, up(a, 1.0), up(b, 1.0), 0.045); else picket(d, guard, up(a, 1.0), up(b, 1.0), [0, 0.035, 0]);
      const L = Math.hypot(b[0] - a[0], b[2] - a[2]), cnt = Math.max(2, Math.round(L / (d.hi ? gap : 0.45)));
      for (let i = 0; i <= cnt; i++) { const f = i / cnt, p: V3 = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; picket(d, guard, p, up(p, 1.0), o); }
    };
    for (let i = 0; i < 6; i++) {
      const y = 0.4 + i * rise, yt = y + rise, odd = i % 2, p = odd ? xb : xa, q = odd ? xa : xb;
      const za = odd ? Z0 : ZM + 0.04, zb = odd ? ZM - 0.04 : Z1;
      const l0 = odd ? X0 : xb, l1 = odd ? xa : X1, lz = odd ? Z0 : 0.5;
      const wallAt = (z: number) => e.len + ((X1 + 0.1 - e.len) * z) / 4.25 - 0.01, f1 = odd ? l1 : wallAt(Z1), b1 = odd ? l1 : wallAt(lz);
      d.box(body, l0, yt - th, lz, l1, yt, Z1, odd ? 'tb' : 'tbnes');
      if (!odd) {
        d.face(body, l0, yt - th, f1, yt, Z1);
        d.poly(body, [[b1, yt - th, lz], [l0, yt - th, lz], [l0, yt, lz], [b1, yt, lz]]);
      }
      d.poly(soffit, [[l0, yt - th, lz], [b1, yt - th, lz], [f1, yt - th, Z1], [l0, yt - th, Z1]]);
      d.poly(tread, [[l0, yt, Z1], [f1, yt, Z1], [b1, yt, lz], [l0, yt, lz]]);
      if (odd) { guardRun([l0, yt, lz], [l1, yt, lz], 'x'); if (i === 5) guardRun([q, yt, ZM], [q, yt, Z1], 'z'); }
      else guardRun([q, yt, lz], [q, yt, Z0], 'z');
      for (const z of [za + 0.02, zb - 0.02]) {
        const s: V3[] = [[p, y - 0.26, z], [q, yt - 0.26, z], [q, yt + 0.06, z], [p, y + 0.06, z]];
        d.to(body, s, [0, 0, 1]); d.to(body, s, [0, 0, -1], 0.85);
        d.to(soffit, [[p, y - 0.26, z - 0.03], [q, yt - 0.26, z - 0.03], [q, yt - 0.26, z + 0.03], [p, y - 0.26, z + 0.03]], [0, -1, 0]);
      }
      const st = d.hi ? n : 6;
      for (let j = 0; j < st; j++) {
        const s0 = p + ((q - p) * j) / st, s1 = p + ((q - p) * (j + 1)) / st, yy = y + (rise * (j + 1)) / st;
        if (d.hi) d.box(tread, s0, yy - 0.07, za, s1, yy, zb, 'ns');
        else d.box(tread, s0, yy - 0.12, za, s1, yy, zb, odd ? 'nsw' : 'nse');
      }
      guardRun([p, y + 0.1, zb - 0.03], [q, yt + 0.1, zb - 0.03], 'x');
      if (odd && d.hi) guardRun([p, y + 0.1, za + 0.03], [q, yt + 0.1, za + 0.03], 'x', 0.3);
      if (d.hi) { const cx = (l0 + l1) / 2, yy = yt - th - 0.01; d.poly(lampM, [[cx - 0.12, yy, ZM - 0.3], [cx + 0.12, yy, ZM - 0.3], [cx + 0.12, yy, ZM + 0.3], [cx - 0.12, yy, ZM + 0.3]]); }
    }
  });
  d.k.on(new Edge(t[1], t[2]), () => {
    for (let i = 0; i < 3; i++) {
      const y = 2.3 + i * 3.6, x0 = 2.3, x1 = 3.7, y1 = y + 2.6;
      d.face(mat('plain', 0x5a5c5a, { r: 0.5, glow: 0.12 }), x0, y, x1, y1, 0.03, [1.1, 0.8]);
      if (!d.hi) continue;
      for (let c = 0; c <= 3; c++) { const x = x0 + ((x1 - x0) * c) / 3; d.face(fr, x - 0.03, y, x + 0.03, y1, 0.05); }
      for (let r = 0; r <= 6; r++) { const v = y + (2.6 * r) / 6; d.face(fr, x0, v - 0.03, x1, v + 0.03, 0.055); }
    }
  });
}

function tower(d: Draw, t: XZ[]) {
  const k = d.k, y0 = 0.4, y1 = 13, rows = 7, rh = (y1 - y0) / (rows + 1.4), yg = y0 + rows * rh;
  const band = mat('plain', 0x5d646b, { r: 0.4, m: 0.3 }), lining = mat('plain', 0xb3b0a8, { glow: 0.45 }), gl = mat('glass', 0x5f7a8c);
  k.prism(M.concrete, t, -3, y0, null);
  k.prism(mull, offset(t, 0.06), y1, y1 + 0.3, white, true);
  k.solidPrism(t, -3, 13.2);
  for (const e of edgesOf(t)) {
    const open = e.side === 'E' || e.side === 'S', pier = e.side === 'E' ? 0.5 : 0, L = e.len - pier, cols = e.side === 'S' ? 4 : 3;
    if (!open) {
      d.kit(brickN, () => k.wall(brickN, e, y0, y1, 0.04));
      if (d.mid) k.wall(lining, new Edge(e.b, e.a), y0, y1);
      continue;
    }
    k.on(e, () => {
      if (pier) d.box(brickN, L, y0, -0.3, e.len, y1, 0.06, 'tb');
      if (d.lo) { k.panel({ s: 'curtain', c: gl.c, glow: 2 }, 0, y0, L, yg, 0, [[0, 0], [cols, 0], [cols, rows], [0, rows]]); d.face(band, 0, yg, L, y1, 0.02); return; }
      k.clearPane([[0, y0, 0], [L, y0, 0], [L, yg, 0], [0, yg, 0]], gl, 0.3);
      for (let i = 0; i < cols; i++) d.face(band, (L * i) / cols, yg, (L * (i + 1)) / cols, y1, 0, [0.92 + 0.05 * i, 1.08]);
      d.poly(lining, [[L, yg, -0.02], [0, yg, -0.02], [0, y1, -0.02], [L, y1, -0.02]]);
      const hw = d.hi ? 0.028 : 0.04;
      for (let i = 0; i <= cols; i++) {
        const u = (L * i) / cols, w = i === 0 || i === cols ? hw * 1.6 : hw;
        if (d.hi) d.box(mull, u - w, y0, -0.1, u + w, y1, 0.05, 'tb'); else d.face(mull, u - w, y0, u + w, y1, 0.04);
      }
      for (let j = 0; j <= rows; j++) {
        const y = y0 + j * rh;
        if (d.hi) d.box(mull, 0, y - hw, -0.08, L, y + hw, 0.04, 'ew'); else d.face(mull, 0, y - hw, L, y + hw, 0.05);
      }
    });
  }
  if (d.mid) { k.cap(mat('concrete', 0x8a8782), t, y0); k.cap(lining, t, y1, true); towerStair(d, t); }
}

export default {
  key: 'talbot_lab',
  name: 'Talbot Laboratory',
  ids: ['osm:way/137624127'],
  match: /(?!)/,
  ref: [-124.3, -515.6, -59.3, -449],
  height: 17,
  ownCollision: true,
  view: [1, 0],
  doors: [{ at: [XE, CZ], main: true }, { at: [XW, CZ] }],
  build(k, s) {
    const d = new Draw(k), cut = new Cuts(), later: (() => void)[] = [];
    const H: XZ[] = [[XW, ZN], [WI, ZN], [WI, HN], [EI, HN], [EI, ZN], [XE, ZN], [XE, ZS], [EI, ZS], [EI, HS], [WI, HS], [WI, ZS], [XW, ZS]];
    k.cap(roof, H, DECK);
    k.solidPrism(H, -3, TOP);
    if (d.hi) k.prism(dark, offset(H, -0.6), -3, DECK, null);
    const es = edgesOf(H);
    const turn = (p: Edge, q: Edge) => (q.dx * p.nx + q.dz * p.nz < 0 ? 1 : -1);
    es.forEach((e, i) => {
      const ns = e.side === 'N' || e.side === 'S';
      const outer = ns ? e.a[1] === ZN || e.a[1] === ZS : e.a[0] === XW || e.a[0] === XE;
      if (!outer) later.push(() => cut.lay(d, s, brick, e, TOP - 0.75));
      if (outer && ns) return;
      const n = es.length;
      onWall(d, s, e, () => cornice(d, [0, TOP - 0.75], [e.len, TOP - 0.75], turn(es[(i + n - 1) % n], e), turn(e, es[(i + 1) % n]), outer ? (e.a[0] === XE ? 2.6 : 4) : 0));
    });
    const gx0 = -113.5, gx1 = -69.5, gz0 = -492, gz1 = -479.5, gh = 1.8;
    k.gable(hallRoof, gx0, gz0, gx1, gz1, TOP - 0.5, gh, 'x', hallRoof, 0);
    if (d.hi) {
      for (let x = gx0 + 2; x < gx1; x += 3) for (const zz of [gz0, gz1]) d.to(hallRoof, [[x, TOP - 0.47, zz], [x + 0.1, TOP - 0.47, zz], [x + 0.1, TOP - 0.47 + gh, (gz0 + gz1) / 2], [x, TOP - 0.47 + gh, (gz0 + gz1) / 2]], [0, 1, 0], 0.82);
    }

    front(d, s, E(XE, ZN, ZS), true);
    front(d, s, W(XW, ZN, ZS), false);
    for (const [e, rich] of [[N(XW, WI, ZN), 0.35], [N(EI, XE, ZN), 0.5], [S(XW, WI, ZS), 0.4], [S(EI, XE, ZS), 0.9]] as [Edge, number][]) wingEnd(d, s, e, rich);

    const plain = { w: 1.5, h: 2, cols: 3, rows: 4, bay: 4.2, storey: 4.3, trim: true };
    const blk = (x0: number, z0: number, x1: number, z1: number, h: number, top = roof) => {
      if (d.hi) { k.cap(top, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], h); for (const e of [S(x0, x1, z1), N(x0, x1, z0), E(x1, z0, z1), W(x0, z0, z1)]) later.push(() => cut.lay(d, s, brick, e, h)); }
      else d.kit(brick, () => k.box(brick, x0, -3, z0, x1, h, z1, 'b', top));
      k.solid(x0, -3, z0, x1, h, z1);
      if (d.mid) k.band(stoneD, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], h - 0.25, h + 0.1, 0.06);
    };
    blk(-106.6, -515.4, -77.6, -500, 3.4, mat('concrete', 0x8e8a84));
    blk(WI, -500, EI, HN, 7, white);
    blk(-106.5, HS, -95.2, -459.1, 7.3);
    for (const e of [E(WI, ZN, -500), W(EI, ZN, -500)]) grid(d, s, cut, e, 7.5, TOP - 1, plain);
    grid(d, s, cut, N(WI, EI, HN), 7.5, TOP - 1, plain);
    court(d, s, cut, E(WI, HS, ZS));
    grid(d, s, cut, S(WI, -89.4, HS), 7.5, TOP - 1, plain);
    const low = { ...plain, storey: 3.5, trim: false };
    grid(d, s, cut, S(-106.5, -95.2, -459.1), 0, 7, { ...low, w: 1.05, h: 2.3, cols: 3, rows: 5, bay: 3 });
    grid(d, s, cut, E(-95.2, HS, -459.1), 0, 7, low);
    plant(d, -112.5, DECK, -475, 3, 3.4, 1.6); plant(d, -72, DECK, -475, 2.6, 2, 1.5); plant(d, -65.5, DECK, -494.8, 3.5, 3, 2.2);
    plant(d, -90.5, 7, -496.5, 2.5, 2, 1.4);

    const A: XZ[] = [[-89.45, HS], [EI, HS], [-73.95, ZS], [-73.95, -454.1], [-76.7, -451.1], [-81, -453.1], [-85.5, -454.3], [-89.2, -454.8]];
    const AH = 12.5;
    const shell: XZ[] = [A[0], A[1], A[2], [-73.95, -454.9], [-74.5, -455.1], [-76.9, -451.19], ...A.slice(5)];
    if (d.hi) { k.cap(white, shell, AH); for (const e of edgesOf(shell)) later.push(() => cut.lay(d, s, brickN, e, AH)); }
    else d.kit(brickN, () => k.prism(brickN, shell, -3, AH, white));
    k.solidPrism(A, -3, AH);
    const up = 6.7, dn = 3.4, seedU = 18.3, seedD = 21.7;
    const west = new Edge(A[0], A[7]);
    onWall(d, s, west, () => {
      const x0 = west.len - FW - 0.06, wx = west.len - 4.6, wy = up + 0.6;
      fins(d, x0, up, 1, seedU);
      const z = d.hi ? -0.16 : d.lo ? 0.1 : 0.06;
      d.pane(lit(7.7, 0.6, mod), wx - 0.5, wy, wx + 0.5, wy + 1.1, z, cellOf(7.7), undefined, [1, 0.8]);
      if (d.hi) {
        cut.add(west, [x0, up, x0 + FW, up + FH]); cut.add(west, [wx - 0.5, wy, wx + 0.5, wy + 1.1]);
        d.reveal(brickN, wx - 0.5, wy, wx + 0.5, wy + 1.1, 0, 0.16, '', 0.55);
        for (const x of [wx - 0.46, wx + 0.46]) d.post(mull, x, wy, wy + 1.1, z);
        for (const y of [wy + 0.04, wy + 1.06]) d.bar(mull, wx - 0.5, wx + 0.5, y, z);
      }
    });
    for (const i of [4, 5, 6]) {
      const e = new Edge(A[i + 1], A[i]);
      const groups: [number, number, number, number][] = i === 6 ? [[0.06, up, 4, seedU]] : i === 5 ? [[0.04, up, 2, seedU], [e.len - 2 * FW - 0.04, dn, 2, seedD]] : [[0.04, dn, 2, seedD]];
      onWall(d, s, e, () => {
        for (const [x0, y, n, sd] of groups) { fins(d, x0, y, n, sd); if (d.hi) cut.add(e, [x0, y, x0 + n * FW, y + FH]); }
        if (d.mid) d.box(M.concrete, -0.02, -3, 0, e.len + 0.02, 0.2, 0.05, 'nb');
        if (d.hi) {
          const hole = groups.map(([x0, y, n]): R => [x0, y - 0.15, x0 + n * FW, y + FH + 0.1]);
          for (let y = 0.8; y < AH - 0.4; y += 0.6) for (const [a, b] of runs(0, e.len, y, hole)) d.face(brickN, a, y, b, y + 0.06, 0.015, [0.8, 0.9]);
        }
      });
    }
    if (d.mid) k.band(mull, shell, AH - 0.2, AH + 0.12, 0.05);
    plant(d, -84.5, AH, -467.5, 3, 2.5, 1.5);

    tower(d, [[-76.7, -451.1], [-74.4, -455], [-71, -452.4], [-73, -449]]);
    const de = E(-73.95, ZS, -454.1);
    const sill = s.surveyed ? 0 : groundAt(s, de, de.len / 2);
    onWall(d, s, de, () => {
      const c = de.len / 2;
      pair(d, c, sill, 1.9, 2.6, mull, 0.08, 1.3);
      if (d.mid) {
        const y0 = sill + 2.6, z = d.hi ? -0.16 : 0.06, i = d.hi ? 0.04 : 0, hw = 1.25, yt = 12.1, rh = (yt - y0) / 7;
        if (d.hi) { cut.add(de, [c - hw, y0, c + hw, yt]); d.reveal(brickN, c - hw, y0, c + hw, yt, 0, 0.16, '', 0.55); }
        d.pane(lit(4.2, 1, mod), c - hw, y0, c + hw, yt, z, 10, undefined, [1, 0.85]);
        for (const j of [0, 3]) d.face(fin, c - hw, y0 + j * rh, c + hw, y0 + j * rh + rh * 0.7, z + 0.015);
        for (const x of [c - hw + i, c, c + hw - i]) d.post(mull, x, y0, yt, z);
        for (let j = 0; j <= 7; j++) d.bar(mull, c - hw, c + hw, Math.min(yt - i, Math.max(y0 + i, y0 + j * rh)), z);
        k.light([c, sill + 2.3, 1.2], 0xffd9a8, 0.6, 7);
      }
    });
    for (const fn of later) fn();
    if (s.surveyed) annexRamp(d, s);
    for (const q of s.doors) q.done = true;
  },
} satisfies Model;
