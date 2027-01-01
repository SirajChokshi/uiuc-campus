import { hideDoorLamp } from '../realism/mf-parts-core.ts';
import * as K from '../realism/mf-parts.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { simplify } from '../realism/mf-parts-core.ts';
import { SiteKit, type KitWall } from '../realism/mf-site-kit.ts';
import { MODE, SURF, at, material, cloneStyle, edgeAB, pt2, shade, type Detail, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Reg, type Style, type Surf, type Wall, type Win, type XZ, type Site } from './_api.ts';

const surf = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const dim = (f: Surf, k: number): Surf => ({ c: shade(f.c, k), s: f.s });
const tone = (f: Surf, k: number, w = 0): Surf => {
  const ch = (s: number, q: number) => Math.min(255, Math.max(0, Math.round(((f.c >> s) & 255) * q))) << s;
  return { c: ch(16, k * (1 + w)) | ch(8, k) | ch(0, k * (1 - w)), s: f.s };
};

const STUCCO = surf(0xc9c8c0, SURF.stucco);
const PRECAST = surf(0xd9d1b8, SURF.concrete);
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const finish = (f: Surf, name: string) => { Object.assign(f, material(name, hex(f.c), f)); };
const ROOF = surf(0xd4d6d6, SURF.membrane);
const DARK = surf(0x2a2c2e, SURF.metal);
const ALU = surf(0xb4b8bb, SURF.metal);
const LAMP = surf(0xffdcae, SURF.lamp);
const SHADES = [0xb4b0a4, 0xa29c8e, 0x8e9090, 0xbdb8ac].map((c) => surf(c));
const DRAPES = [0x8c7f6c, 0x5e6670, 0xa8a49a, 0x6e5a50, 0x70766a].map((c) => surf(c));

const SET_BACK = 512, PAINTED = 1024, CAPPED = 2048;
const WET_SILL = 8, WET_H = 4;
const wets = new Map<number, Glass>();
function wetGlass(w: number): Glass {
  let g = wets.get(w);
  if (!g) wets.set(w, (g = glass(w || 6, WET_H, { mode: w ? MODE.punched : MODE.ribbon, sill: WET_SILL, floorH: WET_SILL + WET_H + 1, bay: w ? w * 1.3 + 0.4 : 8, depth: 0.1 })));
  return g;
}

const hash = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

function bare(st: Style, wall: Surf) {
  st.wall = wall;
  st.win = { ...st.win, mode: MODE.none };
  st.pattern = 'none'; st.bays = undefined;
  st.ground = undefined; st.top = undefined; st.second = undefined;
  st.bands = false; st.cornice = 0; st.plinthH = 0; st.baseCourse = false;
  st.trimGiven = false;
  st.feat = new Set(['no_sign', 'no_clutter', 'no_cornice', 'no_chimney', 'no_hvac']);
}

function clad(d: Detail, reg: Reg, pick: (w: Wall) => Surf) {
  const made = new Map<Surf, Style>();
  for (const w of d.walls) {
    const f = pick(w);
    let st = made.get(f);
    if (!st) { st = cloneStyle(d.style); bare(st, f); reg(d, st); made.set(f, st); }
    w.style = st; w.bays = undefined;
  }
}

const cutsOf = (w: Wall) => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] }).cuts;

type Dir = 'N' | 'E' | 'S' | 'W';
const dirOf = (e: Edge): Dir => (Math.abs(e.nx) > Math.abs(e.nz) ? (e.nx > 0 ? 'E' : 'W') : e.nz > 0 ? 'S' : 'N');
const midOf = (e: Edge): XZ => pt2(e, e.len / 2);

interface Glass { w: number; h: number; sill: number; floorH: number; bay: number; frame: number; glass: number; lit: number; mode: number; cols: number; rows: number; depth: number; accent: number; bits: number; }
function glass(w: number, h: number, o: Partial<Glass> = {}): Glass {
  const sill = o.sill ?? 0.8;
  return { w, h, sill, floorH: Math.max(3.2, sill + h + 0.4), bay: Math.max(w + 0.5, 1.6), frame: 0xd9d4c8, glass: 0x4c5a64, lit: 0.5, mode: MODE.punched, cols: 1, rows: 1, depth: 0.18, accent: 0xcfc4ae, bits: 0, ...o };
}
const washes: Glass[] = [];
const ids = new WeakMap<object, Map<Glass, Map<number, number>>>();
function glassId(k: MassSite, g: Glass, bits: number, recess: number) {
  let by = ids.get(k.kit);
  if (!by) ids.set(k.kit, (by = new Map()));
  let made = by.get(g);
  if (!made) by.set(g, (made = new Map()));
  let id = made.get(bits);
  if (id === undefined) made.set(bits, (id = newGlass(k, g, bits, recess)));
  return id;
}
function newGlass(k: MassSite, g: Glass, bits: number, recess: number) {
  const own = k.detail.style.win;
  const win: Win = { mode: g.mode, floorH: g.floorH, w: g.w, h: g.h, sill: g.sill, recess, cols: g.cols, rows: g.rows, trim: g.accent, trimBits: bits, frame: g.frame, frameW: 0.06, seed: own.seed, lit: g.lit, room: own.room, band: 0, glass: g.glass, group: 1, shutter: 0, accent: g.accent, lift: 0, base: k.model.base };
  return k.kit.id(`campus-center|${JSON.stringify(win)}`, win);
}

interface Age { top?: number; len?: number; k?: number; pitch?: number; foot?: number; grime?: number }

class Pen {
  readonly k: MassSite; readonly m: MeshBuf; readonly e: Edge; readonly b: number; readonly lod: number; readonly near: boolean;
    z: number;
  private readonly u: number;
    kw?: KitWall;
    grain = 1;
  constructor(k: MassSite, e: Edge, z = 0) { this.k = k; this.m = k.m; this.e = e; this.b = k.model.base; this.lod = k.lod; this.near = k.lod === 0 && k.fine && k.close; this.z = z; this.u = e.a[0] * e.tx + e.a[1] * e.tz; }
  get len() { return this.e.len; }
  out(o: number) { const p = new Pen(this.k, this.e, this.z + o); p.kw = this.kw; p.grain = this.grain; return p; }
  p(s: number, y: number, o = 0): P3 { return at(this.e, s, this.b + y, this.z + o); }
  use(f: Surf) { this.m.paint(f, 0, this.k.gr); return this; }
  s(x: number, z: number) { return (x - this.e.a[0]) * this.e.tx + (z - this.e.a[1]) * this.e.tz; }

