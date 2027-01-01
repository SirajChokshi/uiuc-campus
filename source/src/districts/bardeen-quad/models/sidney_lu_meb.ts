import { M, PANE, SURFACES, TILE, mat, mix, rect, shade, tint, type Edge, type Kit, type Mat, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { E, N, S, W, doorsOn, take, turned } from './_shared.ts';

const X0 = 161.8, X1 = 235.6, Z0 = -375.8, Z1 = -357.7, H = 15.3;
const A0 = -380.6, A1 = -360, AX = 262.6, AH = 19.5;

const clay = mat('brick', 0x8a5c46);
const ashlar = mat('plain', 0xcfc4ae, { r: 0.8 });
const stoneD = mat('plain', 0xa89e8a, { r: 0.85 });
const glass = mat('glass', 0x4c5a5c, { r: 0.1, m: 0.45 });
const blind = mat('glass', 0x93ab9e, { r: 0.5, m: 0.1 });
const fr = mat('plain', 0xb4bbb8, { r: 0.55, m: 0.2 });
const steel = mat('plain', 0x8d9194, { r: 0.6, m: 0.3 });
const screen = mat('plain', 0x6e7276, { r: 0.55, m: 0.3 });
const screenD = mat('plain', 0x4a4d51, { r: 0.6, m: 0.3 });
const membrane = mat('concrete', 0xc9c7c2);
const grey = mat('concrete', 0x8f8d8c);
const greyL = mat('concrete', 0xb4b2ae);
const paving = mat('concrete', 0xb3afa6);
const concD = mat('concrete', 0x8e8a82);
const dark = mat('plain', 0x2a2b2c, { r: 0.8 });
const unit = mat('plain', 0xa4a6a4, { r: 0.5, m: 0.3 });
const lampM = mat('plain', 0xffe8c8, { glow: 2.6 });


type R = [number, number, number, number];
type F = number | [number, number, number, number];

const hash = (a: number, b = 0, c = 0) => { const s = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return s - Math.floor(s); };
const lin = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const glow = (m: Mat, g: number): Mat => ({ ...m, glow: g });

class Draw {
  k: Kit;
  g = 0;
  onWall = false;
  constructor(k: Kit) { this.k = k; }
  get hi() { return this.k.hi; }
  get mid() { return this.k.mid; }
  get lo() { return this.k.lo; }

  poly(m: Mat, p: V3[], f: F = 1, uv?: [number, number][], layer?: number, tilt?: V3) {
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
    if (this.onWall && Math.abs(nx) > 0.99 && Math.abs(p[0][2] - p[1][2]) + Math.abs(p[1][2] - p[2][2]) < 0.45) tilt = [0, 0, 2.5];
    const t = tilt ? [nx + tilt[0], ny + tilt[1], nz + tilt[2]] : [nx, ny, nz];
    const w = k.world([t[0], t[1], t[2]]), wl = Math.hypot(w[0] - o[0], w[1] - o[1], w[2] - o[2]);
    const N3 = [(w[0] - o[0]) / wl, (w[1] - o[1]) / wl, (w[2] - o[2]) / wl];
    const cr = lin((m.c >> 16) & 255), cg = lin((m.c >> 8) & 255), cb = lin(m.c & 255);
    const s = 1 / TILE[m.s], flat = Math.abs(ny) > 0.999, hl = Math.hypot(nx, nz) || 1;
    const tx = flat ? 1 : nz / hl, tz = flat ? 0 : -nx / hl;
    const bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx;
    const L = layer ?? SURFACES[m.s], r = m.r ?? (m.s === 'glass' ? 0.12 : 0.85), me = m.m ?? (m.s === 'glass' ? 0.55 : 0);
    const base = B.count, down = ny < -0.5 ? 0.82 : 1;
    for (let i = 0; i < p.length; i++) {
      const q = p[i], W3 = k.world(q), e = (typeof f === 'number' ? f : f[i]) * down;
      B.pos.push(W3[0], k.sink && W3[1] < -2.9 + k.sink ? W3[1] - k.sink : W3[1], W3[2]); B.nor.push(N3[0], N3[1], N3[2]);
      if (uv) B.uv.push(uv[i][0], uv[i][1]);
      else B.uv.push((q[0] * tx + q[2] * tz) * s, (q[0] * bx + q[1] * by + q[2] * bz) * s);
      B.col.push(cr * e, cg * e, cb * e); B.srf.push(L, r, me, m.glow ?? 0);
    }
    for (let i = 1; i < p.length - 1; i++) B.idx.push(base, base + i, base + i + 1);
  }
  to(m: Mat, p: V3[], to: V3, f: F = 1) {
    const [a, b, c] = p, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const d = (uy * vz - uz * vy) * to[0] + (uz * vx - ux * vz) * to[1] + (ux * vy - uy * vx) * to[2];
    if (d >= 0) this.poly(m, p, f);
    else this.poly(m, [...p].reverse(), typeof f === 'number' ? f : ([...f].reverse() as F));
  }
  face(m: Mat, x0: number, y0: number, x1: number, y1: number, z = 0, f: number | [number, number] = 1) {
    if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) return;
    const [lo, hi] = typeof f === 'number' ? [f, f] : f;
    this.poly(m, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [lo, lo, hi, hi]);
  }
  wall(m: Mat, x0: number, y0: number, x1: number, y1: number, z = 0, f = 1) {
    const g = this.g, top = g + 1.6, at = (y: number) => f * (0.72 + 0.28 * Math.min(1, Math.max(0, (y - g) / 1.6)));
    if (this.lo || y0 >= top) return this.face(m, x0, y0, x1, y1, z, f);
    if (y0 < g - 0.05 && y1 > g) { this.face(m, x0, y0, x1, g, z, at(g)); y0 = g; }
    if (y1 > top + 0.05) { this.face(m, x0, y0, x1, top, z, [at(y0), f]); this.face(m, x0, top, x1, y1, z, f); }
    else this.face(m, x0, y0, x1, y1, z, [at(y0), at(y1)]);
  }
  box(m: Mat, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'b', top: Mat = m, f = 1) {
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
  out(m: Mat, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, skip = 'n') {
    if (this.lo) return this.face(m, x0, y0, x1, y1, z0 + Math.max(0.08, (z1 - z0) * 0.6));
    this.box(m, x0, y0, z0, x1, y1, z1, this.hi ? skip : skip + 'b');
  }
  ease(m: Mat, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, e = 0.025, ends = true) {
    if (!this.hi) return this.out(m, x0, y0, x1, y1, z0, z1);
    const zc = z1 - e;
    this.face(m, x0, y0 + e, x1, y1 - e, z1);
    this.poly(m, [[x0, y1 - e, z1], [x1, y1 - e, z1], [x1, y1, zc], [x0, y1, zc]], 1.06);
    this.poly(m, [[x0, y1, zc], [x1, y1, zc], [x1, y1, z0], [x0, y1, z0]]);
    this.poly(m, [[x0, y0, zc], [x1, y0, zc], [x1, y0 + e, z1], [x0, y0 + e, z1]], 0.8);
    this.poly(m, [[x0, y0, z0], [x1, y0, z0], [x1, y0, zc], [x0, y0, zc]], 0.8);
    if (ends) {
      this.poly(m, [[x0, y0, z0], [x0, y0, zc], [x0, y0 + e, z1], [x0, y1 - e, z1], [x0, y1, zc], [x0, y1, z0]], 0.92);
      this.poly(m, [[x1, y1, z0], [x1, y1, zc], [x1, y1 - e, z1], [x1, y0 + e, z1], [x1, y0, zc], [x1, y0, z0]], 0.92);
    }
  }
  under(m: Mat, x0: number, x1: number, y: number, h: number, z = 0, f = 0.62, base = 1) {
    if (this.hi) this.face(m, x0, y - h, x1, y, z + 0.006, [base, f]);
  }
  reveal(m: Mat, x0: number, y0: number, x1: number, y1: number, z: number, d: number, skip = '', deep = 0.6) {
    const b = z - d, o = 0.9;
    if (!skip.includes('l')) this.poly(m, [[x0, y0, z], [x0, y0, b], [x0, y1, b], [x0, y1, z]], [o, deep, deep * 0.85, o * 0.9]);
    if (!skip.includes('r')) this.poly(m, [[x1, y0, b], [x1, y0, z], [x1, y1, z], [x1, y1, b]], [deep, o, o * 0.9, deep * 0.85]);
    if (!skip.includes('t')) this.poly(m, [[x0, y1, b], [x1, y1, b], [x1, y1, z], [x0, y1, z]], [deep * 0.8, deep * 0.8, o * 0.85, o * 0.85]);
    if (!skip.includes('b')) this.poly(m, [[x0, y0, z], [x1, y0, z], [x1, y0, b], [x0, y0, b]], [1, 1, deep + 0.15, deep + 0.15]);
  }
  skin(m: Mat, [x0, y0, x1, y1]: R, holes: R[], z = 0, f = 1) {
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
    for (const r of [...done, ...open]) this.wall(m, r[0], r[1], r[2], r[3], z, f);
  }
  pane(m: Mat, x0: number, y0: number, x1: number, y1: number, z: number, cell: number, room: R = [x0, y0, x1, y1], f: number | [number, number] = 1, jit = 0) {
    if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) return;
    const cu = cell & 3, cv = cell >> 2, [a, b, c, d] = room;
    const U = (x: number) => (cu + 0.03 + (0.94 * (x - a)) / (c - a)) / 4, V = (y: number) => (cv + 0.03 + (0.94 * (y - b)) / (d - b)) / 4;
    const [lo, hi] = typeof f === 'number' ? [f, f] : f;
    const tilt: V3 | undefined = jit ? [(hash(x0, y0, 1) - 0.5) * jit, (hash(x0, y0, 2) - 0.5) * jit, 0] : undefined;
    this.poly(m, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [lo, lo, hi, hi], [[U(x0), V(y0)], [U(x1), V(y0)], [U(x1), V(y1)], [U(x0), V(y1)]], PANE, tilt);
  }
  post(m: Mat, x: number, y0: number, y1: number, z: number, w = 0.08, d = 0.08) {
    if (this.hi) this.box(m, x - w / 2, y0, z, x + w / 2, y1, z + d, 'ntb');
    else if (this.mid) this.face(m, x - w * 0.7, y0, x + w * 0.7, y1, z + 0.05);
  }
  bar(m: Mat, x0: number, x1: number, y: number, z: number, w = 0.08, d = 0.06) {
    if (this.hi) this.box(m, x0, y - w / 2, z, x1, y + w / 2, z + d, 'new');
    else if (this.mid) this.face(m, x0, y - w * 0.7, x1, y + w * 0.7, z + 0.06);
  }
  rod(m: Mat, a: V3, b: V3, w = 0.05) {
    const t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(t[0], t[1], t[2]) || 1;
    const T = t.map((v) => v / l), ref = Math.abs(T[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    const X = (p: number[], q: number[]) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    const nz = (p: number[]) => { const n = Math.hypot(p[0], p[1], p[2]); return p.map((v) => v / n); };
    const s = nz(X(T, ref)), u = X(s, T), h = w / 2;
    const off = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [0, 1, 2].map((c) => (s[c] * i + u[c] * j) * h));
    const at = (p: V3, i: number): V3 => [p[0] + off[i][0], p[1] + off[i][1], p[2] + off[i][2]];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, n: V3 = [off[i][0] + off[j][0], off[i][1] + off[j][1], off[i][2] + off[j][2]];
      this.to(m, [at(a, i), at(a, j), at(b, j), at(b, i)], n);
    }
  }
  rail(a: V3, b: V3, h = 0.95, pickets = 0, m = steel) {
    if (this.lo) return;
    const up = (t: number, y: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + y, a[2] + (b[2] - a[2]) * t];
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(len / 1.8));
    this.rod(m, up(0, h), up(1, h), 0.055);
    for (let i = 0; i <= n; i++) this.rod(m, up(i / n, -0.2), up(i / n, h), 0.05);
    if (!this.hi) return;
    if (!pickets) { this.rod(m, up(0, h * 0.5), up(1, h * 0.5), 0.035); return; }
    this.rod(m, up(0, 0.12), up(1, 0.12), 0.04);
    const c = Math.round(len / pickets), dx = (b[0] - a[0]) / len, dz = (b[2] - a[2]) / len;
    for (let i = 1; i < c; i++) {
      const p = up(i / c, 0.12), q = up(i / c, h), e = 0.014;
      const P: V3[] = [[p[0] - dx * e, p[1], p[2] - dz * e], [p[0] + dx * e, p[1], p[2] + dz * e], [q[0] + dx * e, q[1], q[2] + dz * e], [q[0] - dx * e, q[1], q[2] - dz * e]];
      this.poly(m, P, 0.9); this.poly(m, [...P].reverse(), 0.9);
    }
  }
}

