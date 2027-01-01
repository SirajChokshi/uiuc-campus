import { MODE, SURF, TRIM, at, edgeAB, pt2, shade, type Edge, type MassSite, type MeshBuf, type P3, type Surf, type Win, type XZ } from './_api.ts';

export const S = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const dims = new WeakMap<Surf, Map<number, Surf>>();
export function dim(s: Surf, k: number): Surf {
  let m = dims.get(s);
  if (!m) dims.set(s, (m = new Map()));
  let d = m.get(k);
  if (!d) m.set(k, (d = { c: shade(s.c, k), s: s.s }));
  return d;
}

export const WHITE = S(0xe6e6e3, SURF.panel_composite);
export const FRAME = S(0xe9e9e6);
export const JOINT = S(0xc2c3c3);
export const PRECAST = S(0xe2e1dc);
export const SLATE = S(0x5d6168, SURF.panel_composite);
export const CLAD = 0.08;
export const STRIPE = S(0x5c6067);
export const SCREEN = S(0x978f86, SURF.panel_ribbed);
export const CORE = S(0xc9cac9, SURF.panel_composite);
export const SOFFIT = S(0xcfcfcd);
export const ALU = S(0xb9bec2);
export const MULLION = S(0x3a4252);
export const MESH = S(0xbcc0c3);
export const MESH2 = S(0xaeb3b7);
export const GLAZE = S(0x8aa0b2, SURF.glass);
const GLAZE_LO = shade(GLAZE.c, 0.78), GLAZE_HI = shade(GLAZE.c, 1.12), GLAZE_IN = dim(GLAZE, 0.85);
export const MESH2_IN = dim(MESH2, 0.8);
export const DARK = S(0x2b2d30, SURF.metal);
export const CONC = S(0xa9a69f, SURF.concrete);
export const GARAGE = S(0x8b8984, SURF.concrete);
export const LAMP = S(0xffe2b8, SURF.lamp), PORCH = S(0xe8c49a, SURF.lamp);

export const DECK = 22.5, PARAPET = 23.6, F0 = 26.15, FH = 2.95, NF = 17, ROOF = 76.3, CROWN = 77.6;
export const HEAD = 3.75;
export const SIDE_HEAD = 4.3;
export const FOOT = -2.5;
export const floorY = (i: number) => F0 + i * FH;
const fromTop = (i: number) => NF - i;
export const striped = (i: number) => { const t = fromTop(i); return (t >= 3 && t <= 5) || (t >= 9 && t <= 12) || t >= 16; };
export const loggia = (i: number) => { const t = fromTop(i); return t <= 8 || t === 13 || t === 14 || t === 17; };

export const WX0 = -626.5, WX1 = -608.5, WZ0 = -293.0, WZ1 = -265.0;
export const EX0 = -602.5, EX1 = -590.0, EZ0 = -294.3, EZ1 = -263.8;
export const CZ0 = -281.5, CZ1 = -275.5;


type G = { key: string; win: Omit<Win, 'room' | 'lit'>; lit?: number; like?: Win; made?: Win };
export const win = (key: string, o: Partial<Win>): G => ({
  key: 'g309:' + key,
  win: { mode: MODE.punched, floorH: FH, w: 1, h: 1.5, sill: 0.8, recess: 0.12, cols: 1, rows: 1, trim: 0xe0e0e0, trimBits: 0, frame: 0x3a3d42, frameW: 0.06, seed: 309, band: 0, glass: 0x34485a, group: 1, shutter: 0, accent: 0x55585c, lift: 0, base: -0.1, ...o },
});
export const glazed = (g: G, like: Win): Win => ({ ...g.win, room: like.room, lit: g.lit ?? like.lit });
const TEAL = 0x0a62e0;
export const FA = -0.04, FB = 27.2, FT = 17.0, FJ = 1.1, FHD = 1.15, FSL = 0.6, FROWS = 8, FCOLS = 16;
export const FW = (FB - FA - 2 * FJ) / FCOLS, FRH = (FT - FHD - HEAD - FSL) / FROWS;

const BLUE = 0x1c58d0;
const screenGlass = (key: string, w: number, h: number, frame: number, frameW: number): G => ({
  ...win(key, { mode: MODE.curtain, lift: 0.05, floorH: h, w, h, sill: 0, rows: 2, recess: 0, frame, frameW, glass: BLUE, seed: 41 }), lit: 0,
});
export const FIELD_GLASS = screenGlass('field', FW, 2 * FRH, 0x3a4252, 0.028);
export const L_GLASS = screenGlass('ell', 1.4, 2.4, 0x46526c, 0.024);

