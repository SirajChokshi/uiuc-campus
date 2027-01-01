
import { site, type SiteKit } from '../realism/mf-site-kit.ts';
import * as P from '../realism/mf-parts.ts';
import * as Craft from '../realism/mf-craft-rails.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { hasModelledFront, modelledFrontDepth } from '../realism/mf-standin.ts';
import { susuruSign } from './_623-e-green-st-sign.ts';
import { SURF, at, edgeAB, material, mixc, pt2, shade, type Edge, type MassSite, type P3, type Surf } from './_api.ts';

const sf = (s: number, c: number): Surf => ({ s, c });
const dim = (f: Surf, k: number) => sf(f.s, shade(f.c, k));
const paintOf = (c: number) => sf(SURF.plain, c);

const SEAM = 4.24, F1 = 4.42, C1 = 6.76, F2 = 7.32, C2 = 9.74, END = 11.15, RISE = 0.36, DECK = 10.7;
const D = 1.6, PIER = 0.6, MID = 0.33, RETURN = 0.3, LIP = 0.3;

const SHOPS = ['mid-summer-lounge', 'susuru-ramen'];
const STAND = 0.52;

function outset() {
  if (!SHOPS.some(hasModelledFront)) return STAND;
  if (!SHOPS.every(hasModelledFront)) return 0;
  return Math.min(0.6, Math.max(0, ...SHOPS.map((s) => modelledFrontDepth(s) ?? 0.47)));
}

const STUCCO = sf(SURF.plain, 0xe4d3b6), SOFFIT = sf(SURF.plain, 0xeadcc2), LINING = sf(SURF.concrete, 0xe8d8bc);
const GRAIN = 2.5;
const FLOOR = sf(SURF.concrete, 0xaaa498), CAP = sf(SURF.metal, 0xc8c0ae);
const RAIL = sf(SURF.plain, 0x8c5440), VINYL = sf(SURF.plain, 0xe4e1d9), IRON = sf(SURF.metal, 0x2b2a29);
const DARK = sf(SURF.plain, 0x2a2b2d), ROOFPALE = sf(SURF.membrane, 0x8e8b80);
const GREEN = sf(SURF.plain, 0x2c5a42);

interface Finish { brick: Surf; stone: Surf; curb: Surf; inner: Surf }
const finish = (brick: Surf): Finish => ({ brick, stone: sf(SURF.concrete, 0xe2d8c4), curb: sf(SURF.plain, 0xdccfb6), inner: LINING });

const rnd = (i: number, j = 0) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
const noise = (x: number, j = 0) => { const i = Math.floor(x), t = x - i, u = t * t * (3 - 2 * t); return rnd(i, j) * (1 - u) + rnd(i + 1, j) * u; };
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const grime = (c: number, k: number) => {
  const t = clamp(k);
  return (Math.round((c >> 16) * (1 - t * 0.4)) << 16) | (Math.round(((c >> 8) & 255) * (1 - t * 0.415)) << 8) | Math.round((c & 255) * (1 - t * 0.43));
};
const drip = (u: number, reach: number, salt: number): [number, number] => {
  const group = clamp((noise(u * 1.7, salt) - 0.3) * 2.2), fine = noise(u * 16, salt + 3) * 0.65 + noise(u * 41, salt + 7) * 0.35;
  return [Math.max(0.01, reach * (0.25 + 0.9 * fine) * (0.4 + 0.8 * group)), 0.3 + 0.7 * clamp((fine - 0.25) * 1.8)];
};
const dripAt = (d: [number, number], down: number) => clamp(1.3 - (1.3 * down) / d[0]) * d[1];

type V = [P3, number];