const room = (s: number) => 6 + Math.floor(hash(s, 7.1) * 8);

function lightOf(m: Mat, s: number, share: number): Mat {
  const r = hash(s, 3.3);
  if (r > share) return m;
  const v = hash(s, 9.7);
  return glow(m, 0.5 + v * 0.8);
}

function light(d: Draw, x0: number, y0: number, x1: number, y1: number, z: number, g: Mat, cell: number, rm: R, drop: number, tone: number) {
  const yb = y1 - (y1 - y0) * drop;
  if (drop < 0.98) d.pane(g, x0, y0, x1, yb, z, cell, rm, [0.85, drop > 0.02 ? 0.7 : 0.95]);
  if (drop > 0.02) {
    const b = g.glow ? glow(blind, g.glow * 0.6) : blind;
    d.face(b, x0, drop < 0.98 ? yb : y0, x1, y1, z, [tone * 1.02, tone * 0.86]);
    if (d.hi && drop < 0.98) d.face(fr, x0, yb - 0.03, x1, yb, z + 0.01, 0.8);
  }
}

function win(d: Draw, x0: number, y0: number, x1: number, y1: number, z: number, cols: number, seed: number, o: { blinds?: number; lit?: number; cheap?: boolean } = {}) {
  const g = lightOf(glass, seed, o.lit ?? 0.4), cell = room(seed), rm: R = [x0, y0 - 0.3, x1, y1 + 0.2];
  const share = o.blinds ?? 0.62, w = (x1 - x0) / cols, yt = y1 - (y1 - y0) * 0.22;
  const mood = hash(seed, 1.9);
  if (d.lo) {
    const shut = mood < share;
    d.face(shut ? (g.glow ? glow(blind, g.glow * 0.6) : blind) : g, x0, y0, x1, y1, z, shut ? 0.92 : 1.1);
    return;
  }
  for (let i = 0; i < cols; i++) {
    const a = x0 + i * w, b = a + w, r = hash(seed, i, 4.4), r2 = hash(seed, i, 5.5), tone = 0.94 + r2 * 0.1;
    const drop = mood < share * 0.55 ? (r < 0.85 ? 1 : 0.3 + r2 * 0.5) : mood < share + 0.25 ? (r < share ? 0.35 + r2 * 0.65 : 0) : r < 0.2 ? 0.4 : 0;
    if (d.hi && !o.cheap) {
      light(d, a, y0, b, yt, z, g, cell, rm, drop, tone);
      light(d, a, yt, b, y1, z, g, cell, rm, drop > 0 || r2 < 0.3 ? 1 : 0, tone * 0.95);
    } else light(d, a, y0, b, y1, z, g, cell, rm, drop, tone);
  }
  if (!d.hi || o.cheap) {
    const zz = z + 0.04, t = d.hi ? 0.045 : 0.06;
    for (let i = 1; i < cols; i++) d.face(fr, x0 + i * w - t, y0, x0 + i * w + t, y1, zz);
    d.face(fr, x0, yt - t, x1, yt + t, zz + 0.01);
    if (d.hi) { d.face(fr, x0, y0, x0 + 0.08, y1, zz); d.face(fr, x1 - 0.08, y0, x1, y1, zz); d.face(fr, x0, y0, x1, y0 + 0.08, zz); d.face(fr, x0, y1 - 0.08, x1, y1, zz, 0.7); }
    return;
  }
  const f = 0.08;
  d.box(fr, x0, y0, z, x0 + f, y1, z + 0.07, 'ntbw', fr, 0.9);
  d.box(fr, x1 - f, y0, z, x1, y1, z + 0.07, 'ntbe', fr, 0.9);
  d.box(fr, x0 + f, y0, z, x1 - f, y0 + f, z + 0.07, 'newb');
  d.box(fr, x0 + f, y1 - f, z, x1 - f, y1, z + 0.07, 'newt', fr, 0.72);
  for (let i = 1; i < cols; i++) d.post(fr, x0 + i * w, y0 + f, y1 - f, z, 0.08, 0.08);
  d.bar(fr, x0 + f, x1 - f, yt, z, 0.07, 0.065);
}

function door(d: Draw, c: number, y: number, w: number, h: number, z: number, m: Mat, o: { leaves?: number; side?: number; top?: number } = {}) {
  const n = o.leaves ?? 2, sd = o.side ?? 0, tr = o.top ?? 0, x0 = c - w / 2 - sd, x1 = c + w / 2 + sd, y1 = y + h + tr;
  const g = glow(mat('glass', 0x56625f, { r: 0.1, m: 0.4 }), 0.9), rm: R = [x0 - 0.4, y, x1 + 0.4, y1 + 0.3];
  d.pane(g, x0, y, x1, y1, z, 9, rm, [0.9, 0.8]);
  if (d.lo) return;
  const lw = w / n, xs = [x0, ...(sd ? [c - w / 2] : []), ...Array.from({ length: n - 1 }, (_, i) => c - w / 2 + lw * (i + 1)), ...(sd ? [c + w / 2] : []), x1];
  if (!d.hi) {
    for (const x of xs) d.face(m, x - 0.07, y, x + 0.07, y1, z + 0.05);
    d.face(m, x0, y + h - 0.07, x1, y + h + 0.07, z + 0.06);
    return;
  }
  for (const x of xs) d.post(m, x, y, y1, z, 0.1, 0.1);
  d.bar(m, x0, x1, y + h, z, 0.1, 0.1);
  if (tr) d.bar(m, x0, x1, y1 - 0.04, z, 0.08, 0.1);
  d.bar(m, x0, x1, y + 0.05, z, 0.1, 0.08);
  for (let i = 0; i < n; i++) {
    const a = c - w / 2 + i * lw + 0.05, b = a + lw - 0.1;
    d.box(m, a, y + 0.1, z, a + 0.07, y + h - 0.05, z + 0.06, 'ntbw', m, 0.9);
    d.box(m, b - 0.07, y + 0.1, z, b, y + h - 0.05, z + 0.06, 'ntbe', m, 0.9);
    d.box(m, a + 0.07, y + 0.1, z, b - 0.07, y + 0.28, z + 0.06, 'newb', m, 0.9);
    d.box(m, a + 0.07, y + h - 0.13, z, b - 0.07, y + h - 0.05, z + 0.06, 'newt', m, 0.9);
    d.box(steel, a + 0.07, y + 1.0, z + 0.06, b - 0.07, y + 1.05, z + 0.12, 'n');
  }
}

const entryHole = (u: number, g: number): R => [u - 1.0, g, u + 1.0, g + 2.5];
function entry(d: Draw, u: number, g: number, z = 0, depth = 0.3) {
  const [x0, , x1, y1] = entryHole(u, g), gz = d.hi ? z - depth : z + 0.05;
  if (d.hi) {
    d.reveal(ashlar, x0, g - 0.4, x1, y1, z, depth, 'b');
    d.box(paving, x0, g - 0.6, gz, x1, g + 0.02, z + 0.1, 'bnew');
  }
  door(d, u, g, 1.9, 2.45, gz, fr);
  d.face(fr, x0, g, x1, y1, gz - 0.01, 0.7);
  if (d.lo) return;
  d.out(ashlar, x0 - 0.25, g - 0.5, x0, y1, 0, z + 0.06, 'nb');
  d.out(ashlar, x1, g - 0.5, x1 + 0.25, y1, 0, z + 0.06, 'nb');
  d.ease(ashlar, x0 - 0.35, y1, x1 + 0.35, y1 + 0.3, 0, z + 0.1);
  if (d.hi) {
    d.box(dark, u - 0.18, y1 + 0.5, 0, u + 0.18, y1 + 0.68, z + 0.14, 'n');
    d.face(lampM, u - 0.14, y1 + 0.52, u + 0.14, y1 + 0.6, z + 0.15);
  }
}

interface BayOpts { seed: number; wells?: boolean; cheap?: boolean; ground?: (u: number) => number; jamb?: number }

const bayHoles = (c: number, w: number, ys: number[], h: number): R => [c - w / 2, ys[0], c + w / 2, ys[ys.length - 1] + h];

function bay(d: Draw, c: number, w: number, ys: number[], h: number, o: BayOpts, cols = 3) {
  const x0 = c - w / 2, x1 = c + w / 2, top = ys[ys.length - 1] + h, jw = o.jamb ?? 0.7;
  const rec = d.hi ? 0.14 : 0, dep = d.hi ? (o.cheap ? 0.12 : 0.16) : 0;
  if (d.hi) {
    d.reveal(clay, x0, ys[0], x1, top, 0, rec, 'tb', 0.72);
    for (let i = 0; i < ys.length - 1; i++) {
      d.face(clay, x0, ys[i] + h, x1, ys[i + 1], -rec, 0.95);
      d.under(clay, x0, x1, ys[i + 1] - 0.16, 0.3, -rec, 0.7, 0.95);
    }
  }
  ys.forEach((y, i) => {
    const z = d.hi ? -rec - dep : 0.05;
    if (d.hi) d.reveal(clay, x0, y, x1, y + h, -rec, dep, 'b', 0.55);
    win(d, x0, y, x1, y + h, z, cols, o.seed + i * 1.37, { cheap: o.cheap });
    if (i === 0 && d.hi) d.reveal(ashlar, x0, y, x1, y + h, 0, rec + dep, 'lrt');
    if (i > 0 && d.mid) {
      if (d.hi) d.ease(ashlar, x0, y - 0.16, x1, y, z, -rec + 0.07, 0.02, false);
      else d.face(ashlar, x0, y - 0.18, x1, y, 0.1);
    }
  });
  if (d.hi) for (const a of [x0 - jw, x1]) d.box(clay, a, ys[0], 0, a + jw, top, 0.09, 'nt');
  else if (d.mid) for (const a of [x0 - 0.12, x1]) d.face(clay, a, ys[0], a + 0.12, top, 0.06, 0.6);
  d.ease(ashlar, x0 - jw - 0.08, top, x1 + jw + 0.08, top + 0.3, -rec, 0.13);
  if (o.wells && d.mid) {
    const g = o.ground ? o.ground(c) : d.g, y = ys[0];
    const wt = Math.min(y - 0.75, g + 0.75), wb = g - 0.3;
    if (wt - g < 0.3) return;
    for (let i = 0; i < 3; i++) {
      const a = x0 + 0.1 + (i * (w - 0.2)) / 3, b = a + (w - 0.2) / 3 - 0.14;
      d.pane(glow(glass, hash(o.seed, i) < 0.3 ? 0.5 : 0), a, wb, b, wt, 0.07, room(o.seed + i), [a, wb, b, wt], [0.6, 0.9]);
      if (d.hi) { d.box(fr, a, wt - 0.06, 0.05, b, wt, 0.11, 'new'); d.box(fr, a, wb, 0.05, a + 0.06, wt, 0.11, 'ntb'); d.box(fr, b - 0.06, wb, 0.05, b, wt, 0.11, 'ntb'); }
    }
    if (!d.hi) return;
    const a = x0 - 0.1, b = x1 + 0.1, D = 0.85, cy = g + 0.12;
    d.poly(dark, [[a, cy - 0.06, D], [b, cy - 0.06, D], [b, cy - 0.06, 0.05], [a, cy - 0.06, 0.05]]);
    d.box(concD, a - 0.12, g - 0.6, D, b + 0.12, cy, D + 0.12, 'b');
    d.box(concD, a - 0.12, g - 0.6, 0.05, a, cy, D, 'bns');
    d.box(concD, b, g - 0.6, 0.05, b + 0.12, cy, D, 'bns');
    const iron = mat('plain', 0x3a3c3d, { r: 0.5, m: 0.4 }), zz = D + 0.06, ry = cy + 0.95;
    d.rod(iron, [a - 0.06, ry, zz], [b + 0.06, ry, zz], 0.045);
    d.rod(iron, [a - 0.06, cy + 0.5, zz], [b + 0.06, cy + 0.5, zz], 0.035);
    for (const x of [a - 0.06, c, b + 0.06]) d.rod(iron, [x, cy, zz], [x, ry, zz], 0.045);
    for (const x of [a - 0.06, b + 0.06]) d.rod(iron, [x, ry, zz], [x, ry, 0.05], 0.045);
  }
}