  private v(s: number, y: number, o: number, u: number, w: number) { const e = this.e, q = this.z + o; return this.m.v(e.a[0] + e.tx * s + e.nx * q, this.b + y, e.a[1] + e.tz * s + e.nz * q, e.nx, 0, e.nz, u * this.grain, w * this.grain); }
  private u0() { return this.u; }
  f(s0: number, s1: number, y0: number, y1: number, o = 0) {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    const u = this.u0(), b = this.b;
    this.m.q(this.v(s0, y0, o, u + s0, b + y0), this.v(s1, y0, o, u + s1, b + y0), this.v(s1, y1, o, u + s1, b + y1), this.v(s0, y1, o, u + s0, b + y1));
  }
  poly(pts: XZ[], o = 0) {
    const u = this.u0();
    let area = 0;
    for (let i = 0; i < pts.length; i++) { const a = pts[i], c = pts[(i + 1) % pts.length]; area += a[0] * c[1] - c[0] * a[1]; }
    const l = area < 0 ? [...pts].reverse() : pts, i0 = this.m.nv;
    for (const [s, y] of l) this.v(s, y, o, u + s, this.b + y);
    for (let i = 1; i < l.length - 1; i++) this.m.tri(i0, i0 + i, i0 + i + 1);
  }
  quad(pts: P3[], ds: number, dy: number, dout: number) {
    const e = this.e;
    if (pts.length === 4) { this.rect(pts[0][0], pts[0][1], pts[0][2], pts[1][0], pts[1][1], pts[1][2], pts[2][0], pts[2][1], pts[2][2], pts[3][0], pts[3][1], pts[3][2], ds, dy, dout); return; }
    this.m.faceTo(pts.map(([s, y, o]) => this.p(s, y, o)), e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
  }
  side(s: number, y0: number, y1: number, o0: number, o1: number, d: number) { this.rect(s, y0, o0, s, y0, o1, s, y1, o1, s, y1, o0, d, 0, 0); }
  rect(as: number, ay: number, ao: number, bs: number, by: number, bo: number, cs: number, cy: number, co: number, ds: number, dy: number, dO: number, fs: number, fy: number, fo: number) {
    const e = this.e, m = this.m, X = e.a[0], Z = e.a[1], tx = e.tx, tz = e.tz, ex = e.nx, ez = e.nz, z = this.z, Y = this.b;
    const ax = X + tx * as + ex * (z + ao), az = Z + tz * as + ez * (z + ao), bx = X + tx * bs + ex * (z + bo), bz = Z + tz * bs + ez * (z + bo);
    const cx = X + tx * cs + ex * (z + co), cz = Z + tz * cs + ez * (z + co), dx = X + tx * ds + ex * (z + dO), dz = Z + tz * ds + ez * (z + dO);
    ay += Y; by += Y; cy += Y; dy += Y;
    const ux = cx - ax, uy = cy - ay, uz = cz - az, vx = dx - bx, vy = dy - by, vz = dz - bz;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l < 2e-6) return;
    const flip = nx * (tx * fs + ex * fo) + ny * fy + nz * (tz * fs + ez * fo) < 0, k = (flip ? -1 : 1) / l;
    nx *= k; ny *= k; nz *= k;
    const h = Math.sqrt(nx * nx + nz * nz), px = h > 0.05 ? nz / h : 1, pz = h > 0.05 ? -nx / h : 0;
    const qx = ny * pz, qy = nz * px - nx * pz, qz = -ny * px;
    const G = this.grain;
    const i = m.v(ax, ay, az, nx, ny, nz, ax * px + az * pz, ax * qx + ay * qy + az * qz);
    if (flip) {
      m.v(dx, dy, dz, nx, ny, nz, dx * px + dz * pz, dx * qx + dy * qy + dz * qz);
      m.v(cx, cy, cz, nx, ny, nz, cx * px + cz * pz, cx * qx + cy * qy + cz * qz);
      m.v(bx, by, bz, nx, ny, nz, bx * px + bz * pz, bx * qx + by * qy + bz * qz);
    } else {
      m.v(bx, by, bz, nx, ny, nz, bx * px + bz * pz, bx * qx + by * qy + bz * qz);
      m.v(cx, cy, cz, nx, ny, nz, cx * px + cz * pz, cx * qx + cy * qy + cz * qz);
      m.v(dx, dy, dz, nx, ny, nz, dx * px + dz * pz, dx * qx + dy * qy + dz * qz);
    }
    if (G !== 1) for (let j = i * 10; j < i * 10 + 40; j += 10) { m.f[j + 6] *= G; m.f[j + 7] *= G; }
    m.q(i, i + 1, i + 2, i + 3);
  }
  lid(s0: number, s1: number, y: number, o0: number, o1: number, d: number) { this.rect(s0, y, o0, s1, y, o0, s1, y, o1, s0, y, o1, 0, d, 0); }

  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 0) {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    this.f(s0, s1, y0, y1, o1);
    const d = o1 - o0;
    if (this.lod === 2 || d < 0.005 || (this.lod === 1 && d < 0.06)) return;
    if (!(skip & 4)) this.side(s0, y0, y1, o0, o1, -1);
    if (!(skip & 8)) this.side(s1, y0, y1, o0, o1, 1);
    if (!(skip & 2)) this.lid(s0, s1, y1, o0, o1, 1);
    if (!(skip & 1)) this.lid(s0, s1, y0, o0, o1, -1);
  }
  sv(s: number, y: number, o: number, ds: number, dy: number, dout: number, ao: number) {
    const e = this.e, q = this.z + o, k = (0.5 + 0.5 * ao) / Math.sqrt(ds * ds + dy * dy + dout * dout);
    return this.m.v(e.a[0] + e.tx * s + e.nx * q, this.b + y, e.a[1] + e.tz * s + e.nz * q, (e.tx * ds + e.nx * dout) * k, dy * k, (e.tz * ds + e.nz * dout) * k, (this.u + s) * this.grain, (this.b + y) * this.grain);
  }
  private slope(a: P3, b: P3, c: P3, d: P3, ds: number, dy: number, ka: number, kb: number) {
    this.m.q(this.sv(a[0], a[1], a[2], ds, dy, 1, ka), this.sv(b[0], b[1], b[2], ds, dy, 1, ka), this.sv(c[0], c[1], c[2], ds, dy, 1, kb), this.sv(d[0], d[1], d[2], ds, dy, 1, kb));
  }
  sq(a: P3, b: P3, c: P3, d: P3, n: P3, ka = 1, kb = ka) {
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
    const flip = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0;
    const A = Math.abs(n[0]), B = Math.abs(n[1]), C = Math.abs(n[2]), u0 = this.u0();
    const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz;
    const flat = Math.abs(ux * vy - uy * vx) < Math.sqrt(gx * gx + gy * gy) * 0.8;
    const up = B > A && B > C, across = !up && A > C;
    const e = this.e, m = this.m, Y = this.b, inv = 1 / Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
    const nx = (e.tx * n[0] + e.nx * n[2]) * inv, ny = n[1] * inv, nz = (e.tz * n[0] + e.nz * n[2]) * inv, i = m.nv;
    for (let j = 0; j < 4; j++) {
      const p = j === 0 ? a : j === 1 ? b : j === 2 ? c : d, k = 0.5 + 0.5 * (j < 2 ? ka : kb), q = this.z + p[2];
      const u = across || (!up && flat) ? u0 + p[0] + p[2] : u0 + p[0], w = up || (!across && flat) ? Y + p[1] + p[2] : Y + p[1];
      m.v(e.a[0] + e.tx * p[0] + e.nx * q, Y + p[1], e.a[1] + e.tz * p[0] + e.nz * q, nx * k, ny * k, nz * k, u * this.grain, w * this.grain);
    }
    if (flip) this.m.q(i, i + 3, i + 2, i + 1); else this.m.q(i, i + 1, i + 2, i + 3);
  }
  fa(s0: number, s1: number, y0: number, y1: number, o: number, a0: number, a1 = a0) {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    this.m.q(this.sv(s0, y0, o, 0, 0, 1, a0), this.sv(s1, y0, o, 0, 0, 1, a0), this.sv(s1, y1, o, 0, 0, 1, a1), this.sv(s0, y1, o, 0, 0, 1, a1));
  }
  tint(i0: number, f: (s: number, y: number) => number) {
    const m = this.m;
    for (let i = i0; i < m.nv; i++) {
      const c = f(this.s(m.f[i * 10], m.f[i * 10 + 2]), m.f[i * 10 + 1] - this.b), j = i * 4;
      m.c[j] = c >> 16; m.c[j + 1] = (c >> 8) & 255; m.c[j + 2] = c & 255;
    }
  }
  recolor(i: number, c: number) { const a = this.m.c, j = i * 4; a[j] = c >> 16; a[j + 1] = (c >> 8) & 255; a[j + 2] = c & 255; }
  grad(f: Surf, s0: number, s1: number, y0: number, y1: number, o: number, k0: number, k1: number) {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    const i = this.m.nv, lo = shade(f.c, k0), hi = shade(f.c, k1);
    this.use(f).f(s0, s1, y0, y1, o);
    this.recolor(i, lo); this.recolor(i + 1, lo); this.recolor(i + 2, hi); this.recolor(i + 3, hi);
  }
  wet(i0: number, top: number, c = 0, w = 0, skip = 0, i1 = this.m.nv) {
    if (this.lod === 2) return;
    const q = w ? Math.max(0.5, Math.round(w * 4) / 4) : 0, g = wetGlass(q), id = glassId(this.k, g, CAPPED, g.depth);
    if (!id) return;
    const f = this.m.f, cell = Math.floor(hash(c + this.e.a[0], top) * 40) + 2, du = (cell + 0.5) * g.bay - c, dv = WET_SILL - 0.03 - skip - top + g.floorH * 2;
    for (let i = i0 * 10; i < i1 * 10; i += 10) { f[i + 6] = this.s(f[i], f[i + 2]) + du; f[i + 7] = f[i + 1] - this.b + dv; f[i + 8] = g.bay; f[i + 9] = id; }
  }
  wf(f: Surf, s0: number, s1: number, y0: number, y1: number, o: number, skip = 0, top = y1) {
    const i = this.m.nv;
    this.use(f).f(s0, s1, y0, y1, o);
    this.wet(i, top, s0, 0, skip);
  }
  sheet(S: number[], T: number[], at: (s: number, t: number) => P3, n: P3, col: (s: number, t: number) => number, ao: (s: number, t: number) => number = () => 1) {
    const m = this.m, i0 = m.nv, W = S.length, flat = Math.abs(n[1]) > 0.7;
    for (const t of T) for (const s of S) {
      const p = at(s, t), i = this.sv(p[0], p[1], p[2], n[0], n[1], n[2], ao(s, t));
      if (flat) m.f[i * 10 + 7] = (this.b + p[1] + p[2]) * this.grain;
      this.recolor(i, col(s, t));
    }
    const a = at(S[0], T[0]), b = at(S[W - 1], T[0]), c = at(S[0], T[T.length - 1]);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const flip = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0;
    for (let j = 0; j < T.length - 1; j++) for (let i = 0; i < W - 1; i++) {
      const q = i0 + j * W + i;
      if (flip) m.q(q, q + W, q + W + 1, q + 1); else m.q(q, q + 1, q + W + 1, q + W);
    }
    return i0;
  }
  aged(f: Surf, s0: number, s1: number, y0: number, y1: number, o: number, a: Age = {}) {
    const W = s1 - s0, H = y1 - y0;
    if (W < 1e-3 || H < 1e-3) return;
    this.use(f);
    const top = a.top ?? y1, len = a.len ?? 1.2, k = a.k ?? 0.1, foot = a.foot, seed = this.u * 0.37 + top * 1.3;
    const clean = (s: number, y: number) => {
      let v = 1 + 0.025 * Math.sin(s * 0.41 + y * 0.23 + this.u) + 0.015 * Math.sin(s * 0.93 - y * 0.61 + this.u * 2);
      if (foot !== undefined) v -= (a.grime ?? 0.1) * Math.max(0, 1 - Math.max(0, y - foot) / 0.7) * (0.7 + 0.3 * Math.sin(s * 1.7 + this.u));
      return v;
    };
    if (!this.near || W < 0.3 || H < 0.25) {
      if (this.lod) { this.f(s0, s1, y0, y1, o); return; }
      const i = this.m.nv;
      this.f(s0, s1, y0, y1, o);
      const hang = (y: number) => k * 0.35 * Math.max(0, 1 - (top - y) / len);
      [s0, s1, s1, s0].forEach((s, j) => { const y = j < 2 ? y0 : y1; this.recolor(i + j, shade(f.c, clean(s, y) - hang(y))); });
      return;
    }
    const S = [s0], D = [0], L = [1], pitch = a.pitch ?? 0.55;
    if (k > 0 && top - len < y1) {
      let s = s0 + 0.08 + hash(s0, seed) * pitch;
      while (s < s1 - 0.35) {
        const h = hash(s * 1.9, seed), g = hash(seed, s * 0.7), w = 0.12 + 0.45 * g * g;
        if (h > 0.35 && s + 2 * w < s1 - 0.06) {
          const c = s + w;
          S.push(s, c, s + 2 * w); D.push(0, k * (0.3 + 0.9 * hash(c, seed + 3) ** 1.5), 0); L.push(1, len * (0.35 + 0.75 * hash(seed + 7, c)), 1);
          L[L.length - 3] = L[L.length - 1] = L[L.length - 2];
        }
        s += 2 * w + 0.05 + pitch * 2.4 * hash(s, seed + 1) ** 2;
      }
    }
    if (S.length === 1) { const n = Math.ceil(W / 3); for (let i = 1; i < n; i++) { S.push(s0 + (W * i) / n); D.push(0); L.push(1); } }
    S.push(s1); D.push(0); L.push(1);
    const T = [y0, y1];
    for (const y of [top - len * 0.35, top - len * 1.1, foot === undefined ? -99 : foot + 0.3, foot === undefined ? -99 : foot + 0.7]) if (y > y0 + 0.08 && y < y1 - 0.08 && (k > 0 || (foot !== undefined && y < foot + 0.8)) && T.every((t) => Math.abs(t - y) > 0.12)) T.push(y);
    T.sort((p, q) => p - q);
    const m = this.m, i0 = m.nv, n = S.length;
    for (const y of T) for (let i = 0; i < n; i++) {
      const d = Math.max(0, top - y), fall = Math.max(0, 1 - d / L[i]), band = k * 0.3 * Math.max(0, 1 - d / (len * 0.5));
      const v = this.v(S[i], y, o, this.u + S[i], this.b + y);
      this.recolor(v, tone(f, clean(S[i], y) - band - D[i] * fall * (0.4 + 0.6 * fall), -D[i] * fall * 0.08).c);
    }
    for (let j = 0; j < T.length - 1; j++) for (let i = 0; i < n - 1; i++) { const q = i0 + j * n + i; m.q(q, q + 1, q + n + 1, q + n); }
  }
  turned(s: number, o: number, prof: [number, number, number?][], n = 10) {
    const m = this.m, i0 = m.nv;
    prof.forEach(([r, y, c], j) => {
      const a = prof[Math.max(0, j - 1)], b = prof[Math.min(prof.length - 1, j + 1)], dr = b[0] - a[0], dy = b[1] - a[1];
      for (let i = 0; i <= n; i++) {
        const t = (i / n) * Math.PI * 2, x = Math.cos(t), z = Math.sin(t), v = this.sv(s + x * r, y, o + z * r, x * dy, -dr, z * dy, 1);
        m.f[v * 10 + 6] = this.u + s + (i / n) * 0.6;
        if (c !== undefined) this.recolor(v, c);
      }
    });
    for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < n; i++) { const q = i0 + j * (n + 1) + i; m.q(q, q + n + 1, q + n + 2, q + 1); }
  }
  disc(s: number, y: number, r: number, o: number, n = 10) {
    this.poly(Array.from({ length: n }, (_, i): XZ => [s + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r]), o);
  }
  flank(s: number, o: number, d: number) {
    const a = this.p(s, 0, o), b = this.p(s, 0, o - d);
    return new Pen(this.k, edgeAB([a[0], a[2]], [b[0], b[2]]));
  }
  cast(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, c = 0.03, skip = 0) {
    if (!this.near) { this.box(s0, s1, y0, y1, o0, o1, skip); return; }
    const a = skip & 4 ? s0 : s0 + c, b = skip & 8 ? s1 : s1 - c, lo = skip & 1 ? y0 : y0 + c, hi = skip & 2 ? y1 : y1 - c, q = o1 - c;
    this.f(a, b, lo, hi, o1);
    if (!(skip & 4)) { this.sq([s0, lo, q], [s0, hi, q], [a, hi, o1], [a, lo, o1], [-0.7, 0, 0.7]); this.side(s0, y0, y1, o0, q, -1); }
    if (!(skip & 8)) { this.sq([s1, lo, q], [s1, hi, q], [b, hi, o1], [b, lo, o1], [0.7, 0, 0.7]); this.side(s1, y0, y1, o0, q, 1); }
    if (!(skip & 2)) { this.sq([s0, y1, q], [s1, y1, q], [b, hi, o1], [a, hi, o1], [0, 0.7, 0.7]); this.lid(s0, s1, y1, o0, q, 1); }
    if (!(skip & 1)) { this.sq([s0, y0, q], [s1, y0, q], [b, lo, o1], [a, lo, o1], [0, -0.6, 0.8], 0.8); this.lid(s0, s1, y0, o0, q, -1); }
  }
  sunk(f: Surf, s0: number, s1: number, y0: number, y1: number, o: number, t: number, d: number) {
    const a = s0 + t, b = s1 - t, lo = y0 + t, hi = y1 - t, i = o - d;
    this.use(f);
    if (this.lod) { this.fa(a, b, lo, hi, o + 0.03, 0.55); return; }
    this.fa(a, b, lo, hi, i, 0.95, 0.85);
    this.sq([s0, y0, o], [s1, y0, o], [b, lo, i], [a, lo, i], [0, 0.25, 1], 0.85, 0.75);
    this.sq([s0, y1, o], [s1, y1, o], [b, hi, i], [a, hi, i], [0, -0.35, 1], 0.6, 0.35);
    this.sq([s0, y0, o], [s0, y1, o], [a, hi, i], [a, lo, i], [0.35, 0, 1], 0.8, 0.6);
    this.sq([s1, y0, o], [s1, y1, o], [b, hi, i], [b, lo, i], [-0.35, 0, 1], 0.8, 0.6);
  }
  relief(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 0) {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    if (this.lod) { this.f(s0, s1, y0, y1, o1); return; }
    const t = Math.min(Math.max(0.14, (o1 - o0) * 2.5), (y1 - y0) * 0.4, (s1 - s0) * 0.4);
    const lo = skip & 1 ? y0 : y0 + t, hi = skip & 2 ? y1 : y1 - t * 0.7, a = skip & 4 ? s0 : s0 + t * 0.7, b = skip & 8 ? s1 : s1 - t * 0.7;
    this.f(a, b, lo, hi, o1);
    if (!(skip & 1)) this.slope([s0, y0, o0], [s1, y0, o0], [b, lo, o1], [a, lo, o1], 0, -0.3, 0.55, 0.9);
    if (!(skip & 2)) this.slope([s1, y1, o0], [s0, y1, o0], [a, hi, o1], [b, hi, o1], 0, 0.3, 0.85, 1);
    if (!(skip & 4)) this.slope([s0, y1, o0], [s0, y0, o0], [a, lo, o1], [a, hi, o1], -0.3, 0, 0.7, 0.95);
    if (!(skip & 8)) this.slope([s1, y0, o0], [s1, y1, o0], [b, hi, o1], [b, lo, o1], 0.3, 0, 0.7, 0.95);
  }
  bar(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
    if (!this.near) { this.f(s0, s1, y0, y1, o1); return; }
    const t = Math.min(0.03, (y1 - y0) / 3);
    this.f(s0, s1, y0 + t, y1 - t, o1);
    this.slope([s0, y0, o0], [s1, y0, o0], [s1, y0 + t, o1], [s0, y0 + t, o1], 0, 0, 0.9, 1);
    this.slope([s1, y1, o0], [s0, y1, o0], [s0, y1 - t, o1], [s1, y1 - t, o1], 0, 0, 0.95, 1);
  }
  stile(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
    if (!this.near) { this.f(s0, s1, y0, y1, o1); return; }
    const t = Math.min(0.025, (s1 - s0) / 3);
    this.f(s0 + t, s1 - t, y0, y1, o1);
    this.slope([s0, y1, o0], [s0, y0, o0], [s0 + t, y0, o1], [s0 + t, y1, o1], 0, 0, 0.95, 1);
    this.slope([s1, y0, o0], [s1, y1, o0], [s1 - t, y1, o1], [s1 - t, y0, o1], 0, 0, 0.95, 1);
  }
  solid(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
    this.box(s0, s1, y0, y1, o0, o1);
    this.rect(s0, y0, o0, s1, y0, o0, s1, y1, o0, s0, y1, o0, 0, 0, -1);
  }
  reveal(f: Surf, s0: number, s1: number, y0: number, y1: number, d: number, o = 0) {
    this.use(dim(f, 0.9));
    const i0 = this.m.nv;
    this.side(s0, y0, y1, o - d, o, 1); this.side(s1, y0, y1, o - d, o, -1);
    if (d < 0.12) this.lean(i0, 1.2, true);
    this.use(dim(f, 0.9));
    const drop = Math.min(0.05, d * 0.4);
    this.slope([s0, y1 - drop, o - d], [s1, y1 - drop, o - d], [s1, y1, o], [s0, y1, o], 0, -0.4, 0.55, 0.8);
    this.use(f); this.lid(s0, s1, y0, o - d, o, 1);
  }
  lean(i0: number, k: number, all = false) {
    const f = this.m.f, e = this.e;
    for (let i = i0 * 10; i < this.m.nv * 10; i += 10) {
      if (!all && f[i + 4] > -0.2) continue;
      const x = f[i + 3] + e.nx * k, y = f[i + 4], z = f[i + 5] + e.nz * k, l = Math.sqrt(x * x + y * y + z * z);
      f[i + 3] = x / l; f[i + 4] = y / l; f[i + 5] = z / l;
    }
  }
  mould(s0: number, s1: number, prof: XZ[], x0 = 0, x1 = 0, back = 0) {
    if (!this.near && prof.length > 12) prof = simplify(prof, 0.5);
    const i0 = this.m.nv;
    for (let i = 0; i < prof.length - 1; i++) {
      const [a, ya] = prof[i], [c, yc] = prof[i + 1];
      this.quad([[s0 - a * x0, ya, a], [s1 + a * x1, ya, a], [s1 + c * x1, yc, c], [s0 - c * x0, yc, c]], 0, a - c, yc - ya);
    }
    this.lean(i0, 1.2);
    for (const [s, x, d] of [[s0, x0, -1], [s1, x1, 1]] as const) {
      if (x) continue;
      for (let i = 0; i < prof.length - 1; i++) {
        const [a, ya] = prof[i], [c, yc] = prof[i + 1];
        if (yc - ya > 1e-3) this.quad([[s, ya, back], [s, ya, a], [s, yc, c], [s, yc, back]], d, 0, 0);
      }
    }
  }
  vault(s0: number, s1: number, Y: (s: number) => number, o0: number, o1: number, n: number, d: number) {
    const i0 = this.m.nv;
    for (let i = 0; i <= n; i++) {
      const s = s0 + ((s1 - s0) * i) / n, y = Y(s), t = (Y(s + 0.01) - Y(s - 0.01)) / 0.02;
      this.sv(s, y, o0, -t * d, d, d < 0 ? 0.6 : 0, d < 0 ? 0.7 : 1); this.sv(s, y, o1, -t * d, d, d < 0 ? 0.6 : 0, 1);
    }
    for (let i = 0; i < n; i++) { const a = i0 + i * 2; if (d > 0) this.m.q(a, a + 1, a + 3, a + 2); else this.m.q(a, a + 2, a + 3, a + 1); }
  }
  beam(a: P3, c: P3, w: number) { this.m.beam(this.p(...a), this.p(...c), w); }
  cyl(s: number, o: number, y0: number, y1: number, r: number, n = 8, r1 = r) { const [x, y, z] = this.p(s, y0, o); this.m.cyl(x, y, z, r, r1, y1 - y0, this.lod ? 5 : n); }

  private cell(s: number, y: number, w: number, h: number, o: number, u: number, v: number) {
    const keep = this.grain;
    this.grain = 1;
    this.m.q(this.v(s, y, o, u, v), this.v(s + w, y, o, u + w, v), this.v(s + w, y + h, o, u + w, v + h), this.v(s, y + h, o, u, v + h));
    this.grain = keep;
  }
  pane(g: Glass, s: number, y: number, o: number, i = 0, j = 0, painted = this.lod > 0) {
    const id = glassId(this.k, g, SET_BACK | (painted ? PAINTED : 0), g.depth);
    this.m.paint(surf(g.frame), id, g.bay);
    const u = i * g.bay + (g.bay - g.w) / 2, v = j * g.floorH + g.sill;
    this.cell(s, y, g.w, g.h, o, u, v);
  }
  wash(i0: number, share: number) {
    const step = Math.round(share * 25);
    if (step < 1) return;
    const c = 0.002, g = washes[step] ?? (washes[step] = glass(c, (c * step) / 25, { mode: MODE.parking, sill: 0, floorH: c, bay: c, depth: 0.3 }));
    const id = glassId(this.k, g, 0, g.depth), f = this.m.f;
    for (let i = i0 * 10; i < this.m.nv * 10; i += 10) { f[i + 6] = f[i] * 4 + 2000; f[i + 7] = (f[i + 1] + f[i + 2]) * 4 + 2000; f[i + 8] = c; f[i + 9] = id; }
  }
  part(g: Glass, s: number, y: number, h: number, o: number, i = 0, j = 0, painted = this.lod > 0) {
    const id = glassId(this.k, g, SET_BACK | (painted ? PAINTED : 0), g.depth);
    this.m.paint(surf(g.frame), id, g.bay);
    const u = i * g.bay + (g.bay - g.w) / 2, v = j * g.floorH + g.sill;
    this.cell(s, y, g.w, h, o, u, v);
  }
  framed(f: Surf, s0: number, s1: number, y0: number, y1: number, o: number, t = 0.09, d = 0.05) {
    if (this.lod === 2) return;
    this.use(f);
    if (this.lod || !this.k.fine) { this.fa(s0 + t, s1 - t, y0 + t, y1 - t, o + 0.03, 0.6); return; }
    const e = 0.1, O = o + d, a = s0 + e, b = s1 - e, lo = y0 + e, hi = y1 - e * 0.7;
    this.sq([s0, y0, o], [s1, y0, o], [b, lo, O], [a, lo, O], [0, -0.3, 1], 0.5, 0.85);
    this.sq([s0, y1, o], [s1, y1, o], [b, hi, O], [a, hi, O], [0, 0.3, 1], 0.85, 1);
    this.sq([s0, y0, o], [s0, y1, o], [a, hi, O], [a, lo, O], [-0.3, 0, 1], 0.7, 0.95);
    this.sq([s1, y0, o], [s1, y1, o], [b, hi, O], [b, lo, O], [0.3, 0, 1], 0.7, 0.95);
    this.f(a, b, lo, lo + t, O); this.f(a, b, hi - t, hi, O);
    this.f(a, a + t, lo + t, hi - t, O); this.f(b - t, b, lo + t, hi - t, O);
    this.sunk(f, a + t, b - t, lo + t, hi - t, O, Math.min(0.12, (hi - lo) * 0.15), d - 0.01);
  }
  grid(g: Glass, wall: Surf, s: number, y: number, n: number, rows: number, o: number, i = 0) {
    const id = glassId(this.k, g, g.bits, g.depth);
    this.m.paint(wall, id, g.bay);
    const u = i * g.bay, W = n * g.bay, H = rows * g.floorH;
    this.cell(s, y, W, H, o, u, 0);
  }
  window(g: Glass, wall: Surf, s: number, y: number, i: number, j: number, rail = 0, frame = surf(g.frame), slats = false) {
    const s1 = s + g.w, y1 = y + g.h;
    const h = hash(i * 7.1 + this.e.a[0], j * 3.3 + y), u = hash(j * 5.3 + i, this.e.a[1] + y * 1.9), v = hash(u * 31, h * 17);
    const dress = !rail ? 'open' : !slats ? (h < 0.45 ? 'open' : h < 0.85 ? 'shade' : 'drape') : h < 0.32 ? 'open' : h < 0.58 ? 'shade' : h < 0.8 ? 'slats' : 'drape';
    const drop = u < 0.3 ? 0.15 + u : u < 0.75 ? 0.45 + (u - 0.3) : 0.9 + (u - 0.75) * 0.4;
    const cloth = dress === 'drape' ? DRAPES[Math.floor(v * DRAPES.length)] : tone(SHADES[Math.floor(v * SHADES.length)], slats ? 1 : 0.9);
    const cover = (a: number, b: number, lo: number, hi: number, q: number, f: Surf) => {
      if (dress === 'open') return;
      if (dress !== 'drape') { this.use(f).f(a, b, hi - drop * (hi - lo), hi, q); return; }
      const w = (b - a) * (0.18 + 0.3 * u);
      this.use(f).f(a, a + w, lo, hi, q);
      if (v < 0.7) this.f(b - w * 0.8, b, lo, hi, q);
    };
    if (this.lod) {
      this.pane(g, s, y, 0.03, i, j, true);
      if (slats) cover(s + 0.07, s1 - 0.07, y + rail + 0.05, y1 - 0.07, 0.045, dim(cloth, 0.85));
      if (rail) this.use(frame).f(s, s1, y + rail - 0.04, y + rail + 0.04, 0.05);
      return;
    }
    const o = -g.depth, t = 0.06, fo = o + 0.05;
    this.reveal(wall, s, s1, y, y1, g.depth);
    this.pane(g, s, y, o, i, j, !this.near);
    if (!this.near) {
      cover(s + t, s1 - t, y + rail + 0.05, y1 - t, o + 0.012, cloth);
      if (rail) this.use(frame).f(s, s1, y + rail - 0.04, y + rail + 0.04, o + 0.02);
      return;
    }
    this.use(frame);
    this.stile(s, s + t + 0.03, y, y1, o, fo); this.stile(s1 - t - 0.03, s1, y, y1, o, fo);
    this.bar(s + t, s1 - t, y - 0.02, y + t, o, fo - 0.005); this.bar(s + t, s1 - t, y1 - t - 0.03, y1 - 0.02, o, fo - 0.005);
    if (rail) this.bar(s + t, s1 - t, y + rail - 0.05, y + rail + 0.05, o, fo - 0.01);
    for (let c = 1; c < g.cols; c++) { const x = s + (g.w * c) / g.cols; this.stile(x - 0.045, x + 0.045, y + t, y1 - t, o, fo - 0.01); }
    if (!rail) return;
    const q = o + 0.025, r0 = y + rail + 0.05, r1 = y1 - t;
    this.stile(s + t, s + t + 0.06, r0, r1, o, q); this.stile(s1 - t - 0.06, s1 - t, r0, r1, o, q);
    const a = s + t + 0.04, b = s1 - t - 0.04, foot = r1 - drop * (r1 - r0);
    if (dress === 'slats') {
      const n = Math.max(3, Math.round((r1 - foot) / 0.11)), p = (r1 - foot) / n;
      this.use(dim(cloth, 0.78)).f(a, b, foot, r1, o + 0.008);
      this.use(cloth);
      for (let k = 0; k < n; k++) {
        const y2 = r1 - k * p, y3 = y2 - p * 0.8;
        this.sq([a, y3, o + 0.02], [b, y3, o + 0.02], [b, y2, o + 0.01], [a, y2, o + 0.01], [0, 0.35, 1], 1, 0.7);
      }
      this.use(dim(cloth, 1.05)).f(a, b, foot - 0.03, foot + 0.01, o + 0.022);
    } else if (dress === 'shade') {
      this.use(cloth).fa(a, b, foot, r1, o + 0.012, 0.95, 0.75);
      this.use(dim(cloth, 0.8)).f(a, b, foot, foot + 0.04, o + 0.016);
    } else if (dress === 'drape') {
      const w = (b - a) * (0.18 + 0.3 * u);
      this.use(cloth);
      for (const [l, r] of v < 0.7 ? [[a, a + w], [b - w * 0.8, b]] : [[a, a + w]]) {
        const n = Math.max(3, Math.round((r - l) / 0.07)), p = (r - l) / n;
        for (let k = 0; k < n; k++) {
          const x = l + k * p, d = k % 2 ? -0.8 : 0.8;
          this.sq([x, r0, o + 0.014], [x + p, r0, o + 0.014], [x + p, r1, o + 0.014], [x, r1, o + 0.014], [d, 0, 1], 0.9, 0.7);
        }
      }
    }
  }
  sign(text: string, s: number, y: number, w: number, h: number, o: number, fg: number, bg: number, opt: { lit?: boolean; bare?: boolean; cut?: boolean; lines?: string[]; font?: string } = {}) {
    if (this.lod > 1) return;
    const depth = opt.bare && !opt.cut ? 0.05 : 0;
    this.k.signs.push({ text, p: this.p(s, y, o + 0.03 + depth), nx: this.e.nx, nz: this.e.nz, w, h, fg, bg, serif: false, lit: !!opt.lit, font: opt.font, lines: opt.lines,
      bare: opt.bare || opt.cut ? { depth, layers: this.lod || opt.cut ? 0 : 3, markColor: 0xe9e6df, shadow: shade(bg, 0.5) } : undefined });
  }
}