export const G_LOBBY: G = { ...win('lobby', { mode: MODE.curtain, floorH: 4.6, w: 1.5, h: 4.6, sill: 0, recess: 0.03, frame: 0xb9bec2, frameW: 0, glass: 0x2a353a, seed: 933 }), lit: 1 };
const LIT = [5, 5, 25, 21, 2, 34, 6, 78, 62, 119, 2, 18, 14];
export const G_SIDE = win('side', { w: 1.05, h: 1.45, sill: 1.47, recess: 0.14, frame: 0x4a4e54, glass: 0x1e5a90, seed: 5 });
export const G_END = win('end', { mode: MODE.curtain, lift: -1, w: 1.5, h: 2.4, sill: 0.1, recess: 0.1, frame: 0x8e959a, frameW: 0.05, glass: TEAL, seed: 23 });
export const G_LOGGIA = win('loggia', { mode: MODE.curtain, lift: -1, w: 1.5, h: 2.4, sill: 0.1, recess: 0.08, frame: 0x8e959a, frameW: 0.05, glass: TEAL, seed: 61 });
export const G_STRIP = win('strip', { mode: MODE.curtain, w: 1.3, h: 2.25, sill: 0.35, recess: 0.04, frame: 0x9aa0a5, frameW: 0.05, glass: TEAL, seed: 88, trimBits: TRIM.spandrel, accent: 0x5c6670 });
export const G_AMEN = win('amen', { mode: MODE.curtain, lift: -1, floorH: 3.65, w: 1.5, h: 3.1, sill: 0.1, recess: 0.06, frame: 0x9aa0a5, frameW: 0.05, glass: 0x1460c0, seed: 3 });


export const rnd = (a: number, b: number, c: number) => { const v = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return v - Math.floor(v); };

export const F_FRONT = 1, F_BACK = 2, F_L = 4, F_R = 8, F_T = 16, F_B = 32, ALL = 63, OUT = 61;
export const BAR = F_FRONT | F_B, POST = F_FRONT | F_L | F_R, HBAR = F_FRONT | F_T | F_B;