function plinth(d: Draw, x0: number, x1: number, top: number, holes: R[] = [], z = 0.05, ends = '') {
  if (ends.includes('l')) x0 -= z;
  if (ends.includes('r')) x1 += z;
  if (d.lo) return d.face(ashlar, x0, -3, x1, top, z + 0.03);
  d.skin(ashlar, [x0, -3, x1, top], holes, z);
  for (const [a, b] of runs(x0, x1, top, holes)) d.poly(ashlar, [[a, top, z], [b, top, z], [b, top, z - 0.4], [a, top, z - 0.4]]);
  if (!d.hi) return;
  const clear = (x: number) => !holes.some((h) => x > h[0] - 0.4 && x < h[2] + 0.4);
  const mid = top - 0.62;
  let a = x0;
  for (const h of [...holes].sort((p, q) => p[0] - q[0])) { if (h[0] > a) d.face(stoneD, a, mid, h[0], mid + 0.025, z + 0.008); a = Math.max(a, h[2]); }
  d.face(stoneD, a, mid, x1, mid + 0.025, z + 0.008);
  for (let x = x0 + 1.3, i = 0; x < x1 - 0.3; x += 1.6, i++) {
    if (clear(x)) d.face(stoneD, x, mid, x + 0.025, top, z + 0.008);
    if (clear(x + 0.8) && x + 0.8 < x1 - 0.2) d.face(stoneD, x + 0.8, d.g - 0.2, x + 0.825, mid, z + 0.008, 0.85);
  }
}

function coping(d: Draw, x0: number, x1: number, y: number, m = ashlar, t = 0.28, o = 0.05, back = 0.4, under: Mat | null = clay) {
  if (d.lo) return d.face(m, x0, y - t, x1, y, 0.1);
  d.ease(m, x0, y - t, x1, y + 0.05, -back, o, 0.025);
  if (d.hi) d.poly(m, [[x1, y - 0.6, -back], [x0, y - 0.6, -back], [x0, y + 0.05, -back], [x1, y + 0.05, -back]], 0.85);
  if (under) d.under(under, x0, x1, y - t, 0.35, 0, 0.72);
}

function runs(x0: number, x1: number, y: number, holes: R[]): [number, number][] {
  const out: [number, number][] = [];
  let a = x0;
  for (const h of holes.filter((q) => q[1] < y && q[3] > y).sort((p, q) => p[0] - q[0])) { if (h[0] > a + 0.01) out.push([a, h[0]]); a = Math.max(a, h[2]); }
  if (x1 > a + 0.01) out.push([a, x1]);
  return out;
}

function stair(d: Draw, c: number, w: number, y: number, g: number, d0: number, run = 0.32) {
  const k = d.k, rise = y - g, x0 = c - w / 2, x1 = c + w / 2, base = g - 1;
  if (d0 > 0) { d.box(paving, x0, base, 0, x1, y, d0, 'bn'); k.solid(x0, base, 0, x1, y, d0); }
  if (rise < 0.08) return d0;
  const n = Math.max(1, Math.round(rise / 0.16)), end = d0 + n * run, st = rise / n;
  k.ramp(x0, x1, d0, end + 0.3, y, g - 0.1);
  if (d.lo) { d.poly(paving, [[x0, g, end], [x1, g, end], [x1, y, d0], [x0, y, d0]]); return end; }
  for (let i = 0; i < n; i++) {
    const t = y - st * i, a = d0 + i * run, b = a + run, nb = i === n - 1 ? base : t - st;
    d.poly(paving, [[x0, t, b], [x1, t, b], [x1, t, a], [x0, t, a]], [1.04, 1.04, 0.85, 0.85]);
    d.face(paving, x0, nb, x1, t, b, [0.72, 0.95]);
    d.poly(paving, [[x0, base, a], [x0, base, b], [x0, t, b], [x0, t, a]], 0.85);
    d.poly(paving, [[x1, base, b], [x1, base, a], [x1, t, a], [x1, t, b]], 0.85);
  }
  return end;
}

function plant(d: Draw, x: number, y: number, z: number, w: number, dp: number, h: number) {
  if (d.lo) return;
  d.box(unit, x - w / 2, y, z - dp / 2, x + w / 2, y + h, z + dp / 2);
  if (!d.hi) return;
  d.box(dark, x - w / 2 + 0.2, y + 0.3, z + dp / 2, x + w / 2 - 0.2, y + h - 0.25, z + dp / 2 + 0.02, 'n');
  d.box(dark, x - w / 2 + 0.2, y + 0.3, z - dp / 2 - 0.02, x + w / 2 - 0.2, y + h - 0.25, z - dp / 2, 's');
  const n = Math.max(1, Math.floor(w / 1.6));
  for (let i = 0; i < n; i++) d.k.cyl(dark, x - w / 2 + (w * (i + 0.5)) / n, y + h, z, Math.min(0.6, dp * 0.35), 0.1, 10);
}
function vent(d: Draw, x: number, y: number, z: number, h = 1.2) {
  if (!d.hi) return;
  d.k.cyl(unit, x, y, z, 0.18, h, 8);
  d.k.cyl(unit, x, y + h, z, 0.4, 0.3, 8, 0.25);
}

function around(d: Draw, x0: number, z0: number, x1: number, z1: number, fn: (e: Edge) => void, only = 'NSEW') {
  for (const e of [S(x0, x1, z1), N(x0, x1, z0), E(x1, z0, z1), W(x0, z0, z1)]) if (only.includes(e.side)) d.k.on(e, () => { d.onWall = true; fn(e); d.onWall = false; });
}
const deck = (d: Draw, m: Mat, x0: number, z0: number, x1: number, z1: number, y: number) => d.poly(m, [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]]);

function mass(d: Draw, m: Mat, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, top: Mat, o: { skip?: string; cap?: Mat | null; par?: number } = {}) {
  const par = d.lo ? 0 : o.par ?? 0.5;
  around(d, x0, z0, x1, z1, (e) => {
    d.wall(m, 0, y0, e.len, y1);
    if (o.cap !== null) coping(d, -0.05, e.len + 0.05, y1, o.cap ?? ashlar, 0.28, 0.05, 0.4, m);
    if (par && (o.cap === null || !d.hi)) d.poly(m, [[e.len, y1 - par, -0.4], [0, y1 - par, -0.4], [0, y1, -0.4], [e.len, y1, -0.4]], 0.85);
    if (par && (o.cap === null || !d.hi)) deck(d, m, 0, -0.4, e.len, 0, y1);
  }, ['N', 'S', 'E', 'W'].filter((s) => !(o.skip ?? '').includes(s)).join(''));
  deck(d, top, x0, z0, x1, z1, y1 - par);
}