function arch(s0: number, s1: number, y: number, rise: number) {
  const hw = (s1 - s0) / 2, c = s0 + hw, R = (hw * hw + rise * rise) / (2 * rise), cy = y + rise - R;
  return (s: number) => cy + Math.sqrt(Math.max(0, R * R - (s - c) ** 2));
}
function archFill(P: Pen, f: Surf, s0: number, s1: number, Y: (s: number) => number, top: number, d: number, n = 12, o = 0) {
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, c = s0 + ((s1 - s0) * (i + 1)) / n, ya = Y(a), yc = Y(c);
    P.use(f).poly([[a, ya], [c, yc], [c, top], [a, top]], o);
    if (d > 0) { const i0 = P.m.nv; P.use(dim(f, 0.75)).quad([[a, ya, o], [c, yc, o], [c, yc, o - d], [a, ya, o - d]], ya - yc, a - c, 0); P.lean(i0, 0.8); }
  }
}
function archBand(P: Pen, f: Surf, s0: number, s1: number, Y: (s: number) => number, t: number, o0: number, o1: number, n = 12) {
  P.use(f);
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, c = s0 + ((s1 - s0) * (i + 1)) / n, ya = Y(a), yc = Y(c);
    P.poly([[a, ya], [c, yc], [c, yc + t], [a, ya + t]], o1);
    if (P.lod === 2 || o1 - o0 < 0.005) continue;
    const i0 = P.m.nv;
    P.quad([[a, ya, o0], [c, yc, o0], [c, yc, o1], [a, ya, o1]], ya - yc, a - c, 0);
    P.lean(i0, 1);
    P.quad([[a, ya + t, o0], [c, yc + t, o0], [c, yc + t, o1], [a, ya + t, o1]], yc - ya, c - a, 0);
  }
}

interface Hole { s0: number; s1: number; y0: number; y1: number }
function cut(m: Model, w: Wall, h: Hole) { cutsOf(w).push({ s0: h.s0, s1: h.s1, y0: m.base + h.y0, y1: m.base + h.y1 }); }
function patch(P: Pen, f: Surf, holes: Hole[]) { P.use(f); for (const h of holes) P.f(h.s0, h.s1, h.y0, h.y1, 0); }

const edge = (a: XZ, b: XZ) => edgeAB(a, b);

function partsOf(k: MassSite) {
  const kit = new SiteKit(k);
  return { kit, on: new Map<Wall, KitWall>(kit.walls.map((w) => [w.raw, w])) };
}



const COURT = 12.9, PODIUM = 16.4, DECK = 24.2, TOP = 24.8;
const LIGHT = dim(PRECAST, 1.03), FIELD = tone(PRECAST, 1.075, -0.012), JOINT = dim(PRECAST, 0.55), PLINTH = tone(PRECAST, 0.93, -0.012);
const piece = (a: number, b: number, f = PRECAST) => tone(f, 0.965 + 0.06 * hash(a * 1.7, b * 2.3), (hash(b, a * 0.3) - 0.5) * 0.02);
const INSIDE = surf(0xa09c93), SOFFIT = surf(0xb0aca2), FLOOR = surf(0x8a8780), RIB = surf(0x9c988f), FAR = surf(0x5a5853), DAYLIGHT = surf(0x6c6e6e);
const YELLOW = surf(0xd2a01e), STEEL = surf(0x8e9295, SURF.metal);
const FRAME = surf(0xe2ded4);
const sc = (f: Surf, k: number) => dim(f, k).c;


interface Slot extends Hole { d: number; rise?: number; floor: number }
const DEEP = 2.6;

type Side = 'N' | 'W' | 'S' | 'court' | 'none';
function sideOf(e: Edge): Side {
  const d = dirOf(e), [x, z] = midOf(e);
  if (d === 'N' && z < -430) return 'N';
  if (d === 'W' && x < -338) return 'W';
  if (d === 'S' && z > -383) return 'S';
  if (d === 'E' && x > -306) return 'none';
  return 'court';
}

const NB: [number, number][] = [[1.5, 18.6], [20.0, 32.3], [33.5, 37.7]];
const UP0 = 12.8;
const ENTRY: [number, number] = [8.4, 15.4], EXIT: [number, number] = [33.9, 37.5];
const GWIN: [number, number][] = [[17.2, 21.2], [25.1, 29.7]];
const MIDPIER = 31.6;
const BRONZE = surf(0x3d3f41, SURF.metal), BRONZE_HI = surf(0x55585b), GASKET = surf(0x121314);
const GROUND_GLASS = (w: number) => glass(w, 2.1, { sill: 0.9, floorH: 4, bay: w + 0.6, cols: Math.round(w / 1.3), frame: 0x34373a, glass: 0x3c474e, lit: 1, depth: 0.36 });
const GG = GWIN.map(([a, b]) => GROUND_GLASS(Math.round((b - a) * 100) / 100));
const COL0 = 1.2, COLN = 6, COLW = 6.3, PIER = 0.8, COL1 = COL0 + COLN * COLW;
const SB: [number, number][] = [[0.9, 18.6], [19.8, 37.5]];

function slots(side: Side): Slot[] { return [...tier(side, false), ...tier(side, true)]; }
function tier(side: Side, upper: boolean): Slot[] {
  const out: Slot[] = [];
  const add = (s0: number, s1: number, y0: number, y1: number, floor: number, rise?: number, d = DEEP) => out.push({ s0, s1, y0, y1, d, floor, rise });
  if (side === 'N') NB.forEach(([a, b], i) => {
    if (upper) add(a, b, i ? UP0 : 12.2, i === 1 ? 14.6 : i ? 15.0 : 15.2, 11.6, i === 1 ? undefined : i ? 1.2 : 1.9);
    else { add(a, b, 4.75, 6.6, 4.3); add(a, b, 8.9, 10.35, 7.8); }
  });
  if (side === 'N' && !upper) { add(ENTRY[0], ENTRY[1], -0.3, 3.0, 0, undefined, 7); add(EXIT[0], EXIT[1], -0.3, 3.0, 0, undefined, 7); }
  if (side === 'W') {
    if (upper) { add(COL1 + 0.4, 51.5, 14.6, 15.7, COURT); }
    else { for (let i = 0; i < COLN; i++) add(COL0 + i * COLW + PIER / 2, COL0 + (i + 1) * COLW - PIER / 2, 10.4, 15.9, 9.6, undefined, 4); add(COL1 + 0.4, 51.5, 11.3, 12.4, 10.2); add(1.2, 25.5, 5.4, 7.0, 4.3); add(26.7, 51.5, 5.4, 7.0, 4.3); }
  }
  if (side === 'S') for (const [a, b] of SB) {
    if (upper) add(a, b, 14.1, 15.6, COURT);
    else { add(a, b, 0.6, 3.3, 0.2); add(a, b, 5.3, 7.0, 4.3); add(a, b, 9.5, 11.2, 8.5); }
  }
  return out;
}