export class Pen {
  m: MeshBuf; e: Edge; base: number; lod: number; k: MassSite; L: number;
  near: boolean; far: boolean; close: boolean;
  constructor(k: MassSite, e: Edge) { this.m = k.m; this.e = e; this.base = k.model.base; this.lod = k.lod; this.k = k; this.L = e.len; this.near = !k.lod; this.far = k.lod === 2; this.close = !!k.close; }
  p(s: number, h: number, o = 0): P3 { return at(this.e, s, this.base + h, o); }
  q(c: Surf, s0: number, s1: number, h0: number, h1: number, o = 0) {
    if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
    if (c === SLATE) o += CLAD;
    this.m.paint(c).wall(this.e, s0, s1, this.base + h0, this.base + h1, s0, h0, o);
  }
  upright(c: Surf, sa: number, oa: number, sb: number, ob: number, h0: number, h1: number, nx: number, nz: number, ca = c.c, cb = ca) {
    const e = this.e, m = this.m.paint(c), y0 = this.base + h0, y1 = this.base + h1;
    const ax = e.a[0] + e.tx * sa + e.nx * oa, az = e.a[1] + e.tz * sa + e.nz * oa, bx = e.a[0] + e.tx * sb + e.nx * ob, bz = e.a[1] + e.tz * sb + e.nz * ob;
    const ua = ax * nz - az * nx, ub = bx * nz - bz * nx;
    m.col = ca; const a = m.v(ax, y0, az, nx, 0, nz, ua, y0), d = m.v(ax, y1, az, nx, 0, nz, ua, y1);
    m.col = cb; m.q(a, m.v(bx, y0, bz, nx, 0, nz, ub, y0), m.v(bx, y1, bz, nx, 0, nz, ub, y1), d);
  }
  back(c: Surf, s0: number, s1: number, h0: number, h1: number, o: number) {
    this.upright(c, s1, o, s0, o, h0, h1, -this.e.nx, -this.e.nz);
  }
  side(c: Surf, s: number, h0: number, h1: number, o0: number, o1: number, dir: number, deep = 1) {
    const ci = deep === 1 ? c.c : shade(c.c, deep);
    if (dir > 0) this.upright(c, s, o1, s, o0, h0, h1, this.e.tx, this.e.tz, c.c, ci);
    else this.upright(c, s, o0, s, o1, h0, h1, -this.e.tx, -this.e.tz, ci, c.c);
  }
  flat(c: Surf, s0: number, s1: number, h: number, o0: number, o1: number, up = 1, deep = 1) {
    const e = this.e, m = this.m.paint(c), y = this.base + h, x = e.a[0], z = e.a[1];
    if (up < 0) { const t = s0; s0 = s1; s1 = t; }
    const ax = x + e.tx * s0 + e.nx * o1, az = z + e.tz * s0 + e.nz * o1, bx = x + e.tx * s1 + e.nx * o1, bz = z + e.tz * s1 + e.nz * o1;
    const cx = x + e.tx * s1 + e.nx * o0, cz = z + e.tz * s1 + e.nz * o0, dx = x + e.tx * s0 + e.nx * o0, dz = z + e.tz * s0 + e.nz * o0;
    const a = m.v(ax, y, az, 0, up, 0, ax, -up * az), b = m.v(bx, y, bz, 0, up, 0, bx, -up * bz);
    if (deep !== 1) m.col = shade(c.c, deep);
    m.q(a, b, m.v(cx, y, cz, 0, up, 0, cx, -up * cz), m.v(dx, y, dz, 0, up, 0, dx, -up * dz));
  }
  grad(c: Surf, s0: number, s1: number, h0: number, h1: number, o: number, lo: number, hi: number) {
    if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
    const e = this.e, m = this.m.paint(c), y0 = this.base + h0, y1 = this.base + h1;
    const ax = e.a[0] + e.tx * s0 + e.nx * o, az = e.a[1] + e.tz * s0 + e.nz * o, bx = e.a[0] + e.tx * s1 + e.nx * o, bz = e.a[1] + e.tz * s1 + e.nz * o;
    m.col = lo; const a = m.v(ax, y0, az, e.nx, 0, e.nz, s0, h0), b = m.v(bx, y0, bz, e.nx, 0, e.nz, s1, h0);
    m.col = hi; m.q(a, b, m.v(bx, y1, bz, e.nx, 0, e.nz, s1, h1), m.v(ax, y1, az, e.nx, 0, e.nz, s0, h1));
  }
  slope(c: Surf, s0: number, s1: number, h0: number, o0: number, h1: number, o1: number) {
    const e = this.e, m = this.m.paint(c), dh = h1 - h0, dd = o1 - o0, l = Math.hypot(dh, dd) || 1;
    const nx = (e.nx * dh) / l, ny = -dd / l, nz = (e.nz * dh) / l;
    const ax = e.a[0] + e.tx * s0 + e.nx * o0, az = e.a[1] + e.tz * s0 + e.nz * o0, bx = ax + e.tx * (s1 - s0), bz = az + e.tz * (s1 - s0);
    const y0 = this.base + h0, y1 = this.base + h1, ox = e.nx * dd, oz = e.nz * dd;
    m.q(m.v(ax, y0, az, nx, ny, nz, s0, 0), m.v(bx, y0, bz, nx, ny, nz, s1, 0), m.v(bx + ox, y1, bz + oz, nx, ny, nz, s1, l), m.v(ax + ox, y1, az + oz, nx, ny, nz, s0, l));
  }
  disc(c: Surf, s: number, h: number, o: number, r: number, n = 8, up = 1) {
    const [x, y, z] = this.p(s, h, o), m = this.m.paint(c), v0 = m.nv;
    for (let i = 0; i < n; i++) { const a = (-up * i * 6.2832) / n; m.v(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0, up, 0, Math.cos(a) * r, Math.sin(a) * r); }
    for (let i = 1; i < n - 1; i++) m.tri(v0, v0 + i, v0 + i + 1);
  }
  stroke(c: Surf, s0: number, h0: number, s1: number, h1: number, w: number, o: number) {
    const e = this.e, m = this.m.paint(c), l = Math.hypot(s1 - s0, h1 - h0) || 1, ps = (-(h1 - h0) / l) * w * 0.5, ph = ((s1 - s0) / l) * w * 0.5;
    const x = e.a[0] + e.nx * o, z = e.a[1] + e.nz * o, v = (s: number, h: number) => m.v(x + e.tx * s, this.base + h, z + e.tz * s, e.nx, 0, e.nz, s, h);
    m.q(v(s0 - ps, h0 - ph), v(s1 - ps, h1 - ph), v(s1 + ps, h1 + ph), v(s0 + ps, h0 + ph));
  }
  ring(c: Surf, s: number, h: number, r: number, w: number, o: number, n = 16) {
    const e = this.e, m = this.m.paint(c), v0 = m.nv, x = e.a[0] + e.nx * o + e.tx * s, z = e.a[1] + e.nz * o + e.tz * s, y = this.base + h;
    for (let i = 0; i < n; i++) {
      const a = (i * 6.2832) / n, u = Math.cos(a), q = Math.sin(a);
      m.v(x + e.tx * u * r, y + q * r, z + e.tz * u * r, e.nx, 0, e.nz, u, q);
      m.v(x + e.tx * u * (r - w), y + q * (r - w), z + e.tz * u * (r - w), e.nx, 0, e.nz, u, q);
    }
    for (let i = 0; i < n; i++) { const a = v0 + i * 2, b = v0 + ((i + 1) % n) * 2; m.q(a, b, b + 1, a + 1); }
  }
  post(c: Surf, s: number, h: number, o: number, r0: number, r1: number, tall: number, n = 8, top = true) {
    const [x, y, z] = this.p(s, h, o);
    this.m.paint(c).cyl(x, y, z, r0, r1, tall, n, top);
  }
  box(c: Surf, s0: number, s1: number, h0: number, h1: number, o0: number, o1: number, f = OUT) {
    if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
    if (f & F_FRONT) this.q(c, s0, s1, h0, h1, o1);
    if (f & F_BACK) this.back(c, s0, s1, h0, h1, o0);
    if (f & F_L) this.side(c, s0, h0, h1, o0, o1, -1);
    if (f & F_R) this.side(c, s1, h0, h1, o0, o1, 1);
    if (f & F_T) this.flat(c, s0, s1, h1, o0, o1, 1);
    if (f & F_B) this.flat(c, s0, s1, h0, o0, o1, -1);
  }
  reveal(c: Surf, s0: number, s1: number, h0: number, h1: number, o0: number, o1 = 0, deep = 1) {
    this.side(c, s0, h0, h1, o0, o1, 1, deep); this.side(c, s1, h0, h1, o0, o1, -1, deep);
    this.flat(c, s0, s1, h0, o0, o1, 1, deep); this.flat(c, s0, s1, h1, o0, o1, -1, deep);
  }
  glass(g: G, c: Surf, s0: number, s1: number, h0: number, h1: number, line: number, n: number, o = 0, shift = 0) {
    if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
    const like = this.k.detail.style.win, id = this.k.kit.id(g.key, g.made && g.like === like ? g.made : (g.like = like, g.made = glazed(g, like))), bw = (s1 - s0) / n;
    this.m.paint(c, id, bw).wall(this.e, s0, s1, this.base + h0, this.base + h1, shift * bw, h0 - line, o);
  }
  run(g: G, c: Surf, s0: number, s1: number, h0: number, h1: number, line: number, o = 0, shift = 0) {
    this.glass(g, c, s0, s1, h0, h1, line, Math.max(1, Math.round((s1 - s0) / g.win.w)), o, shift);
  }
  turned(c: Surf, s0: number, s1: number, h0: number, h1: number, o: number, k = 1, turn = true) {
    const e = this.e, m = this.m.paint(c), y0 = this.base + h0, y1 = this.base + h1;
    const ax = e.a[0] + e.tx * s0 + e.nx * o, az = e.a[1] + e.tz * s0 + e.nz * o, bx = e.a[0] + e.tx * s1 + e.nx * o, bz = e.a[1] + e.tz * s1 + e.nz * o;
    const u0 = (turn ? h0 : s0) * k, u1 = (turn ? h1 : s1) * k, v0 = (turn ? s0 : h0) * k, v1 = (turn ? s1 : h1) * k;
    m.q(m.v(ax, y0, az, e.nx, 0, e.nz, u0, v0), m.v(bx, y0, bz, e.nx, 0, e.nz, turn ? u0 : u1, turn ? v1 : v0), m.v(bx, y1, bz, e.nx, 0, e.nz, u1, v1), m.v(ax, y1, az, e.nx, 0, e.nz, turn ? u1 : u0, turn ? v0 : v1));
  }
  mesh(c: Surf, xs: number[], ys: number[], o: number, col: (i: number, j: number) => number, turn = 0) {
    const e = this.e, m = this.m.paint(c), v0 = m.nv, n = xs.length, x = e.a[0] + e.nx * o, z = e.a[1] + e.nz * o;
    for (let j = 0; j < ys.length; j++) for (let i = 0; i < n; i++) {
      const s = xs[i], h = ys[j];
      m.col = col(i, j);
      m.v(x + e.tx * s, this.base + h, z + e.tz * s, e.nx, 0, e.nz, turn ? h * turn : s, turn ? s * turn : h);
    }
    for (let j = 0; j + 1 < ys.length; j++) for (let i = 0; i + 1 < n; i++) { const a = v0 + j * n + i; m.q(a, a + 1, a + n + 1, a + n); }
  }
  lobby(s0: number, s1: number, h0: number, h1: number, line: number, o: number) {
    const n = Math.max(1, Math.round((s1 - s0) / 4.5)), w = (s1 - s0) / n, bays = w < 3.8 ? 2 : w > 5.2 ? 4 : 3;
    for (let i = 0; i < n; i++) { const a = s0 + i * w; this.glass(G_LOBBY, ALU, a, a + w, h0, h1, line, bays, o, bays * LIT[Math.floor(a / 3.1) % LIT.length]); }
  }
  mirror(g: G, s0: number, s1: number, h0: number, h1: number, n: number, o: number) {
    this.glass(g, MULLION, s0, s1, h0, h1, h0, n, o);
  }
  ground(s: number, o = 0.5) { const [x, z] = pt2(this.e, s, o); return this.k.groundY(x, z) - this.base; }
}