export default {
  key: 'sidney_lu_meb',
  name: 'Sidney Lu Mechanical Engineering Building',
  ids: ['osm:way/137918154'],
  match: /(?!)/,
  ref: [158.4, -421.7, 262.8, -356.8],
  height: 15.3,
  ownCollision: true,
  view: [0.6, 1],
  doors: [{ at: [243.3, -360.1], main: true }, { at: [208, -357.2] }],
  build(k, site) {
    const dr = new Draw(k);
    turned(k, site, 210, -370, 0.019, (s, gr) => {
      const solid = (x0: number, z0: number, x1: number, z1: number, y1: number) => {
        k.solid(x0, -3, z0, x1, y1, z1);
        if (dr.hi) dr.box(dark, x0 + 0.45, -3, z0 + 0.45, x1 - 0.45, y1 - 0.8, z1 - 0.45, 'bt');
      };
      const on = (e: Edge, fn: () => void) => k.on(e, () => { dr.g = gr(e, e.len / 2, 1); dr.onWall = true; fn(); dr.g = 0; dr.onWall = false; });

      solid(X0, Z0, X1, Z1, H);
      take(s, 243, A1); take(s, 207.8, Z1); take(s, AX, -378.7);
      const front = S(X0, X1, Z1), west = W(X0, Z0, Z1), north = N(202.2, 223.7, Z0);
      const L0 = 159.4, L1 = 202.2, LN = -421.9, LS = -388.6, LH = 11.5;
      const link = W(162.7, LS, Z0), lw = W(L0, LN, LS), ln = N(L0, L1, LN), le = E(L1, LN, Z0);
      const found = doorsOn(s, [west, link, lw, ln, le]);
      const doorsAt = (e: Edge) => found.filter((f) => f.e === e).map((f) => ({ u: f.u, g: gr(e, f.u) }));
      const holesOf = (e: Edge) => (dr.hi ? doorsAt(e).map((q) => entryHole(q.u, q.g)) : []);
      const lowHoles = (e: Edge) => (dr.hi ? doorsAt(e).map((q): R => [q.u - 1.0, -3, q.u + 1.0, q.g + 2.5]) : []);
      const entries = (e: Edge, z = 0.05) => { for (const q of doorsAt(e)) entry(dr, q.u, q.g, z); };
      const hits = (e: Edge, c: number, w: number, y: number) => doorsAt(e).some((q) => Math.abs(q.u - c) < w / 2 + 1.6 && y < q.g + 3.4);

      const facade = (e: Edge, cs: number[], w: number, ys: number[], h: number, base: number, top: number, seed: number, o: Partial<BayOpts> & { cols?: number; ends?: string; u0?: number; u1?: number; extra?: R[] } = {}) => {
        const u0 = o.u0 ?? 0, u1 = o.u1 ?? e.len;
        const stacks = cs.map((c) => ({ c, ys: ys.filter((y) => !hits(e, c, w, y)) })).filter((q) => q.ys.length);
        plinth(dr, u0, u1, base, [...lowHoles(e), ...(o.extra ?? [])], 0.05, o.ends);
        const hs = [...holesOf(e), ...(o.extra ?? []), ...(dr.hi ? stacks.map((q) => bayHoles(q.c, w, q.ys, h)) : [])];
        dr.skin(clay, [u0, base, u1, top], hs);
        stacks.forEach((q, i) => bay(dr, q.c, w, q.ys, h, { seed: seed + i * 5.3, ground: (u) => gr(e, u, 1), ...o }, o.cols ?? 3));
        entries(e);
      };

      const c = 207.8 - X0, PW = 3.6;
      const g0 = gr(front, c, 7), base = Math.max(1.3, g0 + 0.9);
      const ST = 4.3, WH = 2.6, ys3 = [0, 1, 2].map((i) => base + i * ST);
      const PAR = 0.6, ROOF = dr.lo ? H : H - PAR;

      on(front, () => {
        const cs = [...[0, 1, 2, 3, 4].map((i) => 5.4 + i * 8.1), ...[0, 1, 2].map((i) => c + PW + 4.6 + i * 7.7)];
        facade(front, cs, 4.7, ys3, WH, base, H, 11, { wells: true, ends: 'lr', extra: [[c - PW, -3, c + PW, H + 1]] });
        coping(dr, -0.05, c - PW, H); coping(dr, c + PW, front.len + 0.05, H);
        if (!dr.hi && dr.mid) { dr.poly(clay, [[front.len, ROOF, -0.4], [0, ROOF, -0.4], [0, H, -0.4], [front.len, H, -0.4]], 0.8); deck(dr, clay, 0, -0.4, front.len, 0, H); }

        const top = H + 0.7, dy = base - 0.2, end = 1.5, P = 0.5;
        k.solid(c - PW, -3, 0, c + PW, top, 0.5);
        const sw = 2.6, iw = 2.15, ledge = dy + 3.45, st = ys3[2] + WH + 0.7, dw = 1.85;
        dr.box(clay, c - PW, base, -2.6, c + PW, top, P, 'nsb', membrane);
        dr.box(ashlar, c - PW - 0.03, -3, 0, c + PW + 0.03, base, P + 0.03, 'nstb');
        deck(dr, ashlar, c - PW - 0.03, 0, c - sw, P + 0.03, base); deck(dr, ashlar, c + sw, 0, c + PW + 0.03, P + 0.03, base);
        dr.poly(clay, [[c + PW, ROOF, -2.6], [c - PW, ROOF, -2.6], [c - PW, top, -2.6], [c + PW, top, -2.6]], 0.85);
        dr.skin(clay, [c - PW, base, c + PW, top], [[c - sw, base, c + sw, st]], P);
        dr.skin(ashlar, [c - PW - 0.03, -3, c + PW + 0.03, base], [[c - sw, -3, c + sw, st]], P + 0.03);
        dr.ease(ashlar, c - PW - 0.08, top - 0.5, c + PW + 0.08, top + 0.08, -2.68, P + 0.08, 0.04);
        if (!dr.lo) dr.poly(ashlar, [[c + PW + 0.08, top - 0.5, -2.68], [c - PW - 0.08, top - 0.5, -2.68], [c - PW - 0.08, top + 0.08, -2.68], [c + PW + 0.08, top + 0.08, -2.68]], 0.85);
        dr.under(clay, c - PW, c + PW, top - 0.5, 0.45, P, 0.65);

        const F = P + 0.08, mw = 0.32, lw3 = (iw * 2 - mw * 2) / 3;
        const lx = [0, 1, 2].map((i) => c - iw + i * (lw3 + mw));
        const rows = [ys3[1] + 0.15, ys3[2] + 0.1], rh = WH - 0.1;
        if (dr.hi) {
          dr.skin(ashlar, [c - sw, -3, c + sw, st], [[c - iw, ledge, c + iw, rows[1] + rh], [c - dw, -3, c + dw, ledge]], F);
          dr.box(ashlar, c - sw, -3, P, c + sw, st, F, 'nsb');
          dr.reveal(ashlar, c - iw, ledge, c + iw, rows[1] + rh, F, 0.3, 'b', 0.62);
          dr.reveal(ashlar, c - dw, dy - 0.2, c + dw, ledge, F, 0.75, 'b', 0.55);
          dr.poly(paving, [[c - dw, dy, 0], [c + dw, dy, 0], [c + dw, dy, F - 0.75], [c - dw, dy, F - 0.75]], 0.8);
          for (const sg of [-1, 1]) {
            dr.box(ashlar, c + sg * dw, dy, F - 0.75, c + sg * (dw - 0.14), ledge, F - 0.3, 'ntb', ashlar, 0.8);
            dr.box(ashlar, c + sg * dw, dy, F - 0.75, c + sg * (dw - 0.28), ledge, F - 0.55, 'ntb', ashlar, 0.7);
          }
          for (let i = 0; i < 2; i++) dr.box(ashlar, lx[i] + lw3, ledge, F - 0.3, lx[i + 1], rows[1] + rh, F - 0.04, 'ntb');
          for (const x of lx) {
            dr.face(ashlar, x, ledge, x + lw3, rows[0], F - 0.18, 0.9);
            dr.face(ashlar, x, rows[0] + rh, x + lw3, rows[1], F - 0.18, 0.9);
            rows.forEach((y, j) => {
              dr.reveal(ashlar, x, y, x + lw3, y + rh, F - 0.18, 0.12, 'lr', 0.7);
              dr.ease(ashlar, x, y - 0.2, x + lw3, y, F - 0.18, F - 0.08, 0.02, false);
              win(dr, x, y, x + lw3, y + rh, F - 0.3, 1, 300 + x + j);
            });
          }
          door(dr, c, dy, 3.0, 2.45, F - 0.75, fr, { leaves: 3, top: 0.95 });
          dr.face(fr, c - 1.6, dy, c + 1.6, ledge, F - 0.76, 0.7);
          dr.bar(fr, c - 1.5, c + 1.5, dy + 2.95, F - 0.75, 0.06, 0.08);
          dr.poly(lampM, [[c - 0.3, ledge - 0.01, F - 0.6], [c + 0.3, ledge - 0.01, F - 0.6], [c + 0.3, ledge - 0.01, F - 0.3], [c - 0.3, ledge - 0.01, F - 0.3]]);
        } else {
          dr.face(ashlar, c - sw, -3, c + sw, st, F);
          for (const x of lx) rows.forEach((y, j) => win(dr, x, y, x + lw3, y + rh, F + 0.06, 1, 300 + x + j));
          dr.face(stoneD, c - dw, dy, c + dw, ledge, F + 0.04);
          door(dr, c, dy, 3.0, 2.45, F + 0.08, fr, { leaves: 3, top: 0.95 });
        }
        dr.ease(ashlar, c - sw - 0.15, ledge, c + sw + 0.15, ledge + 0.48, F - 0.3, F + 0.22, 0.03);
        dr.ease(ashlar, c - sw - 0.1, st, c + sw + 0.1, st + 0.25, P, F + 0.1, 0.03);
        k.sign({ text: 'MECHANICAL ENGINEERING', fg: 0x2a241e, bg: ashlar.c, font: 'serif' }, c, ledge + 0.24, 5.44, 0.42, F + 0.23);
        const e2 = stair(dr, c, 5.6, dy, g0, end);
        for (const o of [-2.7, 0, 2.7]) dr.rail([c + o, dy, end], [c + o, g0, e2], 0.9);
        k.light([c, dy + 3, 2.5]);
      });

      on(west, () => {
        const wd = doorsAt(west)[0]?.u ?? west.len / 2;
        facade(west, [wd], 4.7, ys3, WH, base, H, 71, { ends: 'lr' });
        coping(dr, -0.05, west.len + 0.05, H);
      });
      on(E(X1, Z0, Z1), () => { plinth(dr, 0, 3, base, [], 0.05, 'l'); dr.wall(clay, 0, base, 3, H); dr.wall(clay, 3, ROOF, Z1 - Z0, H); coping(dr, 0, 3.05, H); });
      if (!dr.hi && dr.mid) around(dr, X0, Z0, X1, Z1, (e) => { dr.poly(clay, [[e.len, ROOF, -0.4], [0, ROOF, -0.4], [0, H, -0.4], [e.len, H, -0.4]], 0.8); deck(dr, clay, 0, -0.4, e.len, 0, H); }, 'NW');
      on(north, () => {
        facade(north, [3.9, 10.75, 17.6], 4.2, ys3.map((y) => y + 0.3), 2.4, base, H, 91);
        coping(dr, 0, north.len, H);
      });
      on(N(X0, 162.7, Z0), () => { plinth(dr, 0, 0.9, base, [], 0.05, 'r'); dr.wall(clay, 0, base, 0.9, 8); });
      on(N(X0, 202.2, Z0), () => {
        dr.wall(clay, 0, 8, 202.2 - X0, H);
        for (let i = 0; i < 3; i++) {
          const x = 4.6 + i * 8.4;
          win(dr, x - 2.1, 11.2, x + 2.1, 13.6, 0.05, 3, 120 + i, { cheap: true });
          dr.out(ashlar, x - 2.6, 13.6, x + 2.6, 13.9, 0, 0.12); dr.out(ashlar, x - 2.1, 11.02, x + 2.1, 11.2, 0, 0.1);
        }
        coping(dr, 0, 202.2 - X0 + 0.05, H);
      });
      on(N(223.7, X1, Z0), () => { dr.wall(clay, 0, 11, 11.9, H); coping(dr, 0, 11.9, H); });
      deck(dr, membrane, X0, Z0, X1, Z1, ROOF);
      if (dr.hi) for (const [a, b] of [[172, 201], [214.5, 221]]) deck(dr, greyL, a, -368.2, b, -367.4, ROOF + 0.03);

      const PX0 = 201, PX1 = 214.5, PZ0 = -368, PZ1 = -360.3, PH = 18.8;
      dr.g = -10;
      mass(dr, clay, PX0, PZ0, PX1, PZ1, ROOF, PH, greyL);
      k.on(E(PX1, PZ0, PZ1), () => {
        dr.face(screenD, 3.2, ROOF + 0.6, 6.8, PH - 0.8, 0.04);
        if (dr.hi) for (let y = ROOF + 0.7; y < PH - 0.9; y += 0.2) dr.poly(screen, [[3.2, y, 0.12], [6.8, y, 0.12], [6.8, y + 0.16, 0.04], [3.2, y + 0.16, 0.04]]);
        dr.out(unit, 1.2, ROOF, 2.2, ROOF + 2.2, 0, 0.06);
      });
      k.on(S(PX0, PX1, PZ1), () => { if (dr.hi) for (const x of [5, 5.5]) dr.rod(dark, [x, ROOF, 0.2], [x, PH + 0.9, 0.2], 0.05); if (dr.hi) for (let y = ROOF + 0.4; y < PH + 0.8; y += 0.35) dr.face(dark, 5, y, 5.5, y + 0.04, 0.2); });
      plant(dr, 207, PH - 0.5, -364, 3, 2.2, 1.1);
      mass(dr, clay, 167, -374.5, 171.5, -370.5, ROOF, H + 2.2, greyL);
      for (const [x, z] of [[170, -364], [173, -364.5], [176, -364], [169, -361]]) vent(dr, x, ROOF, z);
      dr.g = 0;

      buildAddition(k, gr, { X1, Z0, Z1, H, A0, A1, AX, AH }, (m, x0, z0, x1, z1, y1, top, y0 = -3) => {
        k.box(m, x0, y0, z0, x1, y1, z1, 'b', top);
        if (y0 < 0) k.solid(x0, y0, z0, x1, y1, z1);
      });

      solid(162.7, LS, 176, Z0, 10.5);
      solid(176, LS - 0.2, L1, Z0, 8.6);
      solid(L0, LN, L1, LS, LH);
      solid(223.7, -378.5, X1, Z0, 12.3);
      const RB = 1.0, ys2 = [1.5, 6.6], RH = 2.6;
      const shell = (x0: number, z0: number, x1: number, z1: number, h: number, top: Mat, sides: string) => {
        const r = dr.lo ? h : h - 0.5;
        around(dr, x0, z0, x1, z1, (e) => {
          coping(dr, -0.05, e.len + 0.05, h);
          if (!dr.hi && dr.mid) { dr.poly(clay, [[e.len, r, -0.4], [0, r, -0.4], [0, h, -0.4], [e.len, h, -0.4]], 0.85); deck(dr, clay, 0, -0.4, e.len, 0, h); }
        }, sides);
        deck(dr, top, x0, z0, x1, z1, r);
        return r;
      };

      on(link, () => facade(link, [1.9, 4.9, 7.9, 10.9], 1.7, [1.5, 6.2], 2.4, RB, 10.5, 200, { cols: 2, jamb: 0.3 }));
      on(E(176, LS, Z0), () => dr.wall(clay, 0, 8, 12.8, 10.5));
      shell(162.7, LS, 176, Z0, 10.5, membrane, 'WE');

      const inf = le.sub(0, Z0 - LS);
      on(inf, () => {
        const L = inf.len, hs: R[] = [[1.5, 1.4, 5.9, 4.2], [6.9, 1.4, 11.3, 4.2], [1.5, 5.4, 5.9, 7.8], [6.9, 5.4, 11.3, 7.8]];
        dr.skin(paving, [0, -3, L, 1.0], []);
        dr.skin(clay, [0, 1.0, L, 8.6], dr.hi ? hs : []);
        hs.forEach((r, i) => {
          if (dr.hi) dr.reveal(clay, ...r, 0, 0.2);
          win(dr, r[0], r[1], r[2], r[3], dr.hi ? -0.2 : 0.05, 3, 230 + i * 3, { blinds: 0.4 });
        });
      });
      shell(176, LS, L1, Z0, 8.6, membrane, 'E');

      on(lw, () => facade(lw, [6.0, 17.5, 28.6], 4.4, ys2, RH, RB, LH, 400, { ends: 'lr' }));
      on(ln, () => facade(ln, [9.0, 15.0, 21.0, 27.0, 38.4], 3.8, ys2, RH, RB, LH, 430, { jamb: 0.5, ends: 'lr' }));
      on(le, () => {
        const u0 = Z0 - LS, du = doorsAt(le)[0]?.u ?? u0 + 8.7, oc = u0 + 22.5, oh: R = [oc - 1.8, 6.0, oc + 1.8, 9.6];
        facade(le, [du, u0 + 15.2, u0 + 29.6], 3.8, ys2, RH, RB, LH, 470, { u0, jamb: 0.5, ends: 'r', extra: dr.hi ? [[oc - 1.9, 1.5, oc + 1.9, 4.1], oh] : [] });
        const z = dr.hi ? -0.25 : 0.06, od = mat('plain', 0xcfd0cc, { r: 0.5, m: 0.2 });
        if (dr.hi) { dr.reveal(clay, oc - 1.9, 1.5, oc + 1.9, 4.1, 0, 0.25, 'b'); dr.reveal(clay, ...oh, 0, 0.25); }
        win(dr, oc - 1.9, 1.5, oc + 1.9, 4.1, z, 3, 490);
        dr.ease(ashlar, oc - 1.9, 1.32, oc + 1.9, 1.5, z, 0.1, 0.02);
        dr.ease(ashlar, oc - 2.1, 4.1, oc + 2.1, 4.4, 0, 0.12);
        dr.face(od, ...oh, z, [0.85, 1]);
        if (dr.hi) for (let y = oh[1] + 0.6; y < oh[3]; y += 0.6) dr.face(concD, oh[0], y, oh[2], y + 0.04, z + 0.01);
        dr.pane(glass, oh[0] + 0.3, 8.0, oh[2] - 0.3, 8.5, z + 0.02, 14);
        dr.ease(ashlar, oh[0] - 0.3, oh[3], oh[2] + 0.3, oh[3] + 0.3, 0, 0.12);
        if (dr.mid) {
          dr.box(dark, oc - 0.12, 10.2, 0, oc + 0.12, 10.5, 2.6, 'n');
          dr.rod(dark, [oc, 10.2, 2.4], [oc, 8.9, 2.4], 0.05);
        }
      });
      on(S(L0, L1, LS), () => dr.wall(clay, 0, -3, L1 - L0, LH));
      const LR = shell(L0, LN, L1, LS, LH, grey, 'NSEW');
      deck(dr, greyL, 174.5, -397, L1 - 0.4, LS - 0.4, LR + 0.03); deck(dr, greyL, 185, -403.4, L1 - 0.4, -397, LR + 0.03);
      dr.g = -10;
      mass(dr, clay, 172, -404, 183.3, -397, LR, LH + 3.2, grey);
      k.on(E(183.3, -404, -397), () => {
        dr.out(unit, 1.0, LR, 2.2, LR + 2.3, 0, 0.06);
        dr.face(screenD, 3.6, LR + 1.2, 6.0, LR + 2.8, 0.04);
      });
      k.on(S(172, 183.3, -397), () => dr.face(screenD, 7.5, LR + 1.2, 10, LR + 2.8, 0.04));
      const shed = mat('plain', 0x8794a0, { r: 0.5, m: 0.3 });
      dr.box(shed, 170.5, LR, -418, 178.3, LH + 3, -414.2, 'b', greyL);
      dr.box(mat('plain', 0x7a5a50, { r: 0.7, m: 0.2 }), 184.5, LR, -420, 192.3, LH + 2.4, -417.2);
      dr.g = 0;
      for (const [x, z] of [[171, -409], [183.5, -409], [198.5, -409.5]]) plant(dr, x, LR, z, 2.6, 2.4, 1.4);
      if (dr.hi) {
        k.cyl(M.white, 188, LR, -405.5, 0.28, 4.5, 10, 0.2);
        dr.box(unit, 180, LR, -412, 181, LR + 0.9, -404);
        for (const [x, z] of [[162, -407], [165.5, -407]]) dr.box(mat('plain', 0x6e5048), x, LR, z - 1, x + 1.2, LR + 0.4, z + 1);
      }
      for (const [x, z] of [[163, -416], [193, -412], [193, -405], [192, -392.5], [163, -400], [199, -413], [170, -415]]) vent(dr, x, LR, z);

      on(N(223.7, X1, -378.5), () => { plinth(dr, 0, 11.9, base, [], 0.05, 'r'); dr.wall(clay, 0, base, 11.9, 12.3); });
      on(W(223.7, -378.5, Z0), () => { plinth(dr, 0, 2.7, base, [], 0.05, 'l'); dr.wall(clay, 0, base, 2.7, 12.3); });
      shell(223.7, -378.5, X1, Z0, 12.3, greyL, 'NW');
      for (const q of s.doors) q.done = true;
    });
  },
} satisfies Model;