const farGlass = new Map<string, Glass>();
function deckGlass(w: number, h: number, sill: number) {
  sill = Math.max(sill, 3);
  const q = (v: number) => Math.round(v * 20) / 20, key = `${q(w)}|${q(h)}|${q(sill)}`;
  let g = farGlass.get(key);
  if (!g) farGlass.set(key, (g = glass(w, h, { mode: MODE.parking, sill: q(sill), floorH: Math.max(3.6, q(sill + h + 0.5)), bay: w + 1, depth: 0.5, frame: PRECAST.c, accent: PRECAST.c })));
  return g;
}

function slot(P: Pen, h: Slot, key: number) {
  const { s0, s1, y0, y1, d } = h, w = s1 - s0, ground = y0 < 0.5 && h.floor <= 0.2 && d > 5;
  const lo = ground ? 0 : y0, Y = h.rise ? arch(s0, s1, y1 - h.rise, h.rise) : undefined;
  if (P.lod) {
    P.pane(deckGlass(w, y1 - lo, Math.max(0, lo - h.floor)), s0, lo, P.lod === 2 ? 0.08 : 0.03, key, 0, false);
    if (Y && P.lod === 1) archFill(P, PRECAST, s0, s1, Y, y1, 0, 8, 0.06);
    return;
  }
  const t = 0.45, open = y0 <= h.floor + 0.01, ceil = y1 + (ground ? 0.5 : 0.25);
  const side = dirOf(P.e), back = ground ? 14 : 10;
  const fl = ground ? 0.1 : h.floor < 1 ? 0.5 : Math.min(h.floor, y0);
  const head = Y ? y1 - h.rise! : y1, seg = P.near ? (w > 8 ? 28 : 14) : w > 8 ? 14 : 8;
  P.use(dim(PRECAST, 0.95));
  P.sq([s0, y0, 0], [s0, head, 0], [s0, head, -t], [s0, y0, -t], [1, 0, 0.3], 1, 0.6);
  P.sq([s1, y0, 0], [s1, head, 0], [s1, head, -t], [s1, y0, -t], [-1, 0, 0.3], 1, 0.6);
  if (Y) {
    archFill(P, PRECAST, s0, s1, Y, y1, t, seg);
    if (side === 'N') {
      archBand(P, LIGHT, s0, s1, Y, 0.2, 0, 0.04, seg);
      if (P.near) archBand(P, dim(PRECAST, 0.8), s0, s1, (s) => Y(s) + 0.2, 0.03, 0, 0.008, seg);
    }
  }
  else P.use(dim(PRECAST, 0.92)).sq([s0, y1, 0], [s1, y1, 0], [s1, y1, -t], [s0, y1, -t], [0, -0.6, 1], 0.9, 0.7);
  if (!open) { P.use(PRECAST).lid(s0, s1, y0, -t, 0, 1); P.use(INSIDE).quad([[s0, fl, -t], [s1, fl, -t], [s1, y0, -t], [s0, y0, -t]], 0, 0, -1); }
  const x = Math.min(ground ? 2.5 : 0.6, s0 - 0.3, P.len - s1 - 0.3), l = s0 - x, r = s1 + x, mouth = open ? -0.5 : -t;
  P.use(INSIDE);
  P.quad([[l, fl, mouth], [s0, fl, mouth], [s0, ceil, mouth], [l, ceil, mouth]], 0, 0, -1);
  P.quad([[s1, fl, mouth], [r, fl, mouth], [r, ceil, mouth], [s1, ceil, mouth]], 0, 0, -1);
  P.quad([[s0, y1, -t], [s1, y1, -t], [s1, ceil, -t], [s0, ceil, -t]], 0, 0, -1);
  if (Y && P.near) for (let i = 0; i < seg; i++) { const a = s0 + (w * i) / seg, c = s0 + (w * (i + 1)) / seg; P.quad([[a, Y(a), -t], [c, Y(c), -t], [c, y1, -t], [a, y1, -t]], 0, 0, -1); }
  const a = side === 'W' ? Math.max(l, 10.5) : side === 'S' ? Math.max(l, 4) : l;
  const b = side === 'W' ? Math.min(r, P.len - 10.5) : side === 'N' && !ground ? Math.min(r, P.len - 4) : r;
  if (a === l && b === r) hall(P, l, r, fl, ceil, mouth, back, ground);
  else if (b - a < 3) hall(P, l, r, fl, ceil, mouth, 3.5, ground);
  else {
    shell(P, l, r, fl, ceil, mouth, -3.5, 1, 0.8);
    P.use(dim(INSIDE, 0.85)); P.fa(l, a, fl, ceil, -3.5, 0.8, 0.6); P.fa(b, r, fl, ceil, -3.5, 0.8, 0.6);
    hall(P, a, b, fl, ceil, -3.5, back, ground);
  }
  if (ground) { drive(P, s0, s1, l, r, fl, back); gate(P, s0, s1, fl); }
  if (!open && h.floor < 1 && P.kw) {
    if (P.near) K.railing(P.kw, [[s0, y0, -0.3], [s1, y0, -0.3]], { kind: 'cable', h: 1.0, pitch: 3, solid: false });
    else {
      P.use(STEEL);
      for (let y = y0 + 0.2; y < y0 + 1.01; y += 0.2) P.f(s0, s1, y - 0.015, y + 0.015, -0.3);
      const n = Math.ceil(w / 3);
      for (let i = 0; i <= n; i++) { const c = s0 + 0.03 + ((w - 0.06) * i) / n; P.f(c - 0.025, c + 0.025, y0, y0 + 1.0, -0.29); }
    }
  }
}

const GLOW = 0.24;
interface Lamp { s: number; o: number; k: number; c: number }
const BULBS = [0xfff0d8, 0xffe2b8, 0xe8f0ff, 0xfff4e4];
function lamps(P: Pen, l: number, r: number, fl: number, back: number, ground: boolean): Lamp[] {
  const w = r - l, k = Math.max(1, Math.round(w / 5.4)), out: Lamp[] = [], seed = P.e.a[0] + fl * 3.1;
  [-2.2, -back / 2, -back + 1.5].forEach((o, j) => {
    for (let i = 0; i < k; i++) {
      const s = l + ((i + 0.5) * w) / k, h = hash(s * 1.3 + seed, j + fl), g = hash(j * 7.7 + fl, s);
      const power = ground ? [1.6, 1.3, 0.8][j] : h < 0.12 ? 0 : (h < 0.4 ? 0.55 : 0.85 + 0.5 * g) * [1, 0.65, 0.35][j];
      out.push({ s, o, k: power, c: BULBS[Math.floor(g * 97) % BULBS.length] });
    }
  });
  return out;
}
function glowAt(L: Lamp[], s: number, o: number) {
  let v = 0.08;
  for (const q of L) { const d = ((s - q.s) ** 2) / 40 + ((o - q.o) ** 2) / 5; v += q.k * GLOW * 0.7 * Math.exp(-d); }
  return Math.min(0.4, v);
}
const baysOf = (l: number, r: number) => { const k = Math.max(1, Math.round((r - l) / 5.4)); return Array.from({ length: k + 1 }, (_, i) => l + ((r - l) * i) / k); };
const rowsOf = (o0: number, back: number) => [o0, -back / 3, (-back * 2) / 3, -back].filter((o, i) => !i || o < o0 - 0.5);
function lit(P: Pen, L: Lamp[], f: Surf, l: number, r: number, y: number, o0: number, back: number, n: P3, k0: number, k1: number, gain = 1) {
  const S = baysOf(l, r), T = rowsOf(o0, back), K = (o: number) => k0 + ((k1 - k0) * (o - o0)) / (-back - o0);
  P.use(f);
  for (let j = 0; j < T.length - 1; j++) for (let i = 0; i < S.length - 1; i++) {
    const a = S[i], b = S[i + 1], p = T[j], q = T[j + 1], i0 = P.m.nv;
    P.sq([a, y, p], [b, y, p], [b, y, q], [a, y, q], n, K(p), K(q));
    P.wash(i0, glowAt(L, (a + b) / 2, (p + q) / 2) * gain);
  }
}
function shell(P: Pen, l: number, r: number, fl: number, ceil: number, o0: number, o1: number, k0: number, k1: number, L?: Lamp[], ground = false) {
  if (L) {
    if (!ground) lit(P, L, FLOOR, l, r, fl, o0, -o1, [0, 1, 0.2], k0, k1, 0.8);
    lit(P, L, SOFFIT, l, r, ceil, o0, -o1, [0, -0.8, 0.7], k0, k1);
  } else {
    const i0 = P.m.nv;
    P.use(FLOOR).sq([l, fl, o0], [r, fl, o0], [r, fl, o1], [l, fl, o1], [0, 1, 0.2], k0, k1);
    P.use(SOFFIT).sq([l, ceil, o0], [r, ceil, o0], [r, ceil, o1], [l, ceil, o1], [0, -0.8, 0.7], k0, k1);
    P.wash(i0, GLOW * 0.6);
  }
  P.use(INSIDE);
  P.sq([l, fl, o0], [l, ceil, o0], [l, ceil, o1], [l, fl, o1], [1, 0, 0.4], k0, k1);
  P.sq([r, fl, o0], [r, ceil, o0], [r, ceil, o1], [r, fl, o1], [-1, 0, 0.4], k0, k1);
}
function hall(P: Pen, l: number, r: number, fl: number, ceil: number, o0: number, back: number, ground: boolean) {
  const full = P.k.fine && back > 5, L = full ? lamps(P, l, r, fl, back, ground) : undefined;
  shell(P, l, r, fl, ceil, o0, -back, o0 < -1 ? 0.8 : 1, 0.25, L, ground);
  const mid = fl + Math.min(1.1, (ceil - fl) * 0.4);
  P.use(FAR).fa(l, r, fl, mid, -back, 0.6, 0.8);
  P.use(DAYLIGHT).fa(l, r, mid, ceil, -back, 0.7, 0.35);
  if (P.near) { P.use(FAR); for (let c = l + 4; c < r - 1; c += 8.4) P.f(c - 0.5, c + 0.5, mid, ceil, -back + 0.05); }
  if (L) deck(P, l, r, fl, ceil, back, ground, L);
}

function deck(P: Pen, l: number, r: number, fl: number, ceil: number, back: number, ground: boolean, L: Lamp[]) {
  const w = r - l, rows = 2, g = -back / (rows + 1), rib = ceil - 0.3, low = ceil - 0.55;
  const n = Math.max(1, Math.round(w / 6.5));
  for (let q = 1; q <= rows; q++) {
    const o = g * q, tn = q === 1 ? 1 : 0.75;
    P.use(dim(RIB, tn));
    const S = baysOf(l, r);
    for (let i = 0; i < S.length - 1; i++) {
      const a = S[i], b = S[i + 1], g0 = P.m.nv;
      P.box(a, b, low, ceil, o - 0.25, o + 0.25, 2 | 4 | 8);
      P.wash(g0, glowAt(L, (a + b) / 2, o) * 1.3);
    }
    for (let i = 0; i <= n; i++) {
      const c = l + 0.3 + (i * (w - 0.6)) / n;
      if (ground && i > 0 && i < n) continue;
      const c0 = P.m.nv;
      P.use(dim(INSIDE, tn)).box(c - 0.3, c + 0.3, fl, low, o - 0.3, o + 0.3, 3);
      P.wash(c0, glowAt(L, c, o));
      if (P.near && ground) P.use(YELLOW).box(c - 0.31, c + 0.31, fl, fl + 0.9, o - 0.31, o + 0.31, 3);
    }
  }
  if (P.near) {
    const m = Math.max(2, Math.round(w / 1.5)), cuts = dirOf(P.e) === 'N' ? [-0.5, g, g * 2, -back] : [-0.5, -back], ao = (o: number) => 1 - (0.75 * -o) / back;
    P.use(RIB);
    for (let i = 0; i < m; i++) {
      const c = l + ((i + 0.5) * w) / m, a = c - 0.07, b = c + 0.07;
      for (let j = 0; j < cuts.length - 1; j++) {
        const p = cuts[j], q = cuts[j + 1], r0 = P.m.nv;
        P.sq([a, rib, p], [b, rib, p], [b, rib, q], [a, rib, q], [0, -0.8, 0.7], ao(p), ao(q));
        P.sq([a, rib, p], [a - 0.06, ceil, p], [a - 0.06, ceil, q], [a, rib, q], [-1, -0.3, 0.3], ao(p) * 0.85, ao(q) * 0.85);
        P.sq([b, rib, p], [b + 0.06, ceil, p], [b + 0.06, ceil, q], [b, rib, q], [1, -0.3, 0.3], ao(p) * 0.85, ao(q) * 0.85);
        const kb = Math.max(1, Math.round(w / 5.4)), cb = l + ((Math.floor(((c - l) / w) * kb) + 0.5) * w) / kb;
        P.wash(r0, glowAt(L, cb, (p + q) / 2) * 0.85);
      }
    }
    P.use(surf(0x5a3430)).box(l, r, rib - 0.14, rib - 0.04, g - 0.8, g - 0.7, 2 | 4 | 8);
    if (!ground && fl < 1) { P.use(surf(0xb8b6ae)); for (let c = l + 1.2; c < r - 0.5; c += 2.7) P.lid(c, c + 0.1, fl + 0.02, g + 0.4, -0.6, 1); }
  }
  for (const q of L) {
    if (!P.near && q.o < -back + 2) continue;
    const c = q.s, o = q.o;
    if (P.near) P.use(STEEL).box(c - 0.65, c + 0.65, rib - 0.02, rib + 0.06, o - 0.1, o + 0.1, 15);
    P.use(q.k ? surf(sc(surf(q.c), 0.35 + 0.5 * Math.min(1.3, q.k)), SURF.lamp) : surf(0x77756f)).box(c - 0.6, c + 0.6, rib - 0.1, rib - 0.02, o - 0.07, o + 0.07, 14);
  }
}

const BLUE = surf(0x1d4fa8), WHITE = surf(0xe8e6e0), RED = surf(0xb3261e), IRON = surf(0x33373c, SURF.metal), SCREEN = surf(0x5f86a0, SURF.lamp);
const BODY = surf(0x4a4f55), BODY_D = surf(0x2c2f33), NICKEL = surf(0xb9bdc0), RUBBER = surf(0x1b1c1d);
const SLAB = surf(0xaaa69c, SURF.concrete), PAINT = surf(0xc9c6bb);
const RUN = 0.3;

function lanesOf(s0: number, s1: number): [number, boolean][] {
  const w = s1 - s0;
  return w > 5 ? [[s0 + 1.5, true], [s1 - 1.5, false]] : [[(s0 + s1) / 2 + 0.15, true]];
}