class Frame {
  readonly e: Edge; readonly k: MassSite; readonly Y: number; readonly near: boolean; readonly close: boolean; readonly fin: Finish;
  constructor(k: MassSite, e: Edge, fin: Finish) { this.k = k; this.e = e; this.fin = fin; this.Y = k.model.base; this.near = k.lod === 0 && k.fine; this.close = this.near && k.close; }
  moved(o: number) { return o ? new Frame(this.k, edgeAB(pt2(this.e, 0, o), pt2(this.e, this.e.len, o)), this.fin) : this; }
  turned(s: number, o: number, turn: number) {
    const e = this.e, c = Math.cos(turn), n = Math.sin(turn), [x, z] = pt2(e, s, o);
    return new Frame(this.k, edgeAB([x, z], [x + e.tx * c + e.nx * n, z + e.tz * c + e.nz * n]), this.fin);
  }
  p(s: number, y: number, o: number): P3 { return at(this.e, s, y + this.Y, o); }
  paint(f: Surf) { this.k.m.paint(f); return this; }
  front(a: number, b: number, y0: number, y1: number, o: number, dir = 1) {
    if (dir > 0) this.k.m.wall(this.e, a, b, y0 + this.Y, y1 + this.Y, a, y0, o || 1e-4);
    else this.k.m.faceTo([this.p(a, y0, o), this.p(b, y0, o), this.p(b, y1, o), this.p(a, y1, o)], -this.e.nx, 0, -this.e.nz);
  }
  flat(a: number, b: number, y: number, o0: number, o1: number, dir = 1) {
    this.k.m.faceTo([this.p(a, y, o0), this.p(b, y, o0), this.p(b, y, o1), this.p(a, y, o1)], 0, dir, 0);
  }
  side(s: number, y0: number, y1: number, o0: number, o1: number, dir: number) {
    this.k.m.faceTo([this.p(s, y0, o0), this.p(s, y0, o1), this.p(s, y1, o1), this.p(s, y1, o0)], this.e.tx * dir, 0, this.e.tz * dir);
  }
  poly(pts: P3[], ds: number, dy: number, dout: number) {
    const e = this.e;
    this.k.m.faceTo(pts.map((q) => this.p(q[0], q[1], q[2])), e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
  }
  sheet(f: Surf, rows: V[][], dir: P3, tint?: (k: number) => number, grain = 1) {
    const m = this.k.m, e = this.e, W = rows[0].length;
    let nx = e.tx * dir[0] + e.nx * dir[2], ny = dir[1], nz = e.tz * dir[0] + e.nz * dir[2];
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const h = Math.hypot(nx, nz), tx = h > 0.05 ? nz / h : 1, tz = h > 0.05 ? -nx / h : 0;
    const bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx;
    m.paint(f);
    const i0 = m.nv;
    for (const row of rows) for (const [q, g] of row) {
      const x = e.a[0] + e.tx * q[0] + e.nx * q[2], y = q[1] + this.Y, z = e.a[1] + e.tz * q[0] + e.nz * q[2];
      m.col = tint ? tint(g) : shade(f.c, g);
      m.v(x, y, z, nx, ny, nz, (x * tx + z * tz) * grain, (x * bx + y * by + z * bz) * grain);
    }
    m.col = f.c;
    const A = this.p(...rows[0][0][0]), B = this.p(...rows[0][1][0]), C = this.p(...rows[1][0][0]);
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const flip = (u[1] * v[2] - u[2] * v[1]) * nx + (u[2] * v[0] - u[0] * v[2]) * ny + (u[0] * v[1] - u[1] * v[0]) * nz < 0;
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < W - 1; i++) {
      const a = i0 + j * W + i, b = a + 1, c = b + W, d = a + W;
      if (flip) m.q(a, d, c, b); else m.q(a, b, c, d);
    }
    return i0;
  }
  strips(f: Surf, list: [number, number, number, number, number?][], o: number, lean = 0) {
    const m = this.k.m, e = this.e, i0 = m.nv, l = Math.hypot(1, lean);
    m.paint(f);
    const n0x = (e.nx - e.tx * lean) / l, n0z = (e.nz - e.tz * lean) / l, n1x = (e.nx + e.tx * lean) / l, n1z = (e.nz + e.tz * lean) / l;
    const c0 = shade(f.c, lean ? 1.08 : 1), c1 = shade(f.c, lean ? 0.86 : 1);
    for (const [a, b, y0, y1, k = 1] of list) {
      const x0 = e.a[0] + e.tx * a + e.nx * o, z0 = e.a[1] + e.tz * a + e.nz * o, x1 = e.a[0] + e.tx * b + e.nx * o, z1 = e.a[1] + e.tz * b + e.nz * o;
      m.col = k === 1 ? c0 : shade(c0, k);
      const i = m.v(x0, y0 + this.Y, z0, n0x, 0, n0z, a, y0); m.v(x0, y1 + this.Y, z0, n0x, 0, n0z, a, y1);
      m.col = k === 1 ? c1 : shade(c1, k);
      m.v(x1, y1 + this.Y, z1, n1x, 0, n1z, b, y1); m.v(x1, y0 + this.Y, z1, n1x, 0, n1z, b, y0);
      m.q(i, i + 3, i + 2, i + 1);
    }
    m.col = f.c;
    return i0;
  }
  bands(f: Surf, list: [number, number, number, number][], at: number, v0: number, v1: number, under = false) {
    const m = this.k.m, e = this.e, i0 = m.nv;
    m.paint(f);
    const nx = under ? 0 : e.nx, ny = under ? -1 : 0, nz = under ? 0 : e.nz;
    const put = (s: number, v: number) => {
      const o = under ? v : at, y = under ? at : v;
      return m.v(e.a[0] + e.tx * s + e.nx * o, y + this.Y, e.a[1] + e.tz * s + e.nz * o, nx, ny, nz, s, v);
    };
    for (const [a, b, c0, c1] of list) {
      m.col = c0; const i = put(a, v0); put(b, v0);
      m.col = c1; put(b, v1); put(a, v1);
      m.q(i, i + 1, i + 2, i + 3);
    }
    m.col = f.c;
    return i0;
  }
  skin(f: Surf, g: P3[][], dir: P3, both = false, tone?: (i: number, j: number) => number) {
    const m = this.k.m, e = this.e, H = g.length, W = g[0].length;
    const w = g.map((r) => r.map((q) => this.p(...q)));
    const dx = e.tx * dir[0] + e.nx * dir[2], dy = dir[1], dz = e.tz * dir[0] + e.nz * dir[2];
    const N = w.map((r, j) => r.map((_, i): P3 => {
      const a = r[Math.max(0, i - 1)], b = r[Math.min(W - 1, i + 1)], c = w[Math.max(0, j - 1)][i], d = w[Math.min(H - 1, j + 1)][i];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
      return [x / l, y / l, z / l];
    }));
    const mid = N[H >> 1][W >> 1], s0 = mid[0] * dx + mid[1] * dy + mid[2] * dz < 0 ? -1 : 1;
    m.paint(f);
    for (const s of both ? [s0, -s0] : [s0]) {
      const i0 = m.nv;
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const q = w[j][i], n = N[j][i];
        m.col = shade(f.c, (tone ? tone(i, j) : 1) * (s === s0 ? 1 : 0.9));
        m.v(q[0], q[1], q[2], n[0] * s, n[1] * s, n[2] * s, q[0] + q[2], q[1]);
      }
      for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
        const a = i0 + j * W + i, b = a + 1, c = b + W, d = a + W;
        if (s > 0) m.q(a, b, c, d); else m.q(a, d, c, b);
      }
    }
    m.col = f.c;
  }
  box(a: number, b: number, y0: number, y1: number, o0: number, o1: number, skip = 0) {
    this.front(a, b, y0, y1, o1);
    if (!(skip & 1)) this.flat(a, b, y0, o0, o1, -1);
    if (!(skip & 2)) this.flat(a, b, y1, o0, o1);
    if (!(skip & 4)) this.side(a, y0, y1, o0, o1, -1);
    if (!(skip & 8)) this.side(b, y0, y1, o0, o1, 1);
  }
  cube(a: number, b: number, y0: number, y1: number, o0: number, o1: number, skip = 0) { this.box(a, b, y0, y1, o0, o1, skip); this.front(a, b, y0, y1, o0, -1); }
  beam(a: number, b: number, y0: number, y1: number, o0: number, o1: number, skip = 0) {
    if (!this.close) { this.box(a, b, y0, y1, o0, o1, skip | 12); return; }
    const c = Math.min(0.012, (y1 - y0) / 4);
    this.front(a, b, y0 + c, y1 - c, o1);
    this.poly([[a, y0, o1 - c], [b, y0, o1 - c], [b, y0 + c, o1], [a, y0 + c, o1]], 0, -1, 1);
    this.poly([[a, y1 - c, o1], [b, y1 - c, o1], [b, y1, o1 - c], [a, y1, o1 - c]], 0, 1, 1);
    if (!(skip & 1)) this.flat(a, b, y0, o0, o1 - c, -1);
    if (!(skip & 2)) this.flat(a, b, y1, o0, o1 - c);
  }
  sweep(a: number, b: number, prof: [number, number][], ends = false) {
    for (let i = 0; i + 1 < prof.length; i++) {
      const [o0, y0] = prof[i], [o1, y1] = prof[i + 1];
      this.poly([[a, y0, o0], [b, y0, o0], [b, y1, o1], [a, y1, o1]], 0, o0 - o1, y1 - y0);
    }
    if (ends) for (const [s, d] of [[a, -1], [b, 1]]) this.poly(prof.map(([o, y]): P3 => [s, y, o]), d, 0, 0);
  }
  cyl(s: number, o: number, y0: number, y1: number, r: number, r1 = r, n = 8, cap = true) {
    const [x, y, z] = this.p(s, y0, o);
    this.k.m.cyl(x, y, z, r, r1, y1 - y0, n, cap);
  }
  bar(a: P3, b: P3, w: number) { this.k.m.beam(this.p(a[0], a[1], a[2]), this.p(b[0], b[1], b[2]), w); }
  tube(path: P3[], r: number, n = 6) {
    const m = this.k.m, w = path.map((q) => this.p(q[0], q[1], q[2])), i0 = m.nv;
    let ux = 0, uy = 0, uz = 0, len = 0;
    w.forEach((q, j) => {
      const a = w[Math.max(0, j - 1)], b = w[Math.min(w.length - 1, j + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
      const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
      if (j === 0) { if (Math.abs(ty) < 0.9) { ux = -tz; uy = 0; uz = tx; } else { ux = 1; uy = 0; uz = 0; } }
      else len += Math.hypot(q[0] - a[0], q[1] - a[1], q[2] - a[2]);
      const d = ux * tx + uy * ty + uz * tz; ux -= tx * d; uy -= ty * d; uz -= tz * d;
      const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
      const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
      for (let i = 0; i <= n; i++) {
        const t = (i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), nx = ux * c + vx * s, ny = uy * c + vy * s, nz = uz * c + vz * s;
        m.v(q[0] + nx * r, q[1] + ny * r, q[2] + nz * r, nx, ny, nz, t * r, len);
      }
    });
    for (let j = 0; j + 1 < w.length; j++) for (let i = 0; i < n; i++) { const a = i0 + j * (n + 1) + i; m.q(a, a + 1, a + n + 2, a + n + 1); }
  }
  disc(s: number, y: number, o: number, r: number, n = 8, ry = r) {
    this.poly(Array.from({ length: n }, (_, i): P3 => [s + Math.cos((i / n) * 6.2832) * r, y + Math.sin((i / n) * 6.2832) * ry, o]), 0, 0, 1);
  }
  glass(a: number, b: number, y0: number, y1: number, o: number) {
    this.k.pane(this.e, a, b, y0 + this.Y, y1 + this.Y, o, { ...this.k.detail.style.win, frame: VINYL.c });
  }
}


function railing(f: Frame, a: number, b: number, y: number, rich = true) {
  const o = -0.1, top = y + 1.0, mid = top - 0.17, L = b - a;
  f.paint(RAIL);
  if (f.k.lod === 2) { f.front(a, b, top - 0.12, top, o); if (rich) f.front(a, b, y + 0.4, y + 0.5, o); return; }
  const bays = Math.max(1, Math.round(L / (rich ? 1.42 : 2.3))), bars: [number, number, number, number][] = [];
  if (!f.near) {
    f.box(a, b, top - 0.06, top, o - 0.03, o + 0.03, 14);
    bars.push([a, b, mid - 0.015, mid + 0.015]);
    const n = Math.round(L / (rich ? 0.19 : 0.6));
    for (let i = 1; i < n; i++) { const s = a + (L * i) / n; bars.push([s - 0.014, s + 0.014, y, mid - 0.015]); }
    f.strips(RAIL, bars, o);
    return;
  }
  if (f.close && rich) f.sweep(a, b, [[o - 0.035, top - 0.06], [o + 0.04, top - 0.06], [o + 0.04, top - 0.012], [o + 0.028, top], [o - 0.035, top]]);
  else f.box(a, b, top - 0.06, top, o - 0.035, o + 0.035, 14);
  const per = Math.round(L / bays / (rich ? 0.112 : 0.16)), w = 0.011;
  for (let i = 0; i <= bays; i++) {
    const s = Math.min(b - 0.025, Math.max(a + 0.025, a + (L * i) / bays));
    if (f.close && rich) f.paint(RAIL).box(s - 0.024, s + 0.024, y, top - 0.06, o - 0.024, o + 0.024, 3);
    else bars.push([s - 0.024, s + 0.024, y, top - 0.06]);
    if (i === bays) break;
    for (let j = 1; j < per; j++) { const t = a + (L * (i + j / per)) / bays; bars.push([t - w, t + w, y, mid - 0.014]); }
  }
  f.strips(RAIL, bars, o, f.close && rich ? 0.6 : 0);
  f.paint(dim(RAIL, 0.95));
  if (f.close && rich) f.box(a, b, mid - 0.014, mid + 0.014, o - 0.015, o + 0.015, 14);
  else f.front(a, b, mid - 0.016, mid + 0.016, o + 0.012);
}

type Hang = number | 'sheer' | 'ajar';

function vanes(f: Frame, a: number, b: number, y0: number, y1: number, o: number, seed: number, rich: boolean) {
  const vane = paintOf(0xb9b6ae);
  if (!f.close || !rich) { f.paint(dim(vane, 0.92)).front(a, b, y0, y1, o); return; }
  const n = Math.max(2, Math.round((b - a) / 0.095)), w = (b - a) / n;
  const list: [number, number, number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const s = a + i * w, r = rnd(i, seed);
    list.push([s + (r > 0.86 ? w * 0.35 : w * 0.1), s + w, y0 + 0.02 + 0.012 * rnd(i, seed + 1), y1 - 0.035, 0.93 + 0.1 * r]);
  }
  f.strips(vane, list, o + 0.006, 0.5);
  f.paint(dim(vane, 0.95)).front(a, b, y1 - 0.035, y1, o + 0.013);
}

function drape(f: Frame, a: number, b: number, y0: number, y1: number, o: number, c: number, depth = 0.14) {
  const cl = paintOf(c);
  if (!f.close) { f.paint(dim(cl, 0.92)).front(a, b, y0, y1, o); return; }
  const n = Math.max(6, Math.round((b - a) / 0.07));
  const fold = Array.from({ length: n + 1 }, (_, i) => Math.sin(i * 1.7 + 1.3 * noise(i * 0.4, a * 7)));
  const g = [y0, y1].map((y, j) => fold.map((w, i): P3 => [a + ((b - a) * i) / n, y, o + 0.006 + 0.006 * w * (j ? 0.7 : 1)]));
  f.skin(cl, g, [0, 0, 1], false, (i, j) => (1 - depth + depth * fold[i]) * (j ? 0.93 : 1));
}

const SHEER = 0xc4c1ba;
function hang(f: Frame, a: number, b: number, y0: number, y1: number, o: number, what: Hang, rich = true) {
  if (!what || f.k.lod === 2 || (!rich && !f.near)) return;
  if (what === 'sheer') { drape(f, a, b, y0, y1, o, SHEER, 0.09); return; }
  if (what === 'ajar') { drape(f, a, a + 0.3, y0, y1, o, SHEER, 0.12); return; }
  const w = (b - a) * Math.abs(what);
  if (what > 0) vanes(f, b - w, b, y0, y1, o, a * 3 + y0, rich); else vanes(f, a, a + w, y0, y1, o, a * 3 + y0, rich);
}

function slider(f: Frame, c: number, y: number, what: Hang = 0, o = -D, rich = true) {
  const a = c - 0.82, b = c + 0.82, y0 = y + 0.05, y1 = y + 2.06;
  f.glass(a, b, y0, y1, o + 0.045);
  hang(f, a + 0.02, b - 0.02, y0 + 0.06, y1 - 0.03, o + 0.052, what, rich);
  if (!f.near) return;
  const out = o + 0.13, F = 0.055;
  if (!f.close || !rich) {
    f.paint(VINYL);
    f.box(a - 0.06, a + 0.005, y0, y1, o, out, 7);
    f.box(b - 0.005, b + 0.06, y0, y1, o, out, 11);
    f.box(a - 0.06, b + 0.06, y1 - 0.005, y1 + 0.06, o, out, 3);
    f.strips(dim(VINYL, 0.95), [[c - 0.05, c + 0.05, y0, y1], [a, a + F, y0, y1], [b - F, b, y0, y1], [a + F, c - 0.05, y1 - F, y1], [c + 0.05, b - F, y1 - F, y1], [a + F, c - 0.05, y0, y0 + 0.08], [c + 0.05, b - F, y0, y0 + 0.08]], o + 0.09);
    return;
  }
  f.paint(VINYL);
  f.box(a - 0.06, a + 0.005, y0, y1, o, out, 7);
  f.box(b - 0.005, b + 0.06, y0, y1, o, out, 11);
  f.box(a - 0.06, b + 0.06, y1 - 0.005, y1 + 0.06, o, out, 3);
  f.paint(dim(VINYL, 0.9)).box(a - 0.06, b + 0.06, y, y0 + 0.02, o, out + 0.02, 1);
  const sash = (s0: number, s1: number, d: number, k: number) => {
    f.paint(dim(VINYL, k));
    const lo = y0 + 0.02, hi = y1 - 0.005, z = o + d;
    f.box(s0, s0 + F, lo, hi, z - 0.025, z, 7); f.box(s1 - F, s1, lo, hi, z - 0.025, z, 11);
    f.front(s0 + F, s1 - F, hi - F, hi, z); f.box(s0 + F, s1 - F, lo, lo + 0.075, z - 0.025, z, 13);
  };
  sash(a + 0.005, c + 0.03, 0.1, 0.93);
  sash(c - 0.03, b - 0.005, 0.12, 0.98);
  f.paint(paintOf(0x6d6a66)).box(b - 0.04, b - 0.026, y + 0.96, y + 1.12, o + 0.12, o + 0.145, 3);
}

function lantern(f: Frame, s: number, y: number, o: number, lit = true, rich = true) {
  const glow = lit ? sf(SURF.lamp, 0xe8dcc6) : paintOf(0x8a857c), cage = paintOf(0x2a2725);
  if (!f.near) { f.paint(glow).front(s - 0.06, s + 0.06, y - 0.1, y + 0.1, o + 0.03); return; }
  const fine = f.close && rich, N = fine ? 10 : 6;
  const oval = (k: number, d: number): P3[] => Array.from({ length: N }, (_, i): P3 => {
    const t = ((i + 0.5) / N) * Math.PI * 2, sn = Math.sin(t);
    return [s + Math.cos(t) * 0.088 * k, y + (sn * 0.088 + Math.sign(sn) * 0.045) * k, d];
  });
  f.paint(cage).poly(oval(1, o + 0.06), 0, 0, 1);
  f.paint(glow).poly(oval(0.72, o + 0.075), 0, 0, 1);
  const bars: [number, number, number, number][] = (fine ? [-0.055, 0, 0.055] : [-0.04, 0.04]).map((dy) => [s - 0.07, s + 0.07, y + dy - 0.006, y + dy + 0.006]);
  f.strips(cage, bars, o + 0.085);
  if (fine) f.strips(cage, [-0.03, 0.03].map((dx): [number, number, number, number] => [s + dx - 0.005, s + dx + 0.005, y - 0.11, y + 0.11]), o + 0.09);
}

const LIN = 0.025;

function soffit(f: Frame, a: number, b: number, y: number, d = D, rich = true) {
  const o0 = -d - 0.02, o1 = -LIP;
  if (!f.near) { f.paint(dim(SOFFIT, 0.95)).flat(a, b, y, -d, -0.25, -1); return; }
  f.paint(dim(STUCCO, 0.97)).flat(a - 0.03, b + 0.03, y, o1, 0.03, -1);
  if (!rich) { f.paint(dim(SOFFIT, 0.93)).flat(a - 0.03, b + 0.03, y, o0, o1, -1); return; }
  const prof: [number, number][] = f.close ? [[0.42, 1], [0.42, 0.96], [0.16, 0.85]] : [[0.7, 1], [0.3, 0.9]];
  const n = Math.round((b - a) / 0.3), w = (b - a) / n, list: [number, number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const edge = Math.min(1, 0.9 + 0.3 * Math.min(i, n - 1 - i) * w);
    let s = a + i * w;
    for (const [u, k] of prof) {
      const t = s + u * w;
      list.push([s === a ? a - 0.03 : s, t > b - 1e-6 ? b + 0.03 : t, shade(SOFFIT.c, k * edge * 0.86), shade(SOFFIT.c, k * edge)]);
      s = t;
    }
  }
  f.bands(SOFFIT, list, y, o0, o1, true);
}

function lining(f: Frame, a: number, b: number, y: number, ceil: number, d: number, cheek: number, rich = true) {
  const o = -d + LIN, e = 0.03, inner = f.fin.inner, fine = f.close && rich;
  const xs = fine ? [a - 0.02, a + 0.12, a + 0.6, (a + b) / 2, b - 0.6, b - 0.12, b + 0.02] : [a - 0.02, a + 0.6, b - 0.6, b + 0.02];
  const X = fine ? [0.84, 0.9, 0.97, 1, 0.97, 0.9, 0.84] : [0.88, 0.99, 0.99, 0.88];
  const ys = fine ? [y - 0.03, y + 0.3, ceil - 0.7, ceil + 0.06] : [y - 0.03, y + 0.5, ceil + 0.06];
  const K = fine ? [0.92, 1, 0.98, 0.86] : [0.95, 1, 0.9];
  f.sheet(inner, ys.map((yy, j) => xs.map((s, i): V => [[s, yy, o], K[j] * X[i]])), [0, 0, 1], undefined, GRAIN);
  for (const [s, dir] of [[a + e, 1], [b - e, -1]])
    f.sheet(inner, ys.map((yy, j): V[] => [[[s, yy, o - 0.02], K[j] * 0.84], [[s, yy, o + 0.3], K[j] * 0.94], [[s, yy, cheek], K[j] * 0.98]]), [dir, 0, 0], undefined, GRAIN);
}

function floor(f: Frame, a: number, b: number, y: number, d: number) {
  if (f.k.lod === 2) return;
  if (!f.near) { f.paint(FLOOR).flat(a - 0.02, b + 0.02, y, -d - 0.02, -0.02); return; }
  f.sheet(FLOOR, [[-d - 0.02, 0.82], [-d + 0.5, 0.95], [-0.02, 1.02]].map(([o, k]): V[] => [[[a - 0.02, y, o], k], [[b + 0.02, y, o], k]]), [0, 1, 0]);
}


const WOOD = paintOf(0x8a5e3e), STEEL = paintOf(0x2e2e30), BRONZE = paintOf(0x3a302a);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const face = (t: number): [number, number] => [Math.sin(t), Math.cos(t)];

const rod = (f: Frame, path: P3[], r = 0.014) => f.tube(path, r, 3);
function board(f: Frame, q: P3[], dir: P3) { f.poly(q, dir[0], dir[1], dir[2]); f.poly(q, -dir[0], -dir[1], -dir[2]); }

function patio(g: Frame, s: number, y: number, o: number, c: number, turn = 0) {
  const f = g.turned(s, o, turn), m = paintOf(c), hw = 0.27;
  f.paint(m);
  f.poly([[-hw, y + 0.38, 0.26], [hw, y + 0.38, 0.26], [hw, y + 0.32, -0.22], [-hw, y + 0.32, -0.22]], 0, 1, 0);
  f.front(-hw, hw, y + 0.3, y + 0.38, 0.26);
  for (let i = 0; i < 5; i++) {
    const a = -hw + i * 0.108, b = a + 0.098;
    f.paint(dim(m, 0.92 + 0.12 * rnd(i, s)));
    board(f, [[a, y + 0.3, -0.22], [b, y + 0.3, -0.22], [b, y + 0.92, -0.34], [a, y + 0.92, -0.34]], [0, 0.2, 1]);
  }
  f.paint(dim(m, 1.06)).cube(-hw - 0.02, hw + 0.02, y + 0.9, y + 0.98, -0.36, -0.32);
  f.paint(dim(m, 0.88));
  for (const k of [-1, 1]) {
    const i = k * (hw + 0.03);
    f.cube(i - 0.02, i + 0.02, y, y + 0.56, 0.18, 0.25, 3);
    f.bar([i, y + 0.3, 0.2], [i, y + 0.05, -0.38], 0.045);
    f.paint(dim(m, 1.05)).cube(i - 0.055, i + 0.055, y + 0.56, y + 0.585, -0.3, 0.3, 1);
    f.paint(dim(m, 0.88));
  }
}

function slatChair(g: Frame, s: number, y: number, o: number, turn = 0) {
  const f = g.turned(s, o, turn), hw = 0.22;
  f.paint(BRONZE);
  f.cube(-hw, hw, y + 0.42, y + 0.45, -0.21, 0.21, 1);
  for (let i = 0; i < 4; i++) {
    const h = y + 0.53 + i * 0.1, d = -0.22 - i * 0.02;
    board(f, [[-hw, h, d], [hw, h, d], [hw, h + 0.065, d - 0.014], [-hw, h + 0.065, d - 0.014]], [0, 0.2, 1]);
  }
  for (const i of [-hw, hw]) {
    rod(f, [[i, y, 0.2], [i, y + 0.63, 0.18], [i, y + 0.63, -0.25]], 0.016);
    rod(f, [[i, y, -0.27], [i, y + 0.43, -0.2], [i, y + 0.93, -0.31]], 0.016);
  }
}

function dining(f: Frame, s: number, y: number, o: number) {
  const hw = 0.6, hd = 0.38, h = y + 0.8;
  f.paint(WOOD).cube(s - hw, s + hw, h - 0.04, h, o - hd, o + hd);
  f.paint(dim(WOOD, 0.8)).cube(s - hw + 0.05, s + hw - 0.05, h - 0.11, h - 0.04, o - hd + 0.05, o + hd - 0.05, 3);
  for (const i of [-1, 1]) for (const j of [-1, 1]) rod(f, [[s + i * (hw - 0.07), y, o + j * (hd - 0.07)], [s + i * (hw - 0.07), h - 0.04, o + j * (hd - 0.07)]], 0.03);
}

function bags(f: Frame, s: number, y: number, o: number) {
  f.paint(paintOf(0xa88a66)).cube(s - 0.05, s + 0.3, y, y + 0.42, o - 0.5, o - 0.2, 1);
  f.paint(paintOf(0x8f7454)).cube(s, s + 0.26, y + 0.42, y + 0.62, o - 0.46, o - 0.24, 1);
  ([[-0.35, 0.05, 0.36, 0xc9c6bd], [-0.12, 0.12, 0.42, 0xc2a23a], [0.12, 0.02, 0.32, 0x9a4a40], [-0.1, -0.1, 0.5, 0x4f7a4a]] as const).forEach(([dx, dd, h, c]) => {
    f.paint(paintOf(c)).cyl(s + dx, o + dd, y, y + h * 0.7, 0.13, 0.15, 6, false);
    f.cyl(s + dx, o + dd, y + h * 0.7, y + h, 0.15, 0.06, 6);
  });
}

function railLights(f: Frame, a: number, b: number, top: number) {
  const n = 14, o = -0.052, y = top - 0.08;
  f.paint(DARK).front(a, b, y, y + 0.01, o);
  f.paint(sf(SURF.lamp, 0xd8b888));
  for (let j = 0; j < n; j++) f.cyl(lerp(a, b, (j + 0.5) / n), o, y - 0.06, y, 0.02, 0.012, 3, false);
}

const HANGS: [Hang, Hang][] = [[0.6, -0.25], ['ajar', 0], ['sheer', 0.7], ['ajar', 'sheer']];

function furnish(f: Frame, a: number, b: number, y: number, d: number, n: number, kerb: number) {
  const c = (a + b) / 2, back = -d + 0.5, fore = -0.62, h = Craft.frame(f.k, f.e, { base: f.Y });
  const seat = (kind: Craft.SeatKind, s: number, o: number, t: number, clothC?: number, surf?: Surf, width?: number) =>
    Craft.seat(h, [s, y, o], { kind, face: face(t), cloth: clothC === undefined ? undefined : paintOf(clothC), surf, width });
  if (n === 0) {
    patio(f, a + 0.6, y, fore - 0.15, 0x4a3a34, 0.15); patio(f, a + 1.5, y, fore - 0.2, 0x4a3a34, -0.1); patio(f, b - 0.8, y, fore - 0.15, 0x4a3a34, -0.3);
  }
  if (n === 1) {
    seat('folding', a + 0.7, back, 0.5, 0x6d6a64, STEEL);
    const t = -d + 0.95;
    dining(f, c + 0.35, y, t);
    slatChair(f, c - 0.5, y, t - 0.05, 1.35); slatChair(f, c + 1.2, y, t, -1.3); slatChair(f, c + 0.3, y, t - 0.58, 0.1);
    bags(f, b - 0.42, y, fore);
    railLights(f, a, b, y + kerb + 1.0);
  }
  if (n === 3) {
    patio(f, a + 0.45, y, fore - 0.15, 0xb04a3a, 0.12); patio(f, a + 1.2, y, fore - 0.2, 0xb04a3a, -0.08);
    seat('folding', c + 1.0, fore - 0.25, 0.1, 0x4a70aa, STEEL, 0.62);
    seat('folding', b - 0.5, fore - 0.15, -1.25, 0x4a70aa, STEEL, 0.62);
  }
}

function loggia(f: Frame, a: number, b: number, y: number, ceil: number, n: number, d: number, kerb = 0) {
  const c = (a + b) / 2, o = -d;
  floor(f, a, b, y, d);
  if (f.near) lining(f, a, b, y, ceil, d, -RETURN);
  else {
    f.paint(dim(f.fin.inner, 0.95)).front(a, b, y, ceil, o + LIN);
    if (f.k.lod < 2) { f.side(a + 0.03, y, ceil, o, -RETURN, 1); f.side(b - 0.03, y, ceil, o, -RETURN, -1); }
  }
  soffit(f, a, b, ceil, d);
  slider(f, c - 1.05, y, HANGS[n][0], o);
  slider(f, c + 1.05, y, HANGS[n][1], o);
  if (f.k.lod < 2) lantern(f, c, y + 1.86, o, n !== 2);
  railing(f, a, b, y + kerb);
  if (!f.near) return;

  const W = 2.12, top = y + 2.21;
  f.strips(paintOf(0xa89a80), [[c - W - 0.012, c + W + 0.012, top - 0.012, top + 0.012], [c - W - 0.012, c - W + 0.012, y + 0.3, top - 0.012], [c + W - 0.012, c + W + 0.012, y + 0.3, top - 0.012]], o + 0.045);
  f.paint(paintOf(0x3a3632));
  for (const s of [c - W, c + W]) f.disc(s, ceil - 0.12, o + 0.05, 0.042, f.close ? 8 : 4);
  if (!f.close) return;
  furnish(f, a, b, y, d, n, kerb);
}


const asIs = (c: number) => c;

function weathered(s: number, y: number, down: number, salt: number) {
  const streak = noise(s * 3.1, salt) * 0.6 + noise(s * 8, salt + 2) * 0.4;
  const mottle = noise(s * 1.4 + y * 2.1, salt + 5) - 0.5;
  return shade(STUCCO.c, 0.985 - 0.07 * clamp((streak - 0.35) * 2) * clamp(1.15 - down / 1.8) + 0.035 * mottle);
}

function render(f: Frame, a: number, b: number, y0: number, top: (s: number) => number, o: number) {
  const n = Math.round((b - a) / (f.close ? 0.4 : 0.8)), r0 = y0 + 0.19, r1 = y0 + 0.225, rows = f.close ? 2 : 1;
  f.paint(dim(STUCCO, 0.97)).front(a, b, y0, r0, o);
  f.paint(dim(STUCCO, 0.74)).front(a, b, r0, r1, o);
  const cols = Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
  f.sheet(STUCCO, Array.from({ length: rows + 1 }, (_, j) => cols.map((s): V => {
    const hi = top(s), y = lerp(r1, hi, j / rows);
    return [[s, y, o], weathered(s, y, hi - y, 11)];
  })), [0, 0, 1], asIs);
}

const OCHRE = 0xa8864e;
const ochre = (c: number, k: number) => mixc(c, OCHRE, clamp(k));

const rustAt = (s: number, salt: number) => {
  const broad = clamp((noise(s * 1.3, salt) * 0.6 + noise(s * 3.7, salt + 2) * 0.4 - 0.25) * 1.8);
  return 0.1 + 0.5 * broad + 0.4 * clamp((rnd(Math.round(s * 10), salt + 4) - 0.3) * 1.6) * (0.4 + 0.6 * broad);
};

function stoneFace(f: Frame, m: Surf, a: number, b: number, y0: number, y1: number, o: number, amount: number, reach: number, salt: number) {
  const H = y1 - y0, n = Math.max(3, Math.round((b - a) / (f.close ? 0.16 : 0.5)));
  const cols = Array.from({ length: n + 1 }, (_, i) => {
    const s = lerp(a, b, i / n);
    return { s, base: 0.08 * noise(s * 0.9, salt + 9) + 0.15 * noise(s * 2.1 + y1 * 3, salt + 5), d: drip(s * 0.45, Math.max(reach, H * 0.5), salt) };
  });
  f.sheet(m, [y0, y1].map((y, j) => cols.map(({ s, base, d }): V => [[s, y, o], base + (j ? 0 : 0.08 * amount) + amount * dripAt(d, y1 - y)])), [0, 0, 1], (k) => grime(m.c, k));
}

function course(f: Frame, m: Surf, a: number, b: number, y0: number, y1: number, back: number, o: number, salt: number, skip = 0) {
  f.paint(dim(m, 0.95));
  if (!f.near) { f.box(a, b, y0, y1, back, o, skip | 12); return; }
  if (!(skip & 1)) f.flat(a, b, y0, back, o, -1);
  f.flat(a, b, y1, back, o);
  stoneFace(f, m, a, b, y0, y1, o, 0.45, (y1 - y0) * 1.2, salt);
}

function slab(f: Frame, a: number, b: number, salt: number) {
  const curb = f.fin.curb, o = 0.03, g0 = F2 - 0.21, g1 = F2 - 0.175, groove = shade(STUCCO.c, 0.6), mean = ochre(curb.c, 0.4);
  f.paint(sf(curb.s, mean));
  if (f.k.lod < 2) f.flat(a, b, F2, -0.3, o);
  if (!f.near) {
    f.paint(STUCCO).box(a, b, C1, g0, -0.3, o, 14);
    if (f.k.lod < 2) f.paint(sf(STUCCO.s, groove)).front(a, b, g0, g1, o);
    f.paint(sf(curb.s, mean)).front(a, b, f.k.lod < 2 ? g1 : g0, F2, o);
    return;
  }
  const n = Math.round((b - a) / (f.close ? 0.1 : 0.6));
  const cols = Array.from({ length: n + 1 }, (_, i) => { const s = lerp(a, b, i / n); return { s, r: rustAt(s, salt) }; });
  const few = Array.from({ length: 9 }, (_, i) => lerp(a, b, i / 8));
  f.sheet(STUCCO, [C1, g0].map((y) => few.map((s): V => [[s, y, o], weathered(s, y, g0 - y, salt)])), [0, 0, 1], asIs);
  f.paint(sf(STUCCO.s, groove)).front(a, b, g0, g1, o);
  f.sheet(curb, [[g1, 0.7], [F2, 1]].map(([y, k]) => cols.map((q): V => [[q.s, y, o], ochre(curb.c, q.r * k)])), [0, 0, 1], asIs);
}

function parapet(f: Frame, L: number, out: number) {
  const { brick, stone } = f.fin;
  const a = PIER, b = L - PIER, n = f.near ? 16 : f.k.lod === 2 ? 4 : 8, o = 0.03, back = -0.32;
  const top = (s: number) => { const t = ((s - a) / (b - a)) * 2 - 1; return END + RISE * (1 - t * t); };
  const S = Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  const run = (s: Surf, y0: number | null, d0: number, y1: number, d1: number, dir: P3, base = 0) =>
    f.sheet(s, [S.map((x): V => [[x, y0 === null ? base : top(x) + y0, d0], 1]), S.map((x): V => [[x, top(x) + y1, d1], 1])], dir);
  if (f.near) render(f, a, b, C2, top, o); else run(STUCCO, null, o, 0, o, [0, 0, 1], C2);
  if (f.k.lod < 2) run(STUCCO, null, back, 0, back, [0, 0, -1], DECK);
  if (out) f.paint(sf(SURF.membrane, 0x3c3e41)).flat(a, b, DECK, back - out - 0.05, back);
  if (f.k.lod === 2) run(CAP, 0, o, 0, back, [0, 1, 0]);
  else {
    const co = o + 0.035, cb = back - 0.03, h = 0.08;
    run(CAP, 0.03, co, 0.03, cb, [0, 1, 0]);
    run(CAP, -h, co, 0.03, co, [0, 0, 1]);
    run(CAP, -h, o, -h, co, [0, -1, 0]);
    if (f.near) {
      run(CAP, -h, cb, 0.03, cb, [0, 0, -1]);
      run(dim(STUCCO, 0.84), -0.17, o + 0.01, -0.145, o + 0.01, [0, 0, 1]);
    }
  }
  f.paint(dim(STUCCO, 0.97));
  if (f.near) f.flat(L / 2 - MID, L / 2 + MID, C2, 0, o, -1); else f.flat(a, b, C2, -0.3, o, -1);
  if (!f.near && f.k.lod < 2) f.paint(dim(STUCCO, 0.72)).front(a, b, C2 + 0.2, C2 + 0.222, o + 0.01);
  for (const [s0, s1] of [[0, PIER], [L - PIER, L]]) {
    const lo = out ? SEAM : DECK, west = s1 === L, face = out ? 0 : o, cheek = out ? -out - 0.5 : back;
    f.paint(brick);
    f.front(s0, s1, out ? SEAM : DECK - 0.3, END, face);
    f.front(s0, s1, DECK, END, back - out, -1);
    f.side(west ? s0 : s0 + 0.005, lo, END, west ? cheek : back - out, face, -1);
    f.side(west ? s1 - 0.005 : s1, lo, END, west ? back - out : cheek, face, 1);
    f.paint(stone);
    if (f.k.lod === 2) f.flat(s0, s1, END, back - out, face); else f.cube(s0 + 0.005, s1 - 0.005, END - 0.02, END + 0.07, back - out - 0.02, face + 0.03);
  }
  if (f.near) f.paint(VINYL).box(L - 0.14, L - 0.09, END - 0.5, END - 0.4, 0, o + 0.05);
}

function shadeBox(f: Frame, L: number, d: number) {
  const a = 0.25, b = L - 0.25, m = L / 2, back = -d - 0.4, lip = -0.12, lo = SEAM + 0.1, hi = C2 + 0.45;
  f.paint(dim(f.fin.inner, 0.7));
  f.side(a, lo, hi, back, lip, 1); f.side(b, lo, hi, back, lip, -1);
  f.side(m, lo, hi, back, lip, -1); f.side(m, lo, hi, back, lip, 1);
  f.front(a, b, lo, hi, back);
  f.flat(a, b, hi, back, lip, -1);
  f.flat(a, b, (C1 + F2) / 2, back, lip);
  f.flat(a, b, (C1 + F2) / 2, back, lip, -1);
}

function plaque(f: Frame, m: number) {
  if (f.k.lod === 2) return;
  const y = SEAM + 0.4, W = 0.66, H = 0.395, X = W - 0.035, o = 0.1, ink = 0xf6f3ea;
  f.paint(VINYL).cube(m - W, m + W, y - H, y + H, 0.06, o);
  f.paint(GREEN).front(m - X, m + X, y - H + 0.035, y + H - 0.035, o + 0.005);
  Signs.lettering(Signs.frame(f.k, f.e), 'Bankier Townhomes', m, y + 0.27, { o: o + 0.005, style: 'flat', face: 'bold', color: 0xffffff, on: GREEN, w: 2 * X - 0.05, h: 0.11, stretch: 0.74, track: 0.02 });
  if (!f.near) return;
  f.paint(IRON); for (const s of [m - 0.2, m + 0.2]) f.box(s - 0.02, s + 0.02, y + 0.1, y + 0.25, 0, 0.06, 3);
  const line = (text: string, x0: number, x1: number, top: number, bot: number, fg = ink, bg = GREEN.c, lines?: string[]) =>
    f.k.signs.push({ text, lines, p: f.p(m + (x0 + x1) / 2, y + (top + bot) / 2, o + 0.012), nx: f.e.nx, nz: f.e.nz, w: x1 - x0, h: top - bot, fg, bg, serif: true, lit: false });
  line('621-623 E. Green', -X, X, 0.175, 0.12, GREEN.c, 0xe8e4d8);
  line('Four Bedroom Apartments', -X, X, 0.12, 0.05);
  line('Ethernet', -X, 0, 0.05, -0.09, ink, GREEN.c, ['• Ethernet', '• 3 Full Baths']);
  line('Jacuzzi', 0, X, 0.05, -0.09, ink, GREEN.c, ['• Jacuzzi', '• W/D in Units']);
  line('• 2 Story Unit', -X, X, -0.09, -0.155);
  line('www.bankierapts.com', -X, X, -0.155, -0.23);
  line('Bankier Apartments 217-328-3770', -X, X, -0.23, -H + 0.035);
}

function facade(wall: Frame) {
  const out = outset(), f = wall.moved(out), d = D + out;
  const { brick, stone, inner } = f.fin;
  const L = f.e.len, m = L / 2, bays = [[PIER, m - MID], [m + MID, L - PIER]];
  const kerb = out && hasModelledFront(SHOPS[0]) ? 0.08 : 0;
  f.paint(brick).box(m - MID, m + MID, out ? SEAM : 4.3, C2, -RETURN, 0, 3);
  f.paint(inner);
  f.side(m - MID, 4.3, C2, -d, -RETURN, -1); f.side(m + MID, 4.3, C2, -d, -RETURN, 1);
  if (f.near) shadeBox(f, L, d);
  if (out) f.paint(dim(stone, 0.8)).flat(0, L, SEAM + 0.005, -out - 0.05, 0, -1);

  bays.forEach(([a, b], i) => {
    course(f, stone, a, b, SEAM, F1 + kerb, -0.3, 0.03, 2 + i, kerb ? 1 : 0);
    if (kerb) f.paint(dim(stone, 0.85)).front(a, b, F1, F1 + kerb, -0.3, -1);
    slab(f, a, b, 20 + i);
    loggia(f, a, b, F1, C1, i, d, kerb);
    loggia(f, a, b, F2, C2, i + 2, d);
  });

  if (f.k.lod < 2) for (const y of [F1 + 0.56, F2 + 0.56]) for (const [a, b] of [[0.01, PIER], [m - MID, m + MID], [L - PIER, L - 0.01]]) {
    const s0 = a - (a > 0.1 ? 0.022 : 0), s1 = b + (b < L - 0.1 ? 0.022 : 0), face = 0.015;
    f.paint(dim(stone, 0.95));
    if (!f.near) { f.box(s0, s1, y, y + 0.2, -RETURN, face); continue; }
    f.flat(s0, s1, y, -RETURN, face, -1); f.flat(s0, s1, y + 0.2, -RETURN, face);
    f.side(s0, y, y + 0.2, -RETURN, face, -1); f.side(s1, y, y + 0.2, -RETURN, face, 1);
    stoneFace(f, stone, s0, s1, y, y + 0.2, face, 0.4, 0.3, a * 3 + y);
  }
  f.k.castLight(f.p((bays[1][0] + bays[1][1]) / 2, F1 + 1.3, -d + 0.5), { color: 0xffd9a8, intensity: 0.8, range: 4 });
  parapet(f, L, out);
  if (!hasModelledFront(SHOPS[0])) eastShop(wall);
  if (!hasModelledFront(SHOPS[1])) westShop(wall);
  plaque(f, m);
}


const SPLIT = 6.56, EAST_G = -0.247, WEST_G = -0.207, GLASS_O = 0.285;
const BRONZE_FRAME = paintOf(0x3a3330), JAMB = sf(SURF.concrete, 0xd6cbb6);

function shopPier(f: Frame, a: number, b: number, g: number, skip = 0) {
  const top = g + 1.0;
  if (f.k.lod === 2) { f.paint(f.fin.brick).front(a, b, top, SEAM, STAND); f.paint(f.fin.stone).front(a, b, g - 0.4, top, STAND); return; }
  f.paint(f.fin.brick).box(a, b, top, SEAM, 0, STAND, skip | 3);
  f.paint(dim(f.fin.stone, 0.97)).box(a, b, g - 0.4, top, 0, STAND + 0.012, skip | 1);
}

function corbel(f: Frame, a: number, b: number) {
  if (f.k.lod === 2) return;
  f.paint(f.fin.brick).box(a, b, SEAM - 0.16, SEAM, STAND, STAND + 0.06, 2);
  f.paint(dim(f.fin.brick, 0.96)).box(a, b, SEAM - 0.25, SEAM - 0.16, STAND, STAND + 0.03, 2);
}

function eastShop(f: Frame) {
  const g = EAST_G, a = 0.52, b = 6.24, top = g + 3.5;
  shopPier(f, 0, a, g);
  shopPier(f, b, SPLIT, g, 8);
  f.paint(f.fin.brick);
  if (f.k.lod === 2) f.front(a, b, top - 0.02, SEAM, STAND); else f.box(a, b, top - 0.02, SEAM, 0, STAND, 14);
  corbel(f, a + 0.1, b - 0.1);
  if (f.k.lod === 2) return;
  if (!f.near) return;
  f.paint(paintOf(0x6e6a62)).box(0.1, 0.14, g - 0.1, g + 0.95, STAND, STAND + 0.06, 3);
  f.box(0.08, 0.16, g + 0.5, g + 0.58, STAND, STAND + 0.09);
}

function westShop(f: Frame) {
  const g = WEST_G, u = (x: number) => SPLIT + x, a = u(0.572), b = u(6.118), head = g + 3.2, L = f.e.len, lintel = head + 0.22;
  shopPier(f, SPLIT, a, g, 4);
  shopPier(f, b, L, g);
  f.paint(f.fin.brick).box(a, b, lintel, SEAM, 0, STAND, 15);
  f.paint(f.fin.stone);
  if (f.k.lod === 2) f.front(SPLIT - 0.32, b, head, lintel, STAND + 0.012); else f.box(SPLIT - 0.32, b, head, lintel, 0, STAND + 0.012, 2);
  corbel(f, u(0.4), b - 0.08);
  if (f.k.lod === 2) return;
  f.paint(JAMB);
  for (const [x0, x1] of [[3.469, 3.689], [4.778, 4.998]]) f.box(u(x0) - 0.01, u(x1) + 0.005, g - 0.4, head, 0.2, STAND, 3);
  const e0 = u(1.97), e1 = u(3.469), tr = g + 2.25, o = 0.36;
  f.paint(BRONZE_FRAME);
  f.box(e0 - 0.04, e0 + 0.04, g, head, 0.25, o + 0.04, 3);
  f.box(e0 + 0.5, e0 + 0.56, g, tr, 0.25, o, 3);
  f.front(e0 + 0.56, e1, g + 0.95, g + 1.03, o);
  const r0 = u(3.689), r1 = u(4.778);
  f.paint(paintOf(0x8c8070)).box(r0, r1, tr + 0.04, head, 0.2, 0.42, 14);
  f.paint(BRONZE_FRAME);
  f.front(r0, r0 + 0.14, g + 0.1, tr, o); f.front(r1 - 0.14, r1, g + 0.1, tr, o);
  f.front(r0 + 0.14, r1 - 0.14, g + 0.1, g + 0.35, o); f.front(r0 + 0.14, r1 - 0.14, tr - 0.14, tr + 0.04, o);
  f.front(r0 + 0.14, r1 - 0.14, g + 1.0, g + 1.08, o);
  susuruSign(Signs.frame(f.k, f.e), (a + b) / 2 + 0.1, lintel + 0.55, STAND);
  if (!f.near) return;
  f.paint(paintOf(0xa8322a)).disc(b - 0.75, lintel + 0.14, STAND + 0.07, 0.09, 10);
  f.tube([[b - 0.75, lintel + 0.14, STAND], [b - 0.75, lintel + 0.14, STAND + 0.07]], 0.09, 10);
  const fc = (b + L) / 2;
  f.paint(paintOf(0x3c3a38)).tube([[fc, g + 0.55, STAND], [fc, g + 0.55, STAND + 0.16]], 0.05, 8);
  f.tube([[fc, g + 0.55, STAND + 0.14], [fc, g + 0.55, STAND + 0.19]], 0.075, 8);
  f.disc(fc, g + 0.55, STAND + 0.19, 0.075, 8);
  Signs.lettering(Signs.frame(f.k, f.e), '621E SUITE-A', (a + e0) / 2, g + 2.72, { o: GLASS_O, style: 'flat', face: 'condensed', color: 0xf2f0ea, w: 1.1, h: 0.2 });
}


function coping(f: Frame, a: number, b: number, lip = 0, h = 0.4) {
  const brick = f.fin.brick, y = DECK + h, t = -0.3, o = lip ? 0.012 : 0;
  f.paint(brick).front(a, b, lip ? DECK - 0.3 : DECK, y, o);
  f.paint(dim(brick, 0.8)).front(a, b, DECK, y, t, -1);
  f.paint(CAP);
  if (f.k.lod === 2) { f.flat(a, b, y, t, o); return; }
  f.box(a, b, y - 0.06, y + 0.03, t - 0.03, o + lip);
  f.front(a, b, y - 0.06, y + 0.03, t - 0.03, -1);
}

const REAR_HANGS: [Hang, Hang][] = [[0.8, 0.6], [0.7, 0.9], [0.9, 0.7], [0.6, 0.8]];

function rearBalcony(f: Frame, c: number, cell: number) {
  const a = c - 2.3, b = c + 2.3, d = 1.2;
  if (f.k.lod === 2) f.paint(STUCCO).front(a, b, C1, F2, 0.03);
  else {
    f.paint(dim(f.fin.stone, 0.95)).beam(a, b, 4.3, F1, -0.3, 0.03);
    f.paint(STUCCO).box(a, b, C1, F2, f.near ? 0.03 : -0.3, 0.03, f.near ? 13 : 12);
  }
  [[F1, C1], [F2, C2]].forEach(([y, ceil], i) => {
    const n = cell * 2 + i;
    floor(f, a, b, y, d);
    soffit(f, a, b, ceil, d, false);
    if (f.near) lining(f, a, b, y, ceil, d, 0, false);
    slider(f, c - 1.08, y, REAR_HANGS[n][0], -d, false); slider(f, c + 1.08, y, REAR_HANGS[n][1], -d, false);
    railing(f, a, b, y, false);
  });
}

function rear(f: Frame) {
  coping(f, 0, f.e.len - 0.3, 0.03);
  [3.5, 9.9].forEach((s, i) => rearBalcony(f, s, i));
}

function stripe(f: Frame, s0: number, d0: number, s1: number, d1: number, w: number, lift = 0) {
  const l = Math.hypot(s1 - s0, d1 - d0), ns = (-(d1 - d0) / l) * w / 2, nd = ((s1 - s0) / l) * w / 2, y = DECK + 0.02 + lift;
  f.poly([[s0 + ns, y, -(d0 + nd)], [s1 + ns, y, -(d1 + nd)], [s1 - ns, y, -(d1 - nd)], [s0 - ns, y, -(d0 - nd)]], 0, 1, 0);
}

const CONDENSERS = [[8.0, 10.3], [2.3, 10.6], [1.4, 12.4], [11.6, 19.5], [1.9, 19.6]];
const SKYLIGHTS = [[10.5, 9.2], [4.3, 9.2], [8.9, 17.3], [4.3, 16.9]];

function roof(f: Frame) {
  f.paint(ROOFPALE);
  stripe(f, 10.4, 2.8, 10.4, 6.0, 0.7);
  stripe(f, 9.0, 4.4, 11.8, 4.4, 0.7, 0.008);
  const W = [[8.0, 1.8], [7.0, 5.6], [5.6, 3.4], [3.4, 6.4], [2.2, 2.4]];
  for (let i = 0; i < 4; i++) {
    const [s0, d0] = W[i], [s1, d1] = W[i + 1], l = Math.hypot(s1 - s0, d1 - d0), x = ((s1 - s0) / l) * 0.2, z = ((d1 - d0) / l) * 0.2;
    stripe(f, s0 - (i ? x : 0), d0 - (i ? z : 0), s1 + (i < 3 ? x : 0), d1 + (i < 3 ? z : 0), 0.7, 0.004 * i);
  }
  f.flat(12.2, 12.8, DECK + 0.02, -29.8, -0.4);
  f.paint(dim(ROOFPALE, 0.8));
  f.flat(0.4, 0.75, DECK + 0.02, -29.8, -0.4); f.flat(0.75, 12.2, DECK + 0.02, -0.75, -0.4); f.flat(0.75, 12.2, DECK + 0.02, -29.8, -29.45);
  const far = f.k.lod === 2;
  if (far) {
    f.paint(sf(SURF.glass, 0x4a545c));
    for (const [s, d0] of SKYLIGHTS) f.flat(s - 0.5, s + 0.5, DECK + 0.05, -(d0 + 4.9), -(d0 - 0.5));
  } else for (const [s, d0] of SKYLIGHTS) for (let i = 0; i < 3; i++) {
    const o = -(d0 + i * 2.2), w = 0.5;
    f.paint(sf(SURF.glass, 0x4a545c));
    f.flat(s - w, s + w, DECK + 0.26, o - w, o + w);
    f.paint(paintOf(0x9a9a96)).cube(s - w, s + w, DECK, DECK + 0.26, o - w, o + w, 3);
  }
  f.paint(paintOf(0xa4a6a4));
  const run = (a: number, b: number, d0: number, d1: number) => far ? f.flat(a, b, DECK + 0.06, -d1, -d0) : f.cube(a, b, DECK + 0.1, DECK + 0.55, -d1, -d0, 1);
  run(9.5, 12.6, 28.3, 28.9);
  run(2.3, 6.0, 29.3, 29.9);
  run(2.3, 2.9, 24.4, 29.3);
  if (far) return;
  if (f.k.lod === 1) for (const [s, d] of CONDENSERS) f.cube(s - 0.4, s + 0.4, DECK, DECK + 0.8, -d - 0.4, -d + 0.4, 1);
  f.paint(paintOf(0x5e5048)).cube(5.9, 7.1, DECK, DECK + 1.6, -30.0, -27.6, 1);
}

function fittings(k: SiteKit) {
  const N = k.wall('N');
  if (!N || k.lod > 0) return;
  const on = (s: number, d: number): [number, number] => { const p = N.at(s, 0, -d); return [p[0], p[2]]; };
  const o = { y: DECK, along: N };
  for (const [s, d] of CONDENSERS) P.condenser(k, ...on(s, d), o);
  for (const [s, d] of [[4.6, 24.0], [4.7, 25.4]]) P.roofVent(k, ...on(s, d), o);
  for (const [s, d] of [[6.4, 6.8], [7.0, 7.4], [6.8, 9.1]]) P.roofVent(k, ...on(s, d), { ...o, kind: 'stack', h: 0.5 });
}

export default site({
  id: 'osm:way/265508793',
  style(st) {


    if (SHOPS.every(hasModelledFront) && outset()) { st.wall = material('brick_blend', '#bc6a4c', st.wall); if (st.ground) st.ground = { ...st.ground, wall: { ...st.wall } }; }
    st.trimGiven = true; st.cornice = 0.01; st.bands = false; st.parapet = 0; st.plinthH = 0;
  },
  arrange(_city, model) {
    for (const w of model.detail![0].walls) {
      w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] };
      w.fit.crossings.push([0, w.e.len]);
      for (const p of w.fit.panels) p.wall = { ...(w.e.nz < -0.9 ? model.detail![0].style.wall : LINING) };
    }
  },
  draw(k) {
    if (k.index !== 0) return;
    const fin = finish(k.detail.style.wall);
    for (const w of k.detail.walls) {
      const e = w.e, f = new Frame(k, e, fin);
      if (e.nz < -0.9) { facade(f); roof(f); }
      else if (e.nz > 0.9) rear(f);
      else if (e.nx > 0.9) coping(f, 0, e.len - 0.32);
      else if (e.nx < -0.9) coping(f, 0.32, e.len - 0.3);
    }
  },
  build: fittings,
});