const buildAddition = (() => {
  interface AdditionFrame { X1: number; Z0: number; Z1: number; H: number; A0: number; A1: number; AX: number; AH: number }
  type Blk = (m: Mat, x0: number, z0: number, x1: number, z1: number, y1: number, top?: Mat, y0?: number, cope?: boolean) => void;
  type Rect = [number, number, number, number];

  const LIME = 0xcdc6b8;
  const limeFar = mat('stone', LIME);
  const limeBack = mat('plain', 0xaaa498);
  const limeTrim = mat('concrete', 0xd0c9bb);
  const brick = mat('brick', 0x8a5c46);
  const alu = mat('plain', 0xc9cdd0, { r: 0.38, m: 0.35 });
  const aluD = mat('plain', 0x9da2a6, { r: 0.45, m: 0.35 });
  const steel = mat('plain', 0xb4b8bb, { r: 0.35, m: 0.6 });
  const dark = mat('plain', 0x34312f, { r: 0.75, m: 0.1 });
  const darkRib = mat('plain', 0x403c3a, { r: 0.75, m: 0.1 });
  const gasket = mat('plain', 0x1d1f21, { r: 0.7 });
  const screenM = mat('metal', 0x74777a, { r: 0.6, m: 0.3 });
  const roofM = mat('concrete', 0xc9c8c4);
  const conc = mat('concrete', 0xb9b5ac);
  const concD = mat('concrete', 0x8f8b83);
  const pave = mat('concrete', 0xc2beb5);
  const slabEdge = mat('plain', 0x2a3033, { r: 0.3, m: 0.3 });
  const GLASS = 0x43575c;
  const PV = 0x1f2642;
  const pvLine = mat('plain', 0x59627e, { r: 0.5, m: 0.1 });

  const hash = (a: number, b: number, c = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };

  function grad(k: Kit, lo: number, hi: number) {
    const c = k.buf.col, n = c.length - 12;
    for (let i = 0; i < 12; i++) c[n + i] *= i < 6 ? lo : hi;
  }
  function lean(k: Kit, a: number, b: number) {
    const o = k.world([0, 0, 0]), p = k.world([a, b, 1]);
    let x = p[0] - o[0], y = p[1] - o[1], z = p[2] - o[2];
    const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
    const n = k.buf.nor, s = n.length - 12;
    for (let i = 0; i < 12; i += 3) { n[s + i] = x; n[s + i + 1] = y; n[s + i + 2] = z; }
  }

  interface Room { r: Rect; cell: number; glow: number; c: number }
  const room = (r: Rect, seed: number, glow: number, blinds = false): Room => ({
    r, glow, c: GLASS, cell: blinds ? Math.floor(hash(seed, 3) * 4) : 6 + Math.floor(hash(seed, 7) * 8),
  });

  function pane(k: Kit, rm: Room, x0: number, y0: number, x1: number, y1: number, z: number, inset = 0.1) {
    const [a, b, c, d] = rm.r, cu = rm.cell & 3, cv = rm.cell >> 2;
    const U = (x: number) => (cu + inset + (1 - 2 * inset) * Math.min(1, Math.max(0, (x - a) / (c - a)))) / 4;
    const V = (y: number) => (cv + 0.1 + 0.8 * Math.min(1, Math.max(0, (y - b) / (d - b)))) / 4;
    const h = hash(x0, y0, z);
    const m = mat('glass', shade(rm.c, 0.94 + h * 0.12), { r: 0.1, m: 0.5, glow: rm.glow });
    const base = k.buf.count;
    k.panel(m, x0, y0, x1, y1, z, [[U(x0), V(y0)], [U(x1), V(y0)], [U(x1), V(y1)], [U(x0), V(y1)]]);
    for (let i = base; i < k.buf.count; i++) k.buf.srf[i * 4] = PANE;
    if (k.hi) lean(k, (h - 0.5) * 0.03, (hash(y0, x0, 9) - 0.5) * 0.03);
  }

  function solar(k: Kit, x0: number, y0: number, x1: number, y1: number, z: number) {
    const h = hash(x0, y0, 5);
    const m = mat('glass', shade(PV, 0.92 + h * 0.16), { r: 0.35, m: 0.2 });
    k.panel(m, x0, y0, x1, y1, z, [[x0 / 8, y0 / 8], [x1 / 8, y0 / 8], [x1 / 8, y1 / 8], [x0 / 8, y1 / 8]]);
    if (!k.hi) return;
    const nx = Math.max(2, Math.round((x1 - x0) / 0.22)), ny = Math.max(2, Math.round((y1 - y0) / 0.22)), t = 0.01, zz = z + 0.012;
    for (let i = 1; i < nx; i++) { const x = x0 + ((x1 - x0) * i) / nx; k.panel(pvLine, x - t, y0, x + t, y1, zz); }
    for (let j = 1; j < ny; j++) { const y = y0 + ((y1 - y0) * j) / ny; k.panel(pvLine, x0, y - t, x1, y + t, zz + 0.003); }
  }

  function grid(k: Kit, xs: number[], ys: number[], z: number, fr: Mat = alu, skip?: (i: number, j: number) => boolean) {
    if (k.lo) return;
    const y0 = ys[0], y1 = ys[ys.length - 1], x0 = xs[0], x1 = xs[xs.length - 1];
    xs.forEach((x, i) => {
      const edge = i === 0 || i === xs.length - 1, t = edge ? 0.05 : 0.035;
      const a = i === 0 ? x : i === xs.length - 1 ? x - 2 * t : x - t, b = a + 2 * t;
      if (k.hi) k.box(fr, a, y0, z, b, y1, z + 0.1, 'ntb' + (i === 0 ? 'w' : i === xs.length - 1 ? 'e' : ''));
      else k.panel(fr, a - 0.01, y0, b + 0.01, y1, z + 0.06);
    });
    ys.forEach((y, j) => {
      const t = 0.035, a = j === 0 ? y : j === ys.length - 1 ? y - 0.08 : y - t, b = a + (j === 0 || j === ys.length - 1 ? 0.08 : 2 * t);
      if (!k.hi) { k.panel(fr, x0, a - 0.01, x1, b + 0.01, z + 0.05); return; }
      if (!skip) { k.box(fr, x0, a, z, x1, b, z + 0.07, 'new'); return; }
      for (let i = 0; i + 1 < xs.length; i++) if (!skip(i, j)) k.box(fr, xs[i], a, z, xs[i + 1], b, z + 0.07, 'new');
    });
  }

  const spaced = (x0: number, x1: number, w: number[]) => {
    const s = w.reduce((p, q) => p + q, 0), out = [x0];
    let acc = 0;
    for (const v of w) { acc += v; out.push(x0 + ((x1 - x0) * acc) / s); }
    return out;
  };
  const even = (x0: number, x1: number, n: number) => Array.from({ length: n + 1 }, (_, i) => x0 + ((x1 - x0) * i) / n);

  function ashlar(k: Kit, x0: number, y0: number, x1: number, y1: number, z: number, o: { w?: number; h?: number; y?: number; x?: number } = {}) {
    if (!k.hi) return;
    const w = o.w ?? 1.5, h = o.h ?? 0.76, oy = o.y ?? 0, ox = o.x ?? 0, g = 0.008, zz = z + 0.012;
    for (let r = Math.floor((y0 - oy) / h + 1e-6); oy + r * h < y1 - 0.02; r++) {
      const a = Math.max(y0, oy + r * h), b = Math.min(y1, oy + (r + 1) * h);
      if (b - a < 0.04) continue;
      const off = ox + (r & 1 ? w / 2 : 0);
      for (let c = Math.floor((x0 - off) / w + 1e-6); off + c * w < x1 - 0.02; c++) {
        const p = Math.max(x0, off + c * w), q = Math.min(x1, off + (c + 1) * w);
        if (q - p < 0.04) continue;
        const v = hash(c, r, z * 3 + ox), u = hash(r, c, 2);
        const m = mat('concrete', shade(mix(LIME, 0xc4bba9, u * 0.8), 0.965 + v * 0.07), { r: 0.8 });
        const l = p + g, rr = q - g, lo = a + g, hi = b - g;
        const s = 1 / 6, du = v * 3, dv = u * 3;
        k.panel(m, l, lo, rr, hi, zz, [[du, dv], [du + (rr - l) * s, dv], [du + (rr - l) * s, dv + (hi - lo) * s], [du, dv + (hi - lo) * s]]);
      }
    }
  }

  function stoneBox(k: Kit, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'b', top: Mat = roofM, faces = 'nsew', from = y0) {
    const body = k.hi ? limeBack : limeFar;
    const map: [string, Edge][] = [['s', S(x0, x1, z1)], ['n', N(x0, x1, z0)], ['e', E(x1, z0, z1)], ['w', W(x0, z0, z1)]];
    let sk = skip;
    for (const [f, e] of map) {
      if (skip.includes(f)) continue;
      sk += f;
      const clad = faces.includes(f);
      if (!clad) { k.wall(k.hi ? limeTrim : limeFar, e, y0, y1); continue; }
      if (from > y0) { k.wall(conc, e, y0, from); k.wall(body, e, from, y1); } else k.wall(body, e, y0, y1);
      k.on(e, () => ashlar(k, 0, Math.max(y0, from), e.len, y1, 0, { x: e.a[0] + e.a[1] }));
    }
    k.box(body, x0, y0, z0, x1, y1, z1, sk, top);
  }

  function pierced(k: Kit, m: Mat, r: Rect, holes: Rect[], z0: number, z1: number, front?: (q: Rect) => void, sides = 'ewtb') {
    const [x0, y0, x1, y1] = r;
    const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h[1], h[3]])])].sort((a, b) => a - b);
    const face = (q: Rect) => { if (q[2] - q[0] < 1e-3) return; k.panel(m, q[0], q[1], q[2], q[3], z1); front?.(q); };
    for (let i = 0; i + 1 < ys.length; i++) {
      const a = ys[i], b = ys[i + 1];
      let x = x0;
      for (const h of holes.filter((h) => h[1] <= a + 1e-6 && h[3] >= b - 1e-6).sort((p, q) => p[0] - q[0])) { face([x, a, h[0], b]); x = h[2]; }
      face([x, a, x1, b]);
    }
    for (const [a, b, c, d] of holes) {
      k.quad(m, [a, b, z0], [a, b, z1], [a, d, z1], [a, d, z0]);
      k.quad(m, [c, b, z1], [c, b, z0], [c, d, z0], [c, d, z1]);
      k.quad(m, [a, d, z0], [c, d, z0], [c, d, z1], [a, d, z1]);
      k.quad(m, [a, b, z1], [c, b, z1], [c, b, z0], [a, b, z0]);
    }
    k.box(m, x0, y0, z0, x1, y1, z1, 'ns' + [...'ewtb'].filter((f) => !sides.includes(f)).join(''));
  }

  function windowAt(k: Kit, r: Rect, w: number[], split: number, z: number, rm: Room) {
    const xs = spaced(r[0], r[2], w), ys = split ? [r[1], r[1] + (r[3] - r[1]) * split, r[3]] : [r[1], r[3]];
    if (k.hi) for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) pane(k, rm, xs[i], ys[j], xs[i + 1], ys[j + 1], z);
    else pane(k, rm, r[0], r[1], r[2], r[3], z);
    grid(k, xs, ys, z);
  }

  function siding(k: Kit, x0: number, y0: number, x1: number, y1: number, z: number, pitch = 0.2) {
    if (!k.hi) {
      k.panel(dark, x0, y0, x1, y1, z);
      if (k.mid) for (let y = y0 + 0.2; y < y1 - 0.2; y += 0.6) k.panel(darkRib, x0, y, x1, y + 0.25, z + 0.03);
      return;
    }
    const n = Math.max(1, Math.round((y1 - y0) / (pitch * 1.25))), h = (y1 - y0) / n, zz = z + 0.03;
    const lip = tint(dark, 0.92), rib = darkRib;
    for (let i = 0; i < n; i++) {
      const y = y0 + i * h, m = y + h * 0.3;
      k.quad(lip, [x0, y, zz], [x1, y, zz], [x1, m, zz + 0.01], [x0, m, zz + 0.01]);
      k.quad(rib, [x0, m, zz + 0.01], [x1, m, zz + 0.01], [x1, y + h, zz], [x0, y + h, zz]);
    }
  }

  function sunshade(k: Kit, x0: number, x1: number, y: number, z0: number, z1: number, arms: number[], back = z0) {
    if (k.lo) { k.box(alu, x0, y - 0.05, z0, x1, y + 0.07, z1, 'n'); return; }
    if (!k.hi) {
      k.box(alu, x0, y - 0.06, z1 - 0.06, x1, y + 0.1, z1, '');
      k.box(aluD, x0, y - 0.06, z0, x1, y + 0.08, z0 + 0.08, 'n');
      k.box(aluD, x0, y, z0 + 0.08, x1, y + 0.05, z1 - 0.06, 'ns');
      return;
    }
    const lo = y - 0.1, hi = y + 0.1, za = z0 + 0.08, zb = z1 - 0.06, n = 3, d = (zb - za) / n;
    const blade = mat('plain', 0xc2c6c9, { r: 0.6, m: 0.1 }), gap = mat('plain', 0xaeb2b5, { r: 0.6, m: 0.1 });
    k.box(alu, x0, lo, back, x1, hi, z1, 'ntb');
    const strip = (m: Mat, p: number, q: number) => {
      k.quad(m, [x0, lo, p], [x1, lo, p], [x1, lo, q], [x0, lo, q]);
      k.quad(m, [x0, hi, q], [x1, hi, q], [x1, hi, p], [x0, hi, p]);
    };
    strip(blade, back, za);
    strip(blade, zb, z1);
    for (let i = 0; i < n; i++) { const p = za + i * d; strip(blade, p, p + d * 0.6); strip(gap, p + d * 0.6, p + d); }
    for (const x of arms) k.box(blade, x - 0.04, lo - 0.03, back, x + 0.04, lo, zb, 'nt');
  }

  function handrail(k: Kit, a: V3, b: V3, h = 0.92, ext = 0) {
    if (k.lo) return;
    const up = (p: V3, t: number): V3 => [p[0], p[1] + t, p[2]];
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]), dx = (b[0] - a[0]) / L, dz = (b[2] - a[2]) / L;
    if (!k.hi) { k.rail(steel, a, b, h); return; }
    const A = up(a, h), B = up(b, h);
    const path: V3[] = ext ? [[A[0] - dx * ext, A[1], A[2] - dz * ext], A, B, [B[0] + dx * ext, B[1], B[2] + dz * ext]] : [A, B];
    k.tube(steel, path, 0.024, 6);
    k.tube(steel, [up(a, h * 0.45), up(b, h * 0.45)], 0.016, 5, false);
    const n = Math.max(1, Math.round(L / 1.8));
    for (let i = 0; i <= n; i++) {
      const t = i / n, p: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      k.cyl(steel, p[0], p[1] - 0.2, p[2], 0.022, h + 0.2, 6);
    }
  }

  function steps(k: Kit, cx: number, w: number, y: number, g: number, d0: number, run = 0.32) {
    const rise = y - g, x0 = cx - w / 2, x1 = cx + w / 2, base = g - 1;
    if (d0 > 0) k.solid(x0, base, 0, x1, y, d0);
    if (rise < 0.08) return d0;
    const n = Math.max(1, Math.round(rise / 0.16)), end = d0 + n * run;
    k.ramp(x0, x1, d0, end + 0.3, y, g - 0.1);
    if (k.lo) { k.quad(conc, [x0, g, end], [x1, g, end], [x1, y, d0], [x0, y, d0]); return end; }
    for (let i = 0; i < n; i++) {
      const t = y - (rise * i) / n, a = d0 + i * run, b = a + run;
      if (!k.hi) { k.box(conc, x0, base, a, x1, t, b, 'bn'); continue; }
      const e = 0.02, lo = Math.max(base, t - rise / n - 0.05);
      k.box(conc, x0, base, a, x1, t - e, b, 'bnst');
      k.polyTo(conc, [[x0, t - e, a], [x0, t - e, b], [x0, t, b - e], [x0, t, a]], [-1, 0, 0]);
      k.polyTo(conc, [[x1, t - e, a], [x1, t - e, b], [x1, t, b - e], [x1, t, a]], [1, 0, 0]);
      k.quad(pave, [x0, t, b - e], [x1, t, b - e], [x1, t, a], [x0, t, a]);
      k.quad(tint(pave, 1.05), [x0, t - e, b], [x1, t - e, b], [x1, t, b - e], [x0, t, b - e]);
      k.panel(conc, x0, lo, x1, t - e, b); grad(k, 0.72, 1);
      k.panel(conc, x0, base, x1, lo, b);
    }
    return end;
  }

  function joints(k: Kit, x0: number, x1: number, y0: number, y1: number, z: number, pitch = 3) {
    if (!k.hi) return;
    const n = Math.max(1, Math.round((x1 - x0) / pitch));
    for (let i = 1; i < n; i++) { const x = x0 + ((x1 - x0) * i) / n; k.panel(concD, x - 0.012, y0, x + 0.012, y1, z + 0.006); }
  }

  function entry(k: Kit, cx: number, y: number, w: number, h: number, z: number, rm: Room) {
    const x0 = cx - w / 2, x1 = cx + w / 2;
    pane(k, rm, x0, y, x1, y + h, z - 0.04);
    if (k.lo) return;
    const f = 0.06;
    k.box(alu, x0 - 0.02, y + h - 0.02, z - 0.06, x1 + 0.02, y + h + 0.1, z + 0.1, 'new');
    for (const x of [x0 - 0.04, x1 - f + 0.04]) k.box(alu, x, y, z - 0.06, x + f, y + h, z + 0.1, 'ntb');
    for (let i = 0; i < 2; i++) {
      const a = x0 + (i * w) / 2, b = a + w / 2, zz = z + 0.02;
      if (!k.hi) { k.panel(alu, a, y, b, y + 0.25, zz); k.panel(alu, cx - 0.08, y, cx + 0.08, y + h, zz); continue; }
      k.box(alu, a + 0.005, y, z - 0.04, a + 0.11, y + h, zz, 'ntb');
      k.box(alu, b - 0.11, y, z - 0.04, b - 0.005, y + h, zz, 'ntb');
      k.box(alu, a + 0.11, y + 0.01, z - 0.04, b - 0.11, y + 0.26, zz, 'nbew');
      k.box(alu, a + 0.11, y + h - 0.13, z - 0.04, b - 0.11, y + h, zz, 'ntew');
      k.box(steel, a + 0.11, y + 1.0, zz, b - 0.11, y + 1.05, zz + 0.05, 'n');
      const px = i ? a + 0.17 : b - 0.17;
      k.tube(steel, [[px, y + 0.8, zz + 0.07], [px, y + 1.35, zz + 0.07]], 0.016, 6);
      for (const t of [0.85, 1.3]) k.box(steel, px - 0.012, y + t, zz, px + 0.012, y + t + 0.025, zz + 0.07, 'ns');
    }
    if (k.hi) {
      k.box(aluD, x0 - 0.05, y, z - 0.1, x1 + 0.05, y + 0.015, z + 0.18, 'nb');
    }
  }

  function serviceDoor(k: Kit, cx: number, y: number, z: number, w = 1.2, h = 2.3, leaves = 1) {
    const leaf = mat('plain', 0x6b6e70, { r: 0.55, m: 0.2 }), x0 = cx - w / 2, x1 = cx + w / 2;
    if (k.lo) { k.panel(leaf, x0, y, x1, y + h, z + 0.05); return; }
    k.panel(gasket, x0 - 0.06, y, x1 + 0.06, y + h + 0.06, z + 0.03);
    k.box(dark, x0 - 0.08, y - 0.3, z, x0, y + h + 0.08, z + 0.1, 'nb');
    k.box(dark, x1, y - 0.3, z, x1 + 0.08, y + h + 0.08, z + 0.1, 'nb');
    k.box(dark, x0, y + h, z, x1 + 0.0, y + h + 0.08, z + 0.1, 'new');
    for (let i = 0; i < leaves; i++) {
      const a = x0 + (i * w) / leaves, b = a + w / leaves;
      k.box(leaf, a + 0.01, y - 0.3, z, b - 0.01, y + h - 0.01, z + 0.05, 'nb');
      if (!k.hi) continue;
      k.panel(steel, a + 0.04, y + 0.02, b - 0.04, y + 0.27, z + 0.056);
      const px = leaves === 2 && i ? a + 0.12 : b - 0.12;
      k.box(steel, px - 0.02, y + 0.95, z + 0.05, px + 0.02, y + 1.15, z + 0.11, 'n');
      k.box(aluD, a + 0.1, y + h - 0.16, z + 0.05, a + 0.45, y + h - 0.08, z + 0.11, 'n');
    }
    if (k.hi) {
      k.box(dark, cx - 0.18, y + h + 0.35, z, cx + 0.18, y + h + 0.55, z + 0.2, 'n');
      k.quad(M.lamp, [cx - 0.14, y + h + 0.345, z + 0.03], [cx + 0.14, y + h + 0.345, z + 0.03], [cx + 0.14, y + h + 0.345, z + 0.17], [cx - 0.14, y + h + 0.345, z + 0.17]);
    }
    k.box(conc, x0 - 0.4, y - 1, z - 0.3, x1 + 0.4, y + 0.03, z + 1.2, 'nb');
  }

  function buildAddition(k: Kit, gr: (e: Edge, u: number, d?: number) => number, f: AdditionFrame, blk: Blk) {
    const { X1, Z0, H, A0, A1, AX, AH } = f;
    const af = S(X1, AX, A1);
    const gg = Math.max(-0.5, gr(af, 7.5, 8)), T = gg + 1.1;
    const G0 = X1 + 3.2, G1 = AX - 4.6, R0 = 221, RD = 0.7, ZG = A1 - RD;
    const st = 4.1, F1 = T + st, GT = T + 3 * st + 3.5, F = [T, F1, F1 + st, F1 + 2 * st, GT];
    const glowF = [0.75, 0.55, 0.65, 0.4];

    k.solid(X1, -3, A0, AX - 1.2, AH, ZG);
    k.solid(X1, -3, A0, AX, AH, A1);
    if (k.hi) k.box(gasket, X1 + 0.5, -3, A0 + 0.5, AX - 1.1, AH - 0.5, ZG - 0.5, 'bt');

    const core = k.hi ? limeBack : limeFar;
    k.cap(roofM, rect(X1, A0, AX - 0.6, ZG), AH);
    k.wall(core, W(X1, A0, Z0), -3, AH);
    k.on(W(X1, A0, Z0), () => ashlar(k, 0, -0.3, Z0 - A0, AH, 0, { y: T }));

    const a = G0 - X1, b = G1 - X1, d = 243.1 - X1, zg = -RD + 0.06;
    stoneBox(k, G1, -3, ZG, AX, AH, A1, 'bn', roofM, 'se', T);
    k.wall(core, N(AX - 0.6, AX, ZG), -3, AH);
    const J = R0 + 2.4, low = H - 1;
    stoneBox(k, R0, GT, ZG, G1, AH, A1, 'ne', roofM, 's');
    stoneBox(k, R0, low, ZG, J, GT, A1, 'bnt', roofM, 'sw');
    stoneBox(k, R0, low, Z0, X1, AH, ZG, 'bse', roofM, 'nw');

    k.on(af, () => {
      k.panel(gasket, 0, -3, a, AH - 0.01, -RD);
      k.panel(gasket, a, -3, b, GT, -RD);
      const c0 = J - X1;
      k.panel(gasket, c0, low, 0, GT, -RD);

      k.box(dark, -0.05, T, -RD, a, GT, -0.4, 'bntw');
      siding(k, -0.05, T, a, GT, -0.4);
      if (k.hi) {
        k.box(alu, a - 0.06, T, -RD, a + 0.02, GT, -0.34, 'ntb');
        k.box(darkRib, 1.3, T + 2.5, -0.4, 1.65, T + 2.72, -0.22, 'n');
        k.quad(M.lamp, [1.34, T + 2.495, -0.36], [1.61, T + 2.495, -0.36], [1.61, T + 2.495, -0.25], [1.34, T + 2.495, -0.25]);
      }

      const Wd = 1.3, Nr = 0.65, dw = 1.05;
      const left = spaced(a, d - dw, [Nr, Wd, Wd]);
      const right = spaced(d + dw, b, [Wd, Wd, Nr, Wd, Wd, Wd, Wd, Nr, Wd, Wd, Wd, Nr, Wd]);
      const xs = [...left, d, ...right];
      const strip = xs.length - 4;
      const rows = [T, T + 2.45, F[1], F[1] + st * 0.4, F[2], F[2] + st * 0.4, F[3], F[3] + 1.75, GT];
      const groups = [0, 3, 7, 12, strip, xs.length - 1];
      const isPV = (i: number, j: number) => {
        if (i >= strip) return j !== 1 && !(i === strip + 2 && j % 2 === (j >= 6 ? 1 : 0));
        return j === 7 && i !== 4 && i !== 9 && i !== 13;
      };
      for (let fl = 0; fl < 4; fl++) for (let g = 0; g + 1 < groups.length; g++) {
        const i0 = groups[g], i1 = groups[g + 1];
        const dim = fl > 0 && hash(fl, g, 4) < 0.25;
        const rm = room([xs[i0], F[fl], xs[i1], F[fl + 1]], fl * 10 + g, dim ? 0.15 : glowF[fl] * (0.8 + 0.3 * hash(fl, g)));
        if (!k.hi && i1 <= strip) pane(k, rm, xs[i0], F[fl], xs[i1], fl === 3 ? rows[7] : F[fl + 1], zg);
        for (let i = i0; i < i1; i++) for (let j = fl * 2; j < fl * 2 + 2; j++) {
          if (j === 0 && (i === 3 || i === 4)) continue;
          if (isPV(i, j)) solar(k, xs[i], rows[j], xs[i + 1], rows[j + 1], zg);
          else if (k.hi || i >= strip || j === 7) pane(k, rm, xs[i], rows[j], xs[i + 1], rows[j + 1], zg);
        }
        if (fl === 0 && g === 1) entry(k, d, T, 2 * dw, 2.45, zg + 0.04, rm);
      }
      if (k.hi) {
        grid(k, xs.filter((_, i) => i !== 4), rows, zg, alu, (i, j) => j === 0 && i === 3);
        k.box(alu, d - 0.035, rows[1], zg, d + 0.035, GT, zg + 0.1, 'ntb');
        k.box(aluD, a, T, zg, xs[3], T + 0.14, zg + 0.11, 'nb');
        k.box(aluD, xs[5], T, zg, b, T + 0.14, zg + 0.11, 'nb');
        for (let i = 1; i < 4; i++) k.panel(slabEdge, a, F[i] - 0.3, xs[strip], F[i] + 0.12, zg + 0.01);
      } else grid(k, xs, rows, zg);

      const cy = H + 0.1, cxs = spaced(c0, 0, [Wd, Wd, Wd, Nr, Wd, Wd, Wd, Wd, Nr, Wd]);
      const crm = room([c0, cy - 1.5, 0, GT], 77, 0.3);
      k.panel(limeTrim, c0, low, 0, cy, zg);
      for (let i = 0; i + 1 < cxs.length; i++) (i === 4 || i === 8 ? pane(k, crm, cxs[i], cy, cxs[i + 1], GT, zg) : solar(k, cxs[i], cy, cxs[i + 1], GT, zg));
      grid(k, cxs, [cy, GT], zg);

      const s0 = 0.1, s1 = xs[strip], sz0 = -0.36, sz1 = 0.5, k0 = xs[2] - 0.1, k1 = xs[6] + 0.1;
      const arms = [0.8, 2.2, ...xs.slice(0, strip + 1).filter((_, i) => i % 2 === 0 || i === strip).map((x) => Math.min(x, s1 - 0.15))];
      for (let i = 1; i <= 3; i++) for (const [p, q] of i === 1 && k.hi ? [[s0, k0], [k1, s1]] : [[s0, s1]])
        sunshade(k, p, q, F[i] - 0.02, sz0, sz1, arms.filter((x) => x > p + 0.1 && x < q - 0.1), zg + 0.1);

      const ky = F1 - 0.2;
      k.box(alu, k0, ky, zg + 0.1, k1, F1 + 0.12, 0.95, 'n', aluD);
      if (k.hi) {
        k.box(aluD, k0 + 0.1, ky - 0.02, zg + 0.2, k1 - 0.1, ky, 0.85, 'nt');
        for (const o of [-1.4, 0, 1.4]) k.quad(M.lamp, [d + o - 0.12, ky - 0.03, 0.2], [d + o + 0.12, ky - 0.03, 0.2], [d + o + 0.12, ky - 0.03, 0.44], [d + o - 0.12, ky - 0.03, 0.44]);
      }
      k.light([d, T + 3, 2.5], 0xffe2b8, 1.2, 16);

      terrace(k, gr, af, d, T, gg, RD);
    });

    k.box(conc, AX - 0.7, -3, -370.5, AX + 1.6, T, A1, 'b', pave);
    k.box(conc, AX, -3, A1, AX + 1.6, T, A1 + 3.2, 'bwn', pave);
    k.solid(AX, -3, -368, AX + 1.6, T, A1 + 3.2);
    k.on(E(AX + 1.6, -370.5, A1 + 3.2), () => joints(k, 0, 13.7, -0.5, T, 0));
    const sg = gr(af, af.len + 0.8, 7);
    k.at(AX + 0.8, 0, A1 + 3.2, 0, () => {
      const e = steps(k, 0, 1.6, T, sg, 0);
      if (e > 0) handrail(k, [0.72, T, 0], [0.72, sg, e], 0.92, 0.25);
    });

    east(k, gr, f, T, F, glowF);
    north(k, gr, f, T, F);

    plant(k, blk, 240, -372, 245, -367, AH, AH + 3, true);
    plant(k, blk, 254, -377.5, 259.5, -368, AH, AH + 2.3, false);
    if (k.mid) {
      k.hvac(248, AH, -371, 3.2, 2.2, 1.4);
      k.hvac(249.5, AH, -376, 2.4, 1.8, 1.2);
    }
    if (k.hi) {
      k.box(aluD, 245, AH + 0.4, -370, 246.4, AH + 1.0, -369.2, '');
      k.box(aluD, 249.6, AH + 0.4, -370.2, 254, AH + 1.0, -369.4, '');
      for (const x of [251, 253]) k.cbox(dark, x, AH, -369.8, 0.1, 0.4, 0.9);
      k.cap(concD, rect(237, -365.5, 260, -364.7), AH + 0.02);
      for (const [x, z] of [[238.5, -377], [252, -363], [257, -364]]) k.cyl(aluD, x, AH, z, 0.08, 0.7, 6);
    }
  }

  function terrace(k: Kit, gr: (e: Edge, u: number, d?: number) => number, af: Edge, d: number, T: number, gg: number, RD: number) {
    const D = 3.2, e1 = af.len;
    k.box(conc, 0, -3, -RD, e1, T, D, 'ben', pave);
    k.solid(0, -3, -RD, e1, T, D);
    const end = steps(k, d, 5.4, T, gg, D, 0.38);
    for (const o of [-2.6, 2.6]) handrail(k, [d + o, T, D], [d + o, gg, end], 0.92, 0.3);
    const r0 = d + 4, r1 = e1 - 1, rg = Math.min(T - 0.3, gr(af, r1, D + 1));
    k.quad(pave, [r0, T, D + 2], [r1, rg, D + 2], [r1, rg, D], [r0, T, D]);
    k.polyTo(conc, [[r0, -3, D + 2], [r1, -3, D + 2], [r1, rg, D + 2], [r0, T, D + 2]], [0, 0, 1]);
    k.quad(pave, [d + 2.7, T, D + 2], [r0, T, D + 2], [r0, T, D], [d + 2.7, T, D]);
    k.panel(conc, d + 2.7, -3, r0, T, D + 2);
    k.quad(conc, [d + 2.7, -3, D], [d + 2.7, -3, D + 2], [d + 2.7, T, D + 2], [d + 2.7, T, D]);
    k.solid(d + 2.7, -3, D, r0, T, D + 2);
    k.solidQuad([r0, T, D], [r1, rg - 0.1, D], [r1, rg - 0.1, D + 2], [r0, T, D + 2]);
    handrail(k, [d + 2.8, T, D + 1.9], [r0, T, D + 1.9]);
    handrail(k, [r0, T, D + 1.9], [r1, rg, D + 1.9], 0.92, 0.3);
    joints(k, 0, d - 2.7, -0.5, T, D, 2.4);
    joints(k, r0, r1, -0.5, T, D);
    if (!k.hi) return;
    for (let x = 1.5; x < e1; x += 3) k.cap(concD, rect(x - 0.01, 0.05, x + 0.01, D), T + 0.006);
    k.cap(concD, rect(0, 1.6, e1, 1.62), T + 0.008);
    k.beam(conc, [r0, T + 0.05, D + 1.95], [r1, rg + 0.05, D + 1.95], 0.14, 0.12);
  }

  function east(k: Kit, gr: (e: Edge, u: number, d?: number) => number, f: AdditionFrame, T: number, F: number[], glowF: number[]) {
    const { A0, A1, AX, AH } = f, ZG = A1 - 0.7;
    const e = E(AX - 0.6, A0, ZG), L = e.len;
    const core = k.hi ? limeBack : limeFar;
    const by = F[1] - 0.5, top = AH + 0.2, ba = 3.2, bb = L + 0.3, ia = 5.3, ib = L - 2.0, out = 0.7, rec = 0.38;
    const w0 = ia + 1.1, w1 = w0 + 3.3, n0 = ib - 1.0;
    const trio = [1.3, 0.7, 1.3];
    k.on(e, () => {
      const sx = even(0, ba, 3), sy = [T, T + 2.45, F[1], (F[1] + F[2]) / 2, F[2], (F[2] + F[3]) / 2, F[3], (F[3] + F[4]) / 2, F[4], AH - 0.15];
      for (let i = 0; i < 5; i++) {
        const y0 = sy[i * 2], y1 = i < 4 ? sy[i * 2 + 2] : sy[9];
        const rm = room([0, y0, ba, y1], 100 + i, i < 4 ? glowF[i] : 0.2);
        if (i === 4) { k.panel(mat('glass', 0x34464c, { r: 0.15 }), 0, y0, ba, y1, 0, [[0, 0], [0.4, 0], [0.4, 0.3], [0, 0.3]]); continue; }
        if (k.hi) for (let c = 0; c < 3; c++) for (let r = 0; r < 2; r++) pane(k, rm, sx[c], sy[i * 2 + r], sx[c + 1], sy[i * 2 + r + 1], 0);
        else pane(k, rm, 0, y0, ba, y1, 0);
      }
      grid(k, sx, sy, 0);
      k.panel(alu, 0, AH - 0.15, ba, AH, 0.05);

      const g1: Rect = [ba, T, ia, by], g2: Rect = [w0, T, w1, by];
      const du = e.u(AX, -378.7), dg = gr(e, L - 2);
      k.panel(conc, 0, -3, L, T, 0.25);
      k.quad(conc, [L, -3, 0.25], [L, -3, 0], [L, T, 0], [L, T, 0.25]);
      k.cap(conc, rect(0, 0, L, 0.25), T);
      pierced(k, core, [ba, T, L, by], [g1, g2], 0, 0.25, (q) => ashlar(k, q[0], q[1], q[2], q[3], 0.25, { y: T }), 'e');
      const gr0 = room([ba, T, g1[2] + 1, by], 120, 0.75), gr1 = room([g2[0], T, g2[2], by], 121, 0.6);
      windowAt(k, g1, [1, 1], 2.45 / (by - T), 0, gr0);
      windowAt(k, g2, trio, 2.45 / (by - T), 0, gr1);
      serviceDoor(k, du, dg, 0.25);
      k.panel(core, ba, by, L, AH, 0);

      const holes: Rect[] = [1, 2, 3].map((i) => [ia, F[i] + 0.7, ib, F[i] + 3.5]);
      pierced(k, brick, [ba, by, bb, top], holes, 0, out, undefined, 'ewtb');
      holes.forEach((h, i) => {
        const [, y0, , y1] = h;
        for (const [p, q] of [[ia, w0], [w1, n0]]) {
          k.panel(core, p, y0, q, y1, rec);
          ashlar(k, p, y0, q, y1, rec, { y: y0, x: p, h: (y1 - y0) / 4 });
        }
        const glow = [0.7, 0.15, 0.6][i];
        windowAt(k, [w0, y0, w1, y1], trio, 0.72, rec - 0.1, room([w0, y0, w1, y1], 130 + i, glow, i === 1));
        windowAt(k, [n0, y0, ib, y1], [1], 0.72, rec - 0.1, room([n0, y0, ib, y1], 140 + i, [0, 0.6, 0.4][i], i === 2));
        for (const [x, s] of [[w0, 1], [w1, -1], [n0, 1]] as const) k.polyTo(limeTrim, [[x, y0, rec - 0.1], [x, y0, rec], [x, y1, rec], [x, y1, rec - 0.1]], [s, 0, 0]);
        if (k.mid) k.box(aluD, ia, y0, rec - 0.1, ib, y0 + 0.05, out + 0.05, 'new');
        if (k.hi) k.box(dark, ia, y1 - 0.03, rec - 0.1, ib, y1, out + 0.01, 'ntew');
      });
      if (k.mid) {
        k.box(alu, ba - 0.04, top - 0.08, -0.05, bb + 0.04, top + 0.06, out + 0.04, '');
      }
      k.quad(brick, [bb, by, 0], [L, by, 0], [L, AH, 0], [bb, AH, 0]);
      k.quad(brick, [bb, AH, 0], [ba, AH, 0], [ba, top, 0], [bb, top, 0]);
    });
  }

  function north(k: Kit, gr: (e: Edge, u: number, d?: number) => number, f: AdditionFrame, T: number, F: number[]) {
    const { X1, A0, AX, AH } = f;
    const e = N(X1, AX - 0.6, A0), L = e.len, g = gr(e, 2.2), plinth = 0.7;
    k.wall(conc, e, -3, plinth);
    k.wall(k.hi ? limeBack : limeFar, e, plinth, AH);
    k.on(e, () => {
      ashlar(k, 0, plinth, L, AH, 0, { y: plinth });
      joints(k, 0, L, -0.3, plinth, 0);
      serviceDoor(k, 2.2, g, 0.012, 1.8, 2.3, 2);
      if (k.lo) return;
      for (const u of [4.5, 13.5, 21]) k.panel(concD, u - 0.02, plinth, u + 0.02, AH - 0.1, 0.02);
      for (const [u, y] of [[8, F[3] + 1.2], [16.5, F[3] + 1.2], [17, T + 0.4]]) {
        k.box(aluD, u - 0.08, y - 0.08, 0, u + 2.48, y + 1.48, 0.05, 'n');
        siding(k, u, y, u + 2.4, y + 1.4, 0.055, 0.14);
      }
    });
  }

  function plant(k: Kit, blk: Blk, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, louvred: boolean) {
    blk(louvred ? dark : screenM, x0, z0, x1, z1, y1, louvred ? roofM : tint(screenM, 0.9), y0, false);
    if (k.lo) return;
    k.band(aluD, rect(x0, z0, x1, z1), y1 - 0.1, y1 + 0.05, 0.06);
    for (const e of [S(x0, x1, z1), N(x0, x1, z0), E(x1, z0, z1), W(x0, z0, z1)]) k.on(e, () => {
      if (louvred) siding(k, 0.05, y0 + 0.2, e.len - 0.05, y1 - 0.15, 0.01, 0.25);
      else if (k.hi) for (let x = 1.2; x < e.len - 0.3; x += 1.2) k.box(aluD, x - 0.03, y0, 0, x + 0.03, y1 - 0.1, 0.05, 'ntb');
      if (k.hi) for (const x of [0, e.len - 0.1]) k.box(aluD, x, y0, 0, x + 0.1, y1 - 0.1, 0.07, 'ntb');
    });
  }

  return buildAddition;
})();