function drive(P: Pen, s0: number, s1: number, l: number, r: number, fl: number, back: number) {
  const lanes = lanesOf(s0, s1), fine = P.near;
  const ground = (s: number, o: number) => { const p = P.p(s, 0, o); return P.k.groundY(p[0], p[2]) - P.b; };
  const H = (s: number, o: number) => {
    if (o <= -1.6) return fl;
    const g = Math.min(fl, ground(s, 0) + 0.02), t = Math.min(1, (o + 1.6) / 1.6), e = t * t * (3 - 2 * t);
    return o > 0 ? g - (0.06 * o) / RUN : fl + (g - fl) * e;
  };
  const wear = (s: number, o: number) => {
    let v = 1 + 0.04 * Math.sin(s * 1.3 + o * 0.7) + 0.03 * Math.sin(o * 2.1 - s * 0.4);
    for (const [c, out] of lanes) {
      const x = s - c;
      const track = Math.max(0, 1 - Math.abs(Math.abs(x) - 0.78) / 0.42);
      v -= (out ? 0.36 : 0.28) * track * (0.8 + 0.2 * Math.sin(o * 1.9 + c));
      const wait = Math.exp(-(((o + (out ? 2.6 : 0.2)) / 1.3) ** 2)) * Math.max(0, 1 - Math.abs(x) / 0.45);
      v -= 0.22 * wait;
    }
    return v;
  };
  const cols = (a: number, b: number) => {
    const S = [a, b];
    for (const [c] of lanes) for (const d of fine ? [-1.25, -1.0, -0.78, -0.56, -0.35, 0, 0.35, 0.56, 0.78, 1.0, 1.25] : [-1.2, -0.78, -0.36, 0.36, 0.78, 1.2]) if (c + d > a + 0.05 && c + d < b - 0.05) S.push(c + d);
    return S.sort((p, q) => p - q);
  };
  const at = (s: number, o: number): P3 => [s, H(s, o), o], col = (s: number, o: number) => sc(SLAB, wear(s, o));
  const ao = (_s: number, o: number) => (o > -0.5 ? 1 : Math.max(0.3, 1 + (o + 0.5) / 16));
  const keep = P.grain;
  P.grain = 1;
  P.use(SLAB);
  const inner = fine ? [-back, -10, -7, -5, -3.8, -2.6, -1.6, -1.0, -0.5] : [-back, -6, -2.6, -1.6, -0.5];
  const i0 = P.sheet([l, ...cols(s0, s1), r], inner, at, [0, 1, 0], col, ao);
  P.wash(i0, GLOW * 0.6);
  P.sheet(cols(s0, s1), [-0.5, -0.2, 0, RUN], at, [0, 1, 0], col);
  P.use(dim(PRECAST, 0.85));
  for (const [s, d] of [[s0, 1], [s1, -1]] as const) P.quad([[s, fl - 0.5, -0.5], [s, fl - 0.5, 0], [s, fl, 0], [s, fl, -0.5]], d, 0, 0);
  P.use(INSIDE);
  P.quad([[l, fl - 0.5, -0.5], [s0, fl - 0.5, -0.5], [s0, fl, -0.5], [l, fl, -0.5]], 0, 0, -1);
  P.quad([[s1, fl - 0.5, -0.5], [r, fl - 0.5, -0.5], [r, fl, -0.5], [s1, fl, -0.5]], 0, 0, -1);

  const mark = (f: Surf, pts: XZ[], lift = 0.012) => P.use(f).quad(pts.map(([s, o]): P3 => [s, H(s, o) + lift, o]), 0, 1, 0);
  const strip = (f: Surf, a: number, b: number, p: number, q: number, lift = 0.012) => mark(f, [[a, p], [b, p], [b, q], [a, q]], lift);
  if (fine) {
    const J = dim(SLAB, 0.55);
    for (const o of [-4.6, -9.2]) strip(J, l, r, o - 0.012, o + 0.012, 0.008);
    strip(RUBBER, s0 + 0.1, s1 - 0.1, -1.85, -1.65);
    P.use(surf(0x6c6e70));
    for (let s = s0 + 0.14; s < s1 - 0.14; s += 0.12) P.lid(s, s + 0.05, fl + 0.018, -1.84, -1.66, 1);
  }
  for (const [c, out] of lanes) {
    const o = out ? -5.4 : -3.6, d = out ? 1 : -1, A = (x: number, t: number): XZ => [c + x, o + d * t];
    const worn = (i: number) => dim(PAINT, 0.82 + 0.18 * hash(c, i));
    for (let i = 0; i < (fine ? 4 : 1); i++) { const n = fine ? 4 : 1, t0 = -1.1 + (1.4 * i) / n; mark(worn(i), [A(-0.1, t0), A(0.1, t0), A(0.1, t0 + 1.4 / n - 0.01), A(-0.1, t0 + 1.4 / n - 0.01)]); }
    mark(worn(9), [A(-0.42, 0.3), A(0.42, 0.3), A(0.01, 1.1), A(-0.01, 1.1)]);
    if (out) for (let i = 0; i < 5; i++) strip(worn(i + 20), c - 1.2 + i * 0.48, c - 1.2 + (i + 1) * 0.48 - 0.02, -2.6, -2.3);
  }
  if (fine) for (const s of [s0 + 0.15, s1 - 0.25]) strip(dim(YELLOW, 0.85), s, s + 0.1, -back + 1, -5.6);
  P.grain = keep;
}

function bollard(P: Pen, s: number, o: number, fl: number, h = 1.05) {
  const r = 0.085, t = fl + h;
  if (!P.near) { P.use(YELLOW).cyl(s, o, fl, t, r, 6); return; }
  const y = YELLOW.c, v = hash(s, o), k = (q: number) => sc(YELLOW, q);
  P.use(YELLOW).turned(s, o, [[r, fl, k(0.55)], [r, fl + 0.25, k(0.92)], [r, fl + 0.45 + v * 0.1, k(0.97)], [r, fl + 0.55 + v * 0.1, k(0.72)], [r, fl + 0.68 + v * 0.1, y], [r, t - 0.04, y], [r * 0.8, t, y], [0.01, t + 0.02, y]], 12);
  P.use(RUBBER).turned(s, o, [[r + 0.004, t - 0.24], [r + 0.004, t - 0.17]], 12);
  P.turned(s, o, [[r + 0.004, t - 0.13], [r + 0.004, t - 0.1]], 12);
  P.use(surf(0x6e6a62)).turned(s, o, [[r + 0.03, fl], [r + 0.03, fl + 0.03], [r, fl + 0.05]], 12);
  P.use(surf(0x3a342c));
  for (let i = 0; i < 3; i++) {
    const a = hash(s + i, o * 3), b = fl + 0.35 + 0.4 * a, x = s + (hash(i, s + o) - 0.5) * 0.07;
    P.poly([[x - 0.03, b], [x + 0.035, b + 0.015], [x + 0.02, b + 0.035], [x - 0.025, b + 0.02]], o + r + 0.003);
  }
}

function kiosk(P: Pen, c: number, o: number, y: number, d: number, pay: boolean) {
  const hw = 0.2, hd = 0.24, top = y + 1.5, head = pay ? surf(0x2f6b4a) : BLUE;
  P.use(BODY_D).box(c - hw - 0.02, c + hw + 0.02, y, y + 0.12, o - hd - 0.02, o + hd + 0.02, 1);
  P.use(BODY).cast(c - hw, c + hw, y + 0.12, top, o - hd, o + hd, 0.025, 3);
  P.use(head).cast(c - hw - 0.02, c + hw + 0.02, top, top + 0.2, o - hd - 0.02, o + hd + 0.03, 0.02);
  const R = P.flank(c + d * hw, d > 0 ? o + hd : o - hd, d), m = hd;
  R.use(SCREEN).f(m - 0.14, m + 0.14, y + 1.08, y + 1.3, 0.012);
  P.use(surf(0x3c8a50, SURF.lamp)).f(c - 0.1, c + 0.1, top + 0.07, top + 0.13, o + hd + 0.036);
  if (!P.near) return;
  R.use(NICKEL).box(m - 0.19, m + 0.19, y + 0.62, y + 1.4, 0, 0.008);
  R.use(RUBBER).box(m - 0.16, m + 0.16, y + 1.06, y + 1.32, 0.008, 0.014);
  R.use(SCREEN).f(m - 0.14, m + 0.14, y + 1.08, y + 1.3, 0.017);
  R.use(surf(0xd8ecf8, SURF.lamp));
  for (let i = 0; i < 3; i++) R.f(m - 0.11, m + 0.08 - i * 0.06, y + 1.24 - i * 0.05, y + 1.26 - i * 0.05, 0.02);
  R.use(BODY_D).box(m - 0.22, m + 0.22, y + 1.4, y + 1.44, 0, 0.14);
  R.use(surf(0x2f9a55, SURF.lamp)).f(m - 0.15, m + 0.03, y + 0.9, y + 0.99, 0.012);
  R.use(RUBBER).f(m - 0.13, m + 0.01, y + 0.935, y + 0.955, 0.016);
  R.use(RED).disc(m + 0.11, y + 0.945, 0.04, 0.016);
  R.use(BODY_D).box(m + 0.04, m + 0.16, y + 0.7, y + 0.85, 0.008, 0.05);
  R.use(surf(0x8aa0b0)).f(m + 0.06, m + 0.14, y + 0.78, y + 0.83, 0.053);
  R.use(RUBBER);
  for (let i = 0; i < 4; i++) R.f(m - 0.14, m - 0.02, y + 0.72 + i * 0.03, y + 0.735 + i * 0.03, 0.012);
  R.use(BODY_D).f(m - 0.17, m + 0.17, y + 0.2, y + 0.56, 0.006);
  P.use(BODY_D).f(c - 0.15, c + 0.15, y + 0.25, y + 1.35, o + hd + 0.004);
  P.use(dim(BODY, 1.1)).f(c - 0.14, c + 0.14, y + 0.26, y + 1.34, o + hd + 0.007);
  P.use(RUBBER);
  for (let i = 0; i < 5; i++) P.f(c - 0.09, c + 0.09, y + 0.35 + i * 0.04, y + 0.37 + i * 0.04, o + hd + 0.01);
  P.use(NICKEL).disc(c + 0.1, y + 0.8, 0.018, o + hd + 0.01, 8);
  P.use(WHITE).f(c - 0.1, c + 0.1, y + 1.05, y + 1.25, o + hd + 0.01);
  P.use(head).f(c - 0.1, c + 0.1, y + 1.19, y + 1.25, o + hd + 0.013);
  P.use(BODY_D);
  for (let i = 0; i < 3; i++) P.f(c - 0.08, c + 0.07 - i * 0.03, y + 1.15 - i * 0.035, y + 1.165 - i * 0.035, o + hd + 0.013);
}

function operator(P: Pen, a: number, o: number, y: number, dir: number, len: number) {
  const py = 0.95, b = a + dir * len, l = Math.min(a, b), r = Math.max(a, b), cab = surf(0xc9ccce), cap = surf(0xd06a1c);
  P.use(cab).cast(a - 0.16, a + 0.16, y, 1.08, o - 0.4, o - 0.1, 0.03, 3);
  P.use(cap).cast(a - 0.18, a + 0.18, 1.08, 1.2, o - 0.42, o - 0.08, 0.03);
  P.use(WHITE).box(l, r, py - 0.045, py + 0.045, o - 0.05, o);
  const n = Math.round(len / 0.4);
  P.use(RED);
  for (let i = 1; i < n; i += 2) { const x = l + (len * i) / n; P.box(x, x + len / n, py - 0.048, py + 0.048, o - 0.053, o + 0.004, P.near ? 12 : 15); }
  const t = b - dir * 0.12;
  P.use(IRON).box(t - 0.035, t + 0.035, -0.2, py - 0.08, o - 0.06, o + 0.01, 3);
  P.box(t - 0.05, t + 0.05, py - 0.09, py - 0.05, o - 0.1, o + 0.05);
  if (!P.near) return;
  P.box(t - 0.05, t + 0.05, py - 0.05, py + 0.06, o + 0.02, o + 0.05, 1); P.box(t - 0.05, t + 0.05, py - 0.05, py + 0.06, o - 0.1, o - 0.07, 1);
  P.use(RUBBER).box(b - 0.02, b + 0.02, py - 0.05, py + 0.05, o - 0.055, o + 0.006);
  P.box(l, r, py - 0.065, py - 0.045, o - 0.04, o - 0.01, 2);
  P.use(IRON).disc(a, py, 0.12, o - 0.06, 14);
  P.box(a - 0.08, a + 0.08, py - 0.08, py + 0.08, o - 0.1, o - 0.06);
  P.use(NICKEL).box(a - 0.13, a + 0.13, py - 0.035, py + 0.035, o, o + 0.02);
  P.use(RUBBER); P.disc(a - 0.08, py, 0.015, o + 0.023, 6); P.disc(a + 0.08, py, 0.015, o + 0.023, 6);
  P.use(BODY_D).box(a - 0.19, a + 0.19, y, y + 0.07, o - 0.43, o - 0.07, 1);
  P.f(a - 0.12, a + 0.12, y + 0.14, 0.78, o - 0.096);
  P.use(dim(cab, 0.93)).f(a - 0.11, a + 0.11, y + 0.15, 0.77, o - 0.093);
  P.use(NICKEL).disc(a + 0.07, 0.55, 0.016, o - 0.09, 8);
  P.use(YELLOW).poly([[a - 0.06, 0.4], [a + 0.06, 0.4], [a, 0.5]], o - 0.09);
  P.use(surf(0xc02818, SURF.lamp)).turned(a, o - 0.25, [[0.05, 1.2], [0.05, 1.26], [0.02, 1.29]], 10);
  P.use(surf(0xc02818, SURF.lamp));
  for (let i = 1; i < n; i += 2) { const x = l + (len * (i + 0.5)) / n; P.f(x - 0.05, x + 0.05, py - 0.012, py + 0.012, o + 0.008); }
}

function gate(P: Pen, s0: number, s1: number, fl: number) {
  const w = s1 - s0, two = w > 5, o = -0.45, mid = (s0 + s1) / 2;
  const bar = 2.35;
  P.use(YELLOW).box(s0 + 0.3, s1 - 0.3, bar, bar + 0.16, -0.42, -0.3, 2);
  for (const s of [s0 + 0.8, s1 - 0.8]) { P.use(IRON).f(s - 0.015, s + 0.015, bar + 0.16, 3.0, -0.35); if (P.near) P.box(s - 0.05, s + 0.05, 2.96, 3.0, -0.41, -0.31, 2); }
  if (P.k.fine) for (let x = s0 + 0.4; x < s1 - 0.6; x += 0.6) if (Math.abs(x + 0.15 - mid) > 0.95) P.use(DARK).poly([[x, bar], [x + 0.2, bar], [x + 0.32, bar + 0.16], [x + 0.12, bar + 0.16]], -0.29);
  P.use(WHITE).box(mid - 0.75, mid + 0.75, bar - 0.06, bar + 0.22, -0.3, -0.28);
  P.sign('CLEARANCE 7 FT', mid, bar + 0.08, 1.4, 0.24, -0.3, 0x1a1a1a, 0xe8e6e0);
  if (two) {
    const y = fl + 0.15, hw = 0.5, nose = -0.6, end = -5.6;
    P.use(SLAB).box(mid - hw, mid + hw, fl - 0.3, y, end, nose - 0.3, 1);
    P.use(YELLOW).turned(mid, nose - 0.3, [[hw, fl - 0.3, sc(YELLOW, 0.7)], [hw, y - 0.03, YELLOW.c], [hw - 0.03, y + 0.005, YELLOW.c]], 16);
    P.use(SLAB).turned(mid, nose - 0.3, [[hw - 0.03, y + 0.005], [0.01, y + 0.006]], P.near ? 16 : 8);
    if (P.near) { P.use(YELLOW); P.side(mid - hw - 0.005, fl - 0.3, y, nose - 1.2, nose - 0.3, -1); P.side(mid + hw + 0.005, fl - 0.3, y, nose - 1.2, nose - 0.3, 1); }
    operator(P, mid - 0.24, o - 0.5, y, -1, w / 2 - 0.5);
    operator(P, mid + 0.24, o - 0.5, y, 1, w / 2 - 0.5);
    bollard(P, mid, -1.9, y, 0.95);
    kiosk(P, mid + 0.2, -2.7, y, 1, false);
    kiosk(P, mid - 0.2, -3.7, y, -1, true);
    bollard(P, mid, end + 0.3, y);
    for (const q of [-1.6, -3.2, -4.8]) { bollard(P, s0 + 0.2, q, fl); bollard(P, s1 - 0.2, q, fl); }
    if (P.near) {
      for (const [c, out] of lanesOf(s0, s1)) {
        P.use(BODY_D).box(c - 0.22, c + 0.22, 2.62, 3.06, -1.9, -1.75);
        P.box(c - 0.02, c + 0.02, 3.06, 3.5, -1.85, -1.81, 3);
        if (out) { P.use(surf(0xc02818, SURF.lamp)); P.beam([c - 0.12, 2.72, -1.73], [c + 0.12, 2.96, -1.73], 0.04); P.beam([c + 0.12, 2.72, -1.73], [c - 0.12, 2.96, -1.73], 0.04); }
        else { P.use(surf(0x2fb060, SURF.lamp)); P.f(c - 0.03, c + 0.03, 2.82, 2.98, -1.74); P.poly([[c - 0.12, 2.83], [c, 2.7], [c + 0.12, 2.83]], -1.74); }
      }
    }
  } else {
    const y = fl + 0.12;
    P.use(SLAB).box(s0 - 0.3, s0 + 0.6, fl - 0.3, y, -4.2, -0.4, 1 | 4);
    P.use(YELLOW).box(s0 - 0.3, s0 + 0.61, fl - 0.3, y + 0.005, -0.7, -0.39, 1 | 4);
    operator(P, s0 + 0.3, o, y, 1, w - 0.55);
    kiosk(P, s0 + 0.3, -2.4, y, 1, true);
    bollard(P, s0 + 0.3, -1.5, y); bollard(P, s0 + 0.3, -3.6, y);
    for (const q of [-2.1, -3.6]) bollard(P, s1 - 0.2, q, fl);
  }
}