export const pen = (k: MassSite, a: XZ, b: XZ) => new Pen(k, edgeAB(a, b));
export function around(k: MassSite, x0: number, x1: number, z0: number, z1: number) {
  return { N: pen(k, [x1, z0], [x0, z0]), S: pen(k, [x0, z1], [x1, z1]), E: pen(k, [x1, z1], [x1, z0]), W: pen(k, [x0, z0], [x0, z1]) };
}
export function wbox(k: MassSite, c: Surf, x0: number, x1: number, z0: number, z1: number, h0: number, h1: number, open = 1) {
  k.m.paint(c).box((x0 + x1) / 2, k.model.base + h0, (z0 + z1) / 2, x1 - x0, h1 - h0, z1 - z0, 1, 0, open);
}
export function wflat(k: MassSite, c: Surf, x0: number, x1: number, z0: number, z1: number, h: number, up = 1) {
  const y = k.model.base + h;
  k.m.paint(c).faceTo([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], 0, up, 0);
}

export function rail(P: Pen, s0: number, s1: number, h: number, o: number, g0: number, g1: number) {
  const top = h + 1.07;
  if (!P.near) { P.q(MESH, s0, s1, h, top, o); return; }
  const lo = h + 0.08, hi = top - 0.06;
  P.q(MESH, s0, g0, lo, hi, o); P.q(MESH, g1, s1, lo, hi, o);
  if (P.close) { P.back(MESH2, s0, g0, lo, hi, o - 0.03); P.back(MESH2, g1, s1, lo, hi, o - 0.03); }
  P.grad(GLAZE, g0, g1, lo, hi, o, GLAZE_LO, GLAZE_HI);
  P.back(GLAZE_IN, g0, g1, lo, hi, o - 0.02);
  P.box(ALU, s0, s1, hi, top, o - 0.045, o + 0.025, P.close ? F_FRONT | F_T | F_BACK | F_B : F_FRONT | F_B);
  P.q(ALU, s0, s1, h, lo, o);
}

export function parapet(P: Pen, c: Surf, s0 = 0, s1 = P.L, top = PARAPET, deck = DECK, t = 0.3) {
  P.q(c, s0, s1, deck, top);
  if (P.far) return;
  P.flat(dim(c, 0.95), s0, s1, top, -t, c === SLATE ? CLAD : 0);
  P.back(dim(c, 0.85), s0, s1, deck, top, -t);
}