function blade(P: Pen, s: number, y: number) {
  const o0 = 0.3, o1 = 1.4, h = 1.35, t = 0.07;
  P.use(WHITE).solid(s - t, s + t, y, y + h, o0, o1);
  P.use(IRON);
  for (const v of [y + 0.25, y + h - 0.3]) { P.box(s - 0.03, s + 0.03, v, v + 0.06, 0, o0, 0); P.box(s - 0.1, s + 0.1, v - 0.07, v + 0.13, 0, 0.08); }
  for (const R of [P.flank(s - t, o0, -1), P.flank(s + t, o1, 1)]) {
    R.use(BLUE).f(0.05, 1.05, y + 0.05, y + h - 0.05, 0.01);
    R.sign('P', 0.55, y + 0.82, 0.85, 0.85, 0.01, 0xffffff, BLUE.c, { bare: true, lit: true });
    R.sign('PARKING', 0.55, y + 0.24, 0.9, 0.22, 0.01, 0xffffff, BLUE.c, { bare: true, lit: true });
  }
}

function field(P: Pen, f: Surf, g: Surf, s0: number, s1: number, y0: number, y1: number, o: number, age: Age) {
  const t = 0.035, i = o - 0.022, a = s0 + t, b = s1 - t, lo = y0 + t, hi = y1 - t;
  P.aged(g, a, b, lo, hi, i, age);
  P.use(f);
  P.sq([s0, y0, o], [s1, y0, o], [b, lo, i], [a, lo, i], [0, 0.2, 1], 0.9, 0.8);
  P.sq([s0, y1, o], [s1, y1, o], [b, hi, i], [a, hi, i], [0, -0.5, 1], 0.45, 0.3);
  P.sq([s0, y0, o], [s0, y1, o], [a, hi, i], [a, lo, i], [0.5, 0, 1], 0.6, 0.45);
  P.sq([s1, y0, o], [s1, y1, o], [b, hi, i], [b, lo, i], [-0.5, 0, 1], 0.6, 0.45);
}

function inset(P: Pen, s0: number, s1: number, y0: number, y1: number, open = true) {
  if (P.lod === 2) return;
  const n = Math.max(1, Math.round((s1 - s0) / 8.5)), w = (s1 - s0) / n, H = y1 - y0;
  const mx = Math.min(0.6, w * 0.1), my = Math.min(0.42, H * 0.22), d = 0.035;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w + (i ? 0.02 : 0), b = s0 + (i + 1) * w - (i < n - 1 ? 0.02 : 0), key = a + P.e.a[0];
    const f = piece(key, y0), g = piece(key, y0, FIELD), p0 = a + mx, p1 = b - mx, q0 = y0 + my, q1 = y1 - my;
    if (P.lod) { P.use(g).f(p0, p1, q0, q1, 0.02); if (i) P.use(JOINT).f(a - 0.06, a + 0.02, y0, y1, 0.02); continue; }
    const age: Age = { top: y1, len: Math.min(1.5, H * 0.75), k: 0.09, pitch: dirOf(P.e) === 'N' ? 0.8 : 1.6 };
    P.aged(f, a, b, q1, y1, d, age);
    P.aged(f, a, b, y0, q0, d, age);
    P.aged(f, a, p0, q0, q1, d, age);
    P.aged(f, p1, b, q0, q1, d, age);
    field(P, f, g, p0, p1, q0, q1, d, age);
    if (open) {
      P.use(f).lid(a, b, y1, 0, d, 1);
      P.sq([a, y0, 0], [b, y0, 0], [b, y0, d], [a, y0, d], [0, -0.4, 1], 0.8);
    }
    if (i < n - 1) {
      P.use(JOINT).f(b - 0.01, b + 0.05, y0, y1, 0.008);
      if (P.near) { P.use(dim(f, 0.8)); P.side(b, y0, y1, 0.008, d, 1); P.side(b + 0.04, y0, y1, 0.008, d, -1); }
    }
  }
}
function pier(P: Pen, s0: number, s1: number, y0: number, y1: number, d = 0.3) {
  if (P.lod === 2) return;
  if (P.lod) { P.use(PRECAST).box(s0, s1, y0, y1, 0, d, 3); return; }
  const n = Math.max(1, Math.round((y1 - y0) / 3.6)), h = (y1 - y0) / n;
  if (P.near) P.use(JOINT).box(s0 + 0.012, s1 - 0.012, y0, y1, 0, d - 0.012, 3);
  else { P.use(PRECAST).side(s0, y0, y1, 0, d, -1); P.side(s1, y0, y1, 0, d, 1); }
  for (let i = 0; i < n; i++) {
    const lo = y0 + i * h + (i ? 0.01 : 0), hi = y0 + (i + 1) * h - (i < n - 1 ? 0.01 : 0), f = piece(s0 + P.e.a[1], lo);
    const age: Age = { top: y1, len: 2.2, k: 0.08, pitch: 0.4, foot: y0 < 0 ? 0 : undefined };
    if (!P.near) { P.aged(f, s0, s1, y0 + i * h, y0 + (i + 1) * h, d, age); continue; }
    const c = 0.02;
    P.aged(f, s0 + c, s1 - c, lo, hi, d, age);
    P.use(f);
    P.sq([s0, lo, d - c], [s0, hi, d - c], [s0 + c, hi, d], [s0 + c, lo, d], [-0.7, 0, 0.7]);
    P.sq([s1, lo, d - c], [s1, hi, d - c], [s1 - c, hi, d], [s1 - c, lo, d], [0.7, 0, 0.7]);
    P.side(s0, lo, hi, 0, d - c, -1); P.side(s1, lo, hi, 0, d - c, 1);
  }
}

function capital(P: Pen, s0: number, s1: number, y: number, d: number, k = 1) {
  if (P.lod === 2) return;
  const L = s0 < 0.05 ? 0 : 1, R = s1 > P.len - 0.05 ? 0 : 1;
  const step = (e: number, a: number, b: number, f = LIGHT) => {
    const l = s0 - e * L, r = s1 + e * R;
    P.use(f).cast(l, r, y - a * k, y - b * k, 0, d + e, 0.015, (L ? 0 : 4) | (R ? 0 : 8));
  };
  if (!P.near) { step(0.1 * k, 0.3, 0); step(0.05 * k, 0.6, 0.3); return; }
  step(0.13 * k, 0.14, 0); step(0.09 * k, 0.24, 0.14); step(0.06 * k, 0.34, 0.24, PRECAST);
  step(0.025 * k, 0.62, 0.34, PRECAST); step(0.05 * k, 0.7, 0.62);
}

function cladding(P: Pen, s0: number, s1: number, y0: number, y1: number, top = y1, pitch = 3.0, d = 0.035) {
  if (P.lod || s1 - s0 < 0.05 || y1 - y0 < 0.02) return;
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w, b = a + w, q = piece(a + P.e.a[0], y0);
    P.aged(q, a, b, y0, y1, d, { top, len: 1.6, k: 0.07, pitch: 0.8, foot: y0 < 1 ? 0.6 : undefined, grime: 0.05 });
    if (i && P.near) P.use(JOINT).f(a - 0.01, a + 0.01, y0, y1, d + 0.004);
  }
}

function plinth(P: Pen, s0: number, s1: number, top: number) {
  if (s1 - s0 < 0.05) return;
  const d = 0.08;
  if (P.lod) { P.use(PLINTH).box(s0, s1, -0.5, top, 0, d, 1); return; }
  const n = Math.max(1, Math.round((s1 - s0) / 2.4)), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w, b = a + w, f = piece(a, 7.7, PLINTH);
    P.aged(f, a, b, -0.4, top - 0.03, d, { k: 0, foot: 0, grime: 0.12 });
    if (i && P.near) P.use(JOINT).f(a - 0.01, a + 0.01, -0.4, top - 0.03, d + 0.004);
  }
  P.use(dim(PLINTH, 0.85));
  P.sq([s0, top - 0.03, d], [s1, top - 0.03, d], [s1, top, 0.02], [s0, top, 0.02], [0, 0.35, 1], 0.9, 0.7);
  P.side(s0, -0.4, top - 0.03, 0, d, -1); P.side(s1, -0.4, top - 0.03, 0, d, 1);
}

function mullion(P: Pen, x: number, y0: number, y1: number, o: number, w = 0.05) {
  const h = w / 2;
  if (!P.near) { P.use(BRONZE).box(x - h, x + h, y0, y1, o, o + 0.1, 3); return; }
  P.use(BRONZE).box(x - h, x + h, y0, y1, o, o + 0.08, 3);
  P.use(BRONZE_HI).stile(x - h * 0.7, x + h * 0.7, y0, y1, o + 0.08, o + 0.105);
}
function transom(P: Pen, s0: number, s1: number, y: number, o: number, h = 0.025) {
  P.use(BRONZE).box(s0, s1, y - h, y + h, o, o + 0.075, 12);
  if (P.near) P.use(BRONZE_HI).bar(s0, s1, y - h * 0.65, y + h * 0.65, o + 0.075, o + 0.095);
}

function shopWindow(P: Pen, g: Glass, s: number, i: number) {
  const y = 0.9, s1 = s + g.w, y1 = y + g.h;
  if (P.lod) { P.pane(g, s, y, 0.03, i, 0, true); return; }
  const o = -g.depth;
  P.use(dim(PRECAST, 0.96));
  P.sq([s, y, 0.03], [s, y1, 0.03], [s, y1, o], [s, y, o], [1, 0, 0.35], 1, 0.45);
  P.sq([s1, y, 0.03], [s1, y1, 0.03], [s1, y1, o], [s1, y, o], [-1, 0, 0.35], 1, 0.45);
  P.sq([s, y1, 0.03], [s1, y1, 0.03], [s1, y1, o], [s, y1, o], [0, -0.6, 0.8], 0.8, 0.35);
  P.sq([s, y, 0.03], [s1, y, 0.03], [s1, y + 0.03, o], [s, y + 0.03, o], [0, 1, 0.2], 1, 0.7);
  P.pane(g, s, y, o, i, 0, false);
  const t = 0.05, n = g.cols, w = g.w / n, rail = y1 - 0.5;
  mullion(P, s + t / 2, y, y1, o, t); mullion(P, s1 - t / 2, y, y1, o, t);
  transom(P, s + t, s1 - t, y + 0.04, o, 0.04); transom(P, s + t, s1 - t, y1 - t / 2, o);
  for (let c = 1; c < n; c++) mullion(P, s + c * w, y + 0.08, y1 - t, o);
  for (let c = 0; c < n; c++) {
    const a = s + c * w + (c ? 0.025 : t), b = s + (c + 1) * w - (c < n - 1 ? 0.025 : t);
    transom(P, a, b, rail, o, 0.022);
    if (!P.near) continue;
    for (const [lo, hi] of [[y + 0.08, rail - 0.022], [rail + 0.022, y1 - t]]) {
      const e = 0.016, k = 0.028;
      P.use(dim(BRONZE, 1.25));
      P.box(a, b, lo, lo + e, o, o + 0.035, 13); P.box(a, b, hi - e, hi, o, o + 0.035, 14);
      P.box(a, a + e, lo + e, hi - e, o, o + 0.035, 7); P.box(b - e, b, lo + e, hi - e, o, o + 0.035, 11);
      P.use(GASKET); P.f(a, b, lo, lo + k, o + 0.01); P.f(a, b, hi - k, hi, o + 0.01); P.f(a, a + k, lo, hi, o + 0.012); P.f(b - k, b, lo, hi, o + 0.012);
    }
  }
  P.use(LIGHT).mould(s - 0.08, s1 + 0.08, [[0, y - 0.14], [0.1, y - 0.14], [0.12, y - 0.12], [0.12, y - 0.04], [0.02, y + 0.005]]);
}

function stripDoor(P: Pen, c: number, hw: number) {
  const m = P.m, f = m.f, e = P.e;
  const inside = (i: number) => {
    const sf = m.c[i * 4 + 3], q = i * 10;
    if (f[q + 9] > 0 || (sf !== SURF.metal && sf !== SURF.concrete)) return false;
    const dx = f[q] - e.a[0], dz = f[q + 2] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz, y = f[q + 1] - P.b;
    return Math.abs(s - c) < hw + 0.35 && o > -0.01 && o < 0.65 && y > -1.1 && y < 2.5;
  };
  const I = m.idx, C = m.c;
  for (let t = m.ni - 3, stop = Math.max(0, m.ni - 150000); t >= stop; t -= 3) {
    const a = I[t], sf = C[a * 4 + 3];
    if (sf !== SURF.metal && sf !== SURF.concrete) continue;
    if (inside(a) && inside(I[t + 1]) && inside(I[t + 2])) I[t + 1] = I[t + 2] = a;
  }
}

const TRANSOM = glass(1.8, 0.6, { sill: 0.5, floorH: 3, bay: 2.4, cols: 2, frame: 0x34373a, glass: 0x3c474e, lit: 0.8, depth: 0.2 });
const DOORW = 1.16;
function entrance(P: Pen, c: number) {
  const hw = 0.9, a = c - hw, b = c + hw, head = 2.3, top = 3.0, o = 0.1, fo = 0.16, fr = BRONZE, chrome = surf(0xc8ccd0);
  stripDoor(P, c, hw);
  P.pane(TRANSOM, a, 2.4, o, 0, 0, P.lod > 0);
  P.use(fr);
  P.box(a - 0.06, a, 0, top + 0.06, 0, fo + 0.04, 1); P.box(b, b + 0.06, 0, top + 0.06, 0, fo + 0.04, 1);
  P.box(a, b, top, top + 0.06, 0, fo + 0.04, 12); P.box(a, b, head, 2.4, 0, fo + 0.03, 12);
  P.box(c - 0.025, c + 0.025, 2.4, top, o, fo, 3);
  for (const [l, r, k] of [[a, c, -1], [c, b, 1]] as const) {
    const hid = P.near ? 0 : 15, x = c + k * 0.06;
    P.use(fr);
    P.box(l + 0.006, l + 0.11, 0.03, head, o, fo, 3 | hid); P.box(r - 0.11, r - 0.006, 0.03, head, o, fo, 3 | hid);
    P.box(l + 0.11, r - 0.11, 0.03, 0.3, o, fo - 0.004, 13 | hid); P.box(l + 0.11, r - 0.11, head - 0.12, head, o, fo - 0.004, 14 | hid);
    if (P.lod) continue;
    if (!P.near) { P.use(surf(0x9a9ea2)).f(l + 0.03, r - 0.03, 0.07, 0.27, fo + 0.006); P.use(chrome).f(x - 0.02, x + 0.02, 0.85, 1.5, fo + 0.09); continue; }
    P.use(surf(0x9a9ea2)).box(l + 0.03, r - 0.03, 0.07, 0.27, fo, fo + 0.006, 0);
    P.use(GASKET);
    P.f(l + 0.11, r - 0.11, 0.3, 0.315, o + 0.01); P.f(l + 0.11, r - 0.11, head - 0.135, head - 0.12, o + 0.01);
    P.f(l + 0.11, l + 0.125, 0.3, head - 0.12, o + 0.012); P.f(r - 0.125, r - 0.11, 0.3, head - 0.12, o + 0.012);
    P.use(chrome).turned(x, fo + 0.08, [[0.004, 0.85], [0.018, 0.86], [0.018, 1.5], [0.004, 1.51]], 10);
    for (const y of [0.95, 1.4]) { P.box(x - 0.012, x + 0.012, y - 0.012, y + 0.012, fo, fo + 0.08); P.disc(x, y, 0.026, fo + 0.004); }
    const hx = k < 0 ? l : r;
    P.use(NICKEL);
    for (const y of [0.3, 1.15, 2.0]) P.turned(hx, fo + 0.012, [[0.012, y], [0.012, y + 0.12], [0.003, y + 0.125]], 8);
    const cx = hx - k * 0.3;
    P.use(surf(0x8d9194)).cast(cx - 0.15, cx + 0.15, head - 0.1, head - 0.03, fo, fo + 0.06, 0.008);
    P.use(NICKEL).beam([cx + k * 0.08, head - 0.025, fo + 0.04], [cx - k * 0.1, head - 0.02, fo + 0.1], 0.014);
    P.beam([cx - k * 0.1, head - 0.02, fo + 0.1], [cx - k * 0.28, head + 0.03, fo + 0.04], 0.016);
    P.box(cx - k * 0.28 - 0.03, cx - k * 0.28 + 0.03, head + 0.01, head + 0.05, fo + 0.03, fo + 0.05);
  }
  if (!P.lod) P.use(surf(0x111111)).f(c - 0.006, c + 0.006, 0.03, head, fo + 0.002);
  if (P.near) {
    P.use(chrome).disc(c + 0.06, 0.74, 0.022, fo + 0.006, 12);
    P.use(RUBBER).f(c + 0.057, c + 0.063, 0.728, 0.752, fo + 0.009);
  }
  const alu = surf(0xa9adb0);
  P.use(alu).mould(a - 0.02, b + 0.02, [[0, -0.3], [0.4, -0.3], [0.4, -0.02], [0.3, 0.03], [0, 0.03]]);
  if (P.near) { P.use(surf(0x7d8184)); for (let q = 0.18; q < 0.3; q += 0.03) P.lid(a, b, 0.033, q, q + 0.01, 1); }
  const L = a - 0.06, R = b + 0.06, T = top + 0.06, W2 = DOORW - 0.96, D = 0.28;
  P.use(LIGHT);
  const prof: XZ[] = P.lod ? [[0, D], [W2, D], [W2, 0]] : !P.near ? [[0, D - 0.05], [0.06, D - 0.05], [0.12, D], [W2, D], [W2, 0]] : [[0, D - 0.05], [0.05, D - 0.05], [0.07, D - 0.025], [0.12, D - 0.025], [0.14, D], [W2 - 0.02, D], [W2, D - 0.02], [W2, 0]];
  const ring = (u: number, d: number): P3[] => [[L - u, -0.3, d], [L - u, T + u, d], [R + u, T + u, d], [R + u, -0.3, d]];
  const all: XZ[] = [[0, 0], ...prof];
  for (let i = 0; i < all.length - 1; i++) {
    const [u0, d0] = all[i], [u1, d1] = all[i + 1], A = ring(u0, d0), B = ring(u1, d1), out = d0 - d1, fwd = u1 - u0;
    P.sq(A[0], A[1], B[1], B[0], [-out, 0, fwd]); P.sq(A[1], A[2], B[2], B[1], [0, out, fwd]); P.sq(A[2], A[3], B[3], B[2], [out, 0, fwd]);
  }
  if (!P.lod) { P.use(PLINTH).cast(L - W2 - 0.03, L, -0.4, 0.6, 0, D + 0.03, 0.02, 1); P.cast(R, R + W2 + 0.03, -0.4, 0.6, 0, D + 0.03, 0.02, 1); }
  P.use(LIGHT).mould(L - W2 - 0.04, R + W2 + 0.04, [[0, T + W2], [D + 0.04, T + W2 + 0.03], [D + 0.08, T + W2 + 0.08], [D + 0.08, T + W2 + 0.16], [0, T + W2 + 0.2]]);
}

const CORNICE: XZ[] = [[0, 15.42], [0.1, 15.42], [0.12, 15.46], [0.12, 15.62], [0.2, 15.66], [0.24, 15.74], [0.34, 15.8], [0.36, 15.9], [0.56, 15.96], [0.64, 16.04], [0.64, 16.46], [0.2, 16.46]];
const CORNICE_SHELL: XZ[] = [[0, 15.42], [0.12, 15.46], [0.12, 15.62], [0.36, 15.82], [0.36, 15.9], [0.62, 16.0], [0.64, 16.46], [0.2, 16.46]];
const CORNICE_MID: XZ[] = [[0, 15.45], [0.3, 15.75], [0.64, 16.05], [0.64, 16.46], [0.2, 16.46]];
const BELT_MID: XZ[] = [[0, 4.0], [0.5, 4.2], [0.5, 4.6], [0, 4.7]];
const belt = (n: number): XZ[] => new K.Section(3.85).to(0.12, 3.97).up(0.12).add('cyma', 0.16, 0.2, n).to(0.48, 4.37).add('ovolo', 0.1, 0.07, Math.max(2, n - 1)).up(0.22).add('chamfer', 0.03, -0.03).close(0.06);
const BELT = belt(4), BELT_SHELL = belt(2);
const LINTEL: XZ[] = [[0, 3.0], [0.08, 3.0], [0.1, 3.03], [0.1, 3.28], [0.14, 3.31], [0.14, 3.38], [0, 3.42]];

function sconce(P: Pen, s: number, y: number) {
  if (P.lod) return;
  P.use(IRON).box(s - 0.08, s + 0.08, y - 0.16, y + 0.16, 0, 0.06);
  P.box(s - 0.03, s + 0.03, y - 0.03, y + 0.03, 0.06, 0.16, 0);
  const o = 0.24;
  if (!P.near) { P.use(IRON).box(s - 0.09, s + 0.09, y - 0.25, y + 0.25, o - 0.09, o + 0.09); P.use(surf(0xc89a60, SURF.lamp)).f(s - 0.07, s + 0.07, y - 0.12, y + 0.12, o + 0.1); return; }
  P.use(IRON).turned(s, o, [[0.01, y - 0.26], [0.1, y - 0.26], [0.1, y - 0.13], [0.085, y - 0.12]], 12);
  P.use(surf(0xb88c58, SURF.lamp)).turned(s, o, [[0.085, y - 0.12], [0.085, y + 0.12]], 12);
  P.use(IRON).turned(s, o, [[0.085, y + 0.12], [0.1, y + 0.13], [0.1, y + 0.26], [0.01, y + 0.26]], 12);
  P.use(surf(0xffd9a0, SURF.lamp)).turned(s, o, [[0.01, y - 0.266], [0.07, y - 0.265]], 10);
}

function garage(P: Pen, side: Side, upper: boolean, list: Slot[]) {
  list.forEach((h, i) => slot(P, h, i + (upper ? 40 : 0) + side.charCodeAt(0)));
  if (P.lod === 2) return;
  const L = P.len;
  if (side === 'N') {
    const piers: [number, number][] = [[0, NB[0][0]], [NB[0][1], NB[1][0]], [NB[1][1], NB[2][0]], [NB[2][1], L]];
    if (upper) {
      for (const [a, b] of piers) { pier(P, a, b, COURT, 15.5); capital(P, a, b, 15.5, 0.3); }
      for (const [a, b, y] of [[piers[0][0], piers[0][1], 13.3], [piers[1][0], piers[1][1], 13.3], [piers[2][0], piers[2][1], 13.8], [piers[3][0], piers[3][1], 13.8]]) capital(P, a, b, y + 0.05, 0.3, 0.45);
      if (!P.lod) for (const [a, b, y] of [[NB[1][0], NB[1][1], 14.6], [NB[0][0], NB[0][1], 15.2], [NB[2][0], NB[2][1], 15.0]]) P.aged(PRECAST, a, b, y, 15.45, 0.012, { len: 0.9, k: 0.08 });
      P.use(LIGHT).mould(0, L, P.lod ? CORNICE_MID : P.near ? CORNICE : CORNICE_SHELL, 0, 1);
      if (!P.lod) for (const [a, b] of piers) P.mould(Math.max(0, a - 0.12), Math.min(L, b + 0.12), (P.near ? CORNICE : CORNICE_SHELL).map(([o, y], i, all): XZ => [i && i < all.length - 1 ? o + 0.3 : 0, y]), 0, b > L - 0.05 ? 1 : 0);
      return;
    }
    for (const [a, b] of piers) { pier(P, a, b, 4.6, COURT); if (!P.lod) P.use(LIGHT).cast(Math.max(0, a - 0.06), Math.min(L, b + 0.06), 4.6, 5.0, 0, 0.36, 0.02, 1); }
    NB.forEach(([a, b], i) => { inset(P, a, b, 6.6, 8.9); inset(P, a, b, 10.35, i ? UP0 : 12.2); });
    P.use(LIGHT).mould(0, L, P.lod ? BELT_MID : P.near ? BELT : BELT_SHELL, 0, 1);
    const door = P.kw?.doors[0], dc = door ? (door.s0 + door.s1) / 2 : 23.1;
    if (P.kw && door) hideDoorLamp(P.kw, door.s0 - 1.2, door.s1 + 1.2, 1, 3.2);
    entrance(P, dc);
    const r1 = Math.min(L, EXIT[1] + 0.45);
    const holes: [number, number, boolean][] = [[ENTRY[0] - 0.45, ENTRY[1] + 0.45, false], [GWIN[0][0], GWIN[0][1], true], [dc - DOORW, dc + DOORW, false], [GWIN[1][0], GWIN[1][1], true], [EXIT[0] - 0.45, r1, false]];
    let t = 0;
    for (const [a, b, win] of [...holes, [L, L, false] as [number, number, boolean]]) {
      plinth(P, t, a, 0.6); cladding(P, t, a, 0.6, 3.9);
      if (win) { plinth(P, a, b, 0.6); cladding(P, a, b, 0.6, 0.8, 0.8); cladding(P, a, b, 3.0, 3.9, 3.9, 3); }
      else if (b - a < 3) cladding(P, a, b, 3.0, 3.9);
      else cladding(P, a, b, 3.75, 3.9);
      t = b;
    }
    P.use(LIGHT);
    const lintel = P.lod ? ([[0, 3.0], [0.12, 3.0], [0.12, 3.4], [0, 3.44]] as XZ[]) : LINTEL;
    P.mould(ENTRY[1] + 0.45, dc - DOORW, lintel); P.mould(dc + DOORW, EXIT[0] - 0.45, lintel);
    for (const [a, b] of [ENTRY, EXIT]) {
      const r = Math.min(L, b + 0.45);
      for (const [p, q] of [[a - 0.45, a], [b, r]]) {
        if (P.lod) { P.use(LIGHT).box(p, q, -0.5, 3.0, 0, 0.15, 3); continue; }
        P.aged(LIGHT, p, q, -0.4, 3.0, 0.15, { top: 3.0, len: 1.2, k: 0.07, pitch: 0.2, foot: 0, grime: 0.14 });
        P.use(LIGHT).side(p, -0.4, 3.0, 0, 0.15, -1); P.side(q, -0.4, 3.0, 0, 0.15, 1);
        if (P.near) { P.use(JOINT); for (const y of [1.0, 2.0]) P.f(p, q, y, y + 0.015, 0.154); }
      }
      P.use(LIGHT).cast(a - 0.45, r, 3.0, 3.75, 0, 0.15, 0.02);
      if (P.near) for (const [x, d] of [[a, 1], [b, -1]]) {
        P.use(surf(0x8a8c8c, SURF.metal)).box(Math.min(x - d * 0.07, x + d * 0.01), Math.max(x - d * 0.07, x + d * 0.01), 0.05, 1.0, -0.08, 0.158, 1);
      }
    }
    P.sign('PARKING ENTRANCE', (ENTRY[0] + ENTRY[1]) / 2, 3.38, 2.6, 0.22, 0.15, 0x6e6658, LIGHT.c, { cut: true });
    P.sign('EXIT ONLY', (EXIT[0] + EXIT[1]) / 2, 3.38, 1.4, 0.22, 0.15, 0x6e6658, LIGHT.c, { cut: true });
    blade(P, 6.6, 2.35);
    GWIN.forEach(([a], i) => shopWindow(P, GG[i], a, i));
    const east = (ENTRY[1] + 0.45 + GWIN[0][0]) / 2;
    if (P.kw) {
      K.intercom(P.kw, dc + DOORW + 0.42, 1.4, { buttons: 4, o: 0.03, over: true });
      Signs.plaque(Signs.frame(P.k, P.e), '601', MIDPIER, 1.75, { kind: 'bronze', w: 0.62, h: 0.3, o: 0.03 });
    }
    for (const s of [3.5, east, MIDPIER]) sconce(P, s, 2.5);
    P.k.castLight(P.p(MIDPIER, 2.3, 1.2), { intensity: 2.2, range: 10 });
    P.k.castLight(P.p(east, 2.3, 1.2), { intensity: 2.2, range: 10 });
    return;
  }
  if (side === 'W' || side === 'S') {
    const x1 = side === 'W' ? 1 : 0;
    if (upper) {
      P.use(LIGHT).mould(0, L, [[0, 15.95], [0.2, 15.95], [0.2, 16.4], [0, 16.45]], 1, x1);
      if (side === 'W') for (let i = 0; i <= COLN; i++) pier(P, COL0 + i * COLW - PIER / 2, COL0 + i * COLW + PIER / 2, COURT, 15.95, 0.15);
      else for (const [a, b] of [[0, SB[0][0]], [SB[0][1], SB[1][0]], [SB[1][1], L]]) pier(P, a, b, COURT, 15.95, 0.2);
      return;
    }
    if (side === 'W') {
      for (let i = 0; i <= COLN; i++) pier(P, COL0 + i * COLW - PIER / 2, COL0 + i * COLW + PIER / 2, 9.3, COURT, 0.15);
      for (const [a, b] of [[1.2, 25.5], [26.7, 51.5]]) inset(P, a, b, 7.0, 9.3);
      for (let i = 0; i <= COLN + 2; i++) {
        const c = COL0 + i * COLW;
        if (c > L - 0.5) break;
        pier(P, c - PIER / 2, c + PIER / 2, -0.5, 4.9, 0.15);
        const e = Math.min(L, c + COLW - PIER / 2), s = c + PIER / 2;
        if (i === 0) cladding(P, 0, c - PIER / 2, 0.55, 4.9);
        if (e - s > 2) { inset(P, s, e, 1.0, 4.4, false); cladding(P, s, e, 0.55, 1.0, 4.9, 9); cladding(P, s, e, 4.4, 4.9, 4.9, 9); }
        else cladding(P, s, L, 0.55, 4.9);
        if (P.kw && i % 2) K.sconce(P.kw, c, 3.6, { kind: 'box', size: 1.4, o: 0.15 });
      }
      if (!P.lod) P.use(LIGHT).mould(0, L, [[0, 4.85], [0.25, 5.05], [0.25, 5.3], [0, 5.38]], 1, 1);
    }
    else {
      for (const [a, b] of [[0, SB[0][0]], [SB[0][1], SB[1][0]], [SB[1][1], L]]) pier(P, a, b, -0.5, COURT, 0.2);
      for (const [a, b] of SB) { inset(P, a, b, 3.3, 5.3); inset(P, a, b, 7.0, 9.5); inset(P, a, b, 11.2, 14.1); }
    }
    plinth(P, 0, L, 0.55);
    if (side === 'S' && P.kw) K.sconce(P.kw, (SB[0][1] + SB[1][0]) / 2, 3.9, { kind: 'box', size: 1.6, o: 0.2 });
  }
}


const FH = 3.5, A0 = 16.6;
const WIN = glass(1.05, 2.15, { sill: 0.7, floorH: FH, bay: 1.6, frame: FRAME.c, glass: 0x4a5862, depth: 0.16, lit: 0.5 });
const LOW = glass(1.05, 2.0, { sill: 0.9, floorH: 3.5, bay: 1.6, frame: FRAME.c, glass: 0x4a5862, depth: 0.16, lit: 0.5 });
const PAIR = { ...WIN, bay: 1.5 };
const TRIMC = dim(STUCCO, 1.05), DRYER = surf(0xe4e2da);
function sill(P: Pen, s0: number, s1: number, y: number) {
  const a = s0 - 0.04, b = s1 + 0.04, lo = y - 0.05, d = 0.06;
  P.use(FRAME);
  P.sq([a, lo, 0], [b, lo, 0], [b, lo, d], [a, lo, d], [0, -0.5, 1], 0.7);
  P.f(a, b, lo, y - 0.015, d);
  P.rect(a, y - 0.015, d, b, y - 0.015, d, b, y, 0, a, y, 0, 0, 1, 0);
}
function dryer(P: Pen, s: number, y: number) {
  const a = s - 0.1, b = s + 0.1, lo = y - 0.1, hi = y + 0.1, d = 0.1;
  P.use(DRYER);
  if (!P.near) { P.use(dim(STUCCO, 0.7)).f(a, b, lo, hi, 0.02); return; }
  P.f(a - 0.03, b + 0.03, lo - 0.03, hi + 0.03, 0.01);
  P.rect(a, lo, d, b, lo, d, b, hi, 0.01, a, hi, 0.01, 0, 0.6, 1);
  P.rect(a, lo, 0, a, lo, d, a, lo + 0.001, d, a, hi, 0, -1, 0, 0);
  P.rect(b, lo, 0, b, lo, d, b, lo + 0.001, d, b, hi, 0, 1, 0, 0);
  P.use(surf(0x55554f)).lid(a, b, lo, 0, d, -1); P.f(a + 0.02, b - 0.02, lo - 0.025, lo, d * 0.9);
}

function groups(e: Edge): [number, number, number][] {
  const side = sideOf(e), d = dirOf(e), L = e.len, [, z] = midOf(e);
  if (side === 'N') return [[5.6, 4, 1.6], [14.6, 4, 1.6], [23.6, 4, 1.6], [31.6, 3, 1.6], [35.8, 1, 1.6]];
  if (side === 'W') return Array.from({ length: 8 }, (_, i): [number, number, number] => [7.5 + i * 4.75, 2, 1.5]);
  if (side === 'S') return [[4.4, 4, 1.6], [12.7, 4, 1.6], [21.0, 4, 1.6]];
  if (side !== 'court') return [];
  if (d === 'S' && z > -390) return [[3.6, 3, 1.6], [9.4, 3, 1.6]];
  if (L > 20) return [4.5, 11.0, 17.5, 23.5].map((c): [number, number, number] => [c, 2, 1.5]);
  if (d === 'N' || d === 'S') return [[2.6, 2, 1.5], [6.0, 2, 1.5]];
  if (L < 4) return [[L / 2, 1, 1.5]];
  return [];
}
function lowGroups(e: Edge): [number, number, number][] {
  if (sideOf(e) !== 'court' || e.len < 15 || dirOf(e) === 'E') return [];
  return (dirOf(e) === 'S' ? [2.6, 9.1, 15.1] : [4.5, 11.0, 16.5]).map((c): [number, number, number] => [c, 2, 1.5]);
}
const each = (list: [number, number, number][], f: (c: number, i: number) => void) => { let i = 0; for (const [c, n, p] of list) for (let k = 0; k < n; k++) f(c + (k - (n - 1) / 2) * p, i++); };

function rows(P: Pen, list: [number, number, number][], g: Glass, y: number, n: number, key: number, street = false) {
  if (P.lod === 2) { for (const [c, k] of list) P.grid(g, STUCCO, c - (k * g.bay) / 2, y, k, n, 0.08, key + Math.round(c)); return; }
  each(list, (c, i) => {
    for (let j = 0; j < n; j++) {
      const s = c - g.w / 2, b = y + j * g.floorH + g.sill;
      P.window(g, STUCCO, s, b, key + i, j + (n === 1 ? 7 : 0), 0.6, FRAME, street);
      if (P.near) sill(P, s, s + g.w, b);
      if (street && !P.lod) { const i0 = P.m.nv; P.use(STUCCO).f(s - 0.2, s + g.w + 0.2, b - 0.55, b - 0.04, 0.006); P.wet(i0, b - 0.04, c, g.w); }
    }
  });
  if (street ? !P.lod : P.near) for (let i = 0; i < list.length - 1; i++) {
    const [c0, n0, p0] = list[i], [c1, n1, p1] = list[i + 1], a = c0 + (n0 * p0) / 2, b = c1 - (n1 * p1) / 2;
    if (b - a > 1.8) for (let j = 0; j < n; j++) for (const t of [-0.45, 0, 0.45]) dryer(P, (a + b) / 2 + t, y + j * g.floorH + g.sill + g.h - 0.35);
  }
}

const EAVE: XZ[] = [[0, 23.72], [0.05, 23.74], [0.05, 23.84], [0.1, 23.9], [0.16, 24.0], [0.24, 24.06], [0.26, 24.1], [0.26, 24.26], [0, 24.32]];
const EAVE_MID: XZ[] = [[0, 23.75], [0.24, 24.05], [0.24, 24.28], [0, 24.32]];
const FOOT: XZ[] = [[0, 16.3], [0.22, 16.3], [0.22, 16.8], [0.1, 16.86], [0.1, 17.1], [0, 17.16]];
const FOOT_MID: XZ[] = [[0, 16.3], [0.22, 16.3], [0.22, 16.8], [0.08, 17.1], [0, 17.16]];

function apartments(P: Pen, w: Wall) {
  const side = sideOf(w.e), list = groups(w.e), g = side === 'N' || side === 'S' ? WIN : PAIR, street = side === 'N' || side === 'W' || side === 'S';
  rows(P, list, g, A0, 2, w.i * 5, street);
  if (P.lod === 2 || side === 'none') return;
  const x0 = side === 'N' || !street ? 0 : 1, x1 = side === 'S' || !street ? 0 : 1;
  if (street) {
    P.use(TRIMC).mould(0, P.len, P.near ? EAVE : EAVE_MID, x0, x1);
    P.use(LIGHT).mould(0, P.len, P.near ? FOOT : FOOT_MID, x0, x1);
    if (!P.lod) P.use(TRIMC).mould(0, P.len, [[0, A0 + FH - 0.08], [0.04, A0 + FH - 0.06], [0.04, A0 + FH + 0.06], [0, A0 + FH + 0.08]], x0, x1);
  } else if (P.near) P.use(dim(STUCCO, 0.75)).f(0, P.len, A0 + FH - 0.02, A0 + FH + 0.02, 0.012);
}


const NW: XZ = [-341.8, -433.2];
const U: XZ = [38.5 / 38.503, -0.5 / 38.503], V: XZ = [0.6 / 52.403, 52.4 / 52.403];
const W = (u: number, v: number): XZ => [NW[0] + U[0] * u + V[0] * v, NW[1] + U[1] * u + V[1] * v];
function slab(k: MassSite, f: Surf, u0: number, u1: number, v0: number, v1: number, y0: number, y1: number) {
  const [x, z] = W((u0 + u1) / 2, (v0 + v1) / 2);
  k.m.paint(f).box(x, k.model.base + y0, z, u1 - u0, y1 - y0, v1 - v0, U[0], U[1]);
}
function flat(k: MassSite, f: Surf, u0: number, u1: number, v0: number, v1: number, y: number) {
  const p = (u: number, v: number): [number, number, number] => { const [x, z] = W(u, v); return [x, k.model.base + y, z]; };
  k.m.paint(f).faceTo([p(u0, v0), p(u1, v0), p(u1, v1), p(u0, v1)], 0, 1, 0);
}

function court(k: MassSite) {
  if (k.lod === 2) return;
  const paint = surf(0xd8d6cc), y = COURT + 0.02;
  for (let i = 0; i <= 8; i++) { const v = 17.2 + i * 2.65; flat(k, paint, 19.8, 25.0, v, v + 0.12, y); flat(k, paint, 32.8, 38.0, v, v + 0.12, y); }
  slab(k, PRECAST, 38.15, 38.45, 16.6, 21.8, COURT, COURT + 1.1); slab(k, PRECAST, 38.15, 38.45, 31.8, 39.15, COURT, COURT + 1.1);
}

function terraces(k: MassSite) {
  if (k.lod === 2) return;
  slab(k, STUCCO, 19.35, 19.6, 16.6, 19.4, PODIUM, PODIUM + 1.1);
  slab(k, STUCCO, 19.35, 19.6, 35.0, 39.15, PODIUM, PODIUM + 1.1);
  slab(k, PRECAST, 25.4, 38.4, 52.05, 52.35, PODIUM, PODIUM + 1.1);
  slab(k, LIGHT, 25.4, 38.4, 52.0, 52.42, PODIUM + 1.1, PODIUM + 1.2);
  const wood = surf(0x4a4038, SURF.metal);
  for (let i = 0; i < 4; i++) for (const v of [48.6, 51.2]) slab(k, wood, 28 + i * 2.8, 28.18 + i * 2.8, v, v + 0.18, PODIUM, PODIUM + 2.6);
  for (const v of [48.6, 51.2]) slab(k, wood, 27.7, 36.9, v, v + 0.18, PODIUM + 2.6, PODIUM + 2.85);
  if (!k.lod) for (let u = 27.9; u < 36.8; u += 0.6) slab(k, wood, u, u + 0.08, 48.2, 51.8, PODIUM + 2.85, PODIUM + 3.05);
  for (const u of [13, 15.8, 18.6]) for (const v of [17.1, 18.8]) slab(k, wood, u, u + 0.15, v, v + 0.15, PODIUM, PODIUM + 2.6);
  for (const v of [17.1, 18.8]) slab(k, wood, 12.8, 19.0, v, v + 0.15, PODIUM + 2.6, PODIUM + 2.8);
  if (!k.lod) for (let u = 12.9; u < 19; u += 0.6) slab(k, wood, u, u + 0.08, 16.9, 19.15, PODIUM + 2.8, PODIUM + 2.95);
}

function roof(k: MassSite) {
  if (k.lod === 2) return;
  const { kit } = partsOf(k), walls = kit.masses.find((q) => q.index === k.index)?.walls.filter((w) => sideOf(w.raw.e) !== 'none') ?? [];
  K.coping(walls, { kind: 'metal', y: TOP, h: 0.14, lip: 0.04, thick: 0.32, surf: surf(0xb8b4ac, SURF.metal) });
  for (const [u, v, len] of [[17, 9.3, 9], [12.5, 46, 5]] as const) {
    const [x, z] = W(u, v);
    K.rooftopUnit(kit, x, z, { y: DECK, duct: false, solid: false });
    slab(k, surf(0xc2c5c6, SURF.metal), u - 1.3 - len, u - 1.3, v - 0.4, v + 0.4, DECK + 0.5, DECK + 1.1);
    if (!k.lod) for (let t = 1; t < len; t += 2.5) slab(k, DARK, u - 1.3 - t, u - 1.2 - t, v - 0.45, v + 0.45, DECK, DECK + 0.5);
  }
  [[4, 4], [14, 3.5], [24, 4], [33, 5], [30, 13], [20, 13], [5, 16], [5, 26], [14, 27], [5, 36], [15, 43], [22, 49], [28, 43], [35, 43], [10, 50]].forEach(([u, v], i) => {
    const [x, z] = W(u, v);
    K.roofVent(kit, x, z, { y: DECK, kind: i % 4 === 3 ? 'stack' : 'mushroom', h: i % 4 === 3 ? 0.9 : 0.8 });
  });
}

interface Laid { slots: Slot[]; holes: Hole[] }
const laid = new WeakMap<Model, Map<Wall, Laid>>();

export default {
  id: 'osm:way/507664136',
  style(st, { mass }) {
    const home = mass.part === 2;
    bare(st, home ? STUCCO : PRECAST);
    st.trim = home ? STUCCO : PRECAST;
    if (home) { st.roof = ROOF; st.deck = ROOF; } else { st.roof = st.deck = surf(mass.part ? 0x9a968e : 0x8f8c86, SURF.concrete); }
  },
  arrange(_city, m, reg) {
    const map = new Map<Wall, Laid>();
    m.masses.forEach((q, i) => {
      const d = m.detail![i];
      clad(d, reg, (w) => (q.part === 2 || (q.part === 1 && sideOf(w.e) === 'court') ? STUCCO : PRECAST));
      for (const w of d.walls) {
        const list = q.part === 1 ? slots(sideOf(w.e)) : [], holes: Hole[] = list.map((h) => ({ ...h }));
        const add = (g: Glass, c: number, y: number) => holes.push({ s0: c - g.w / 2, s1: c + g.w / 2, y0: y, y1: y + g.h });
        if (q.part === 1 && sideOf(w.e) === 'N') GWIN.forEach(([a], j) => add(GG[j], a + GG[j].w / 2, 0.9));
        if (q.part === 1) each(lowGroups(w.e), (c) => add(LOW, c, COURT + LOW.sill));
        if (q.part === 2) each(groups(w.e), (c) => { for (let j = 0; j < 2; j++) add(WIN, c, A0 + j * FH + WIN.sill); });
        for (const h of holes) cut(m, w, h.y0 < 0 ? { ...h, y0: -5 } : h);
        map.set(w, { slots: list, holes });
      }
    });
    laid.set(m, map);
  },
  draw(k) {
    const map = laid.get(k.model);
    if (!map) return;
    const part = k.mass.part, on = k.lod < 2 && part ? partsOf(k).on : undefined;
    for (const w of k.detail.walls) {
      const P = new Pen(k, w.e), L = map.get(w)!, side = sideOf(w.e);
      P.kw = on?.get(w);
      if (part === 1) P.grain = 1.8;
      if (k.lod === 2 && part === 2) { if (L.holes.length) P.use(STUCCO).f(0, P.len, A0, A0 + 2 * FH, 0.04); }
      else if (k.lod) patch(P, w.style.wall, L.holes.map((h) => (h.y0 < 0 ? { ...h, y0: -2 } : h)));
      if (part === 2) { apartments(P, w); continue; }
      if (side === 'court') { if (part === 1) rows(P, lowGroups(w.e), LOW, COURT, 1, w.i * 3); continue; }
      if (part === 1) { garage(P, side, false, L.slots); garage(P, side, true, []); }
    }
    if (part === 0) court(k); else if (part === 1) terraces(k); else roof(k);
  },
} satisfies Site;
