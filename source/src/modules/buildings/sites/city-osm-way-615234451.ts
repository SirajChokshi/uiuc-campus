import * as D from './_city-0-kit.ts';
import { MODE, SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';

const S = (c: number, s: number = SURF.plain): Surf => ({ c, s });
type Q = [number, number];

class F {
  k: MassSite; e: Edge; y0: number; gap: number;
  constructor(k: MassSite, e: Edge, y0: number) { this.k = k; this.e = e; this.y0 = y0; this.gap = [0.015, 0.04, 0.1][k.lod] ?? 0.1; }
  get near() { return this.k.lod === 0; }
  p(u: number, v: number, o = 0): P3 { return at(this.e, u, this.y0 + v, o); }
  ux(x: number) { return (x - this.e.a[0]) / this.e.tx; }
  uz(z: number) { return (z - this.e.a[1]) / this.e.tz; }
  face(c: Surf, pts: [number, number, number][], du: number, dv: number, dout: number) {
    const e = this.e;
    this.k.m.paint(c).faceTo(pts.map(([u, v, o]) => this.p(u, v, o)), e.tx * du + e.nx * dout, dv, e.tz * du + e.nz * dout);
  }
  flat(c: Surf, u0: number, u1: number, v0: number, v1: number, o = this.gap) { this.k.m.paint(c).wall(this.e, u0, u1, this.y0 + v0, this.y0 + v1, u0, v0, o); }
  box(c: Surf, u0: number, u1: number, v0: number, v1: number, o0: number, o1: number, back = o0 > 0.02) {
    const m = this.k.m.paint(c), e = this.e, y0 = this.y0 + v0, y1 = this.y0 + v1;
    m.wall(e, u0, u1, y0, y1, u0, v0, o1);
    const q = (a: P3, b: P3, cc: P3, d: P3, x: number, y: number, z: number) => m.faceTo([a, b, cc, d], x, y, z);
    if (back) q(this.p(u0, v0, o0), this.p(u1, v0, o0), this.p(u1, v1, o0), this.p(u0, v1, o0), -e.nx, 0, -e.nz);
    q(this.p(u0, v1, o0), this.p(u1, v1, o0), this.p(u1, v1, o1), this.p(u0, v1, o1), 0, 1, 0);
    q(this.p(u0, v0, o0), this.p(u1, v0, o0), this.p(u1, v0, o1), this.p(u0, v0, o1), 0, -1, 0);
    q(this.p(u0, v0, o0), this.p(u0, v0, o1), this.p(u0, v1, o1), this.p(u0, v1, o0), -e.tx, 0, -e.tz);
    q(this.p(u1, v0, o0), this.p(u1, v0, o1), this.p(u1, v1, o1), this.p(u1, v1, o0), e.tx, 0, e.tz);
  }
  slab(c: Surf, pts: Q[], o0: number, o1: number, sides = true) {
    this.face(c, pts.map(([u, v]) => [u, v, o1]), 0, 0, 1);
    if (!sides) return;
    let cu = 0, cv = 0;
    for (const [u, v] of pts) { cu += u / pts.length; cv += v / pts.length; }
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      this.face(c, [[a[0], a[1], o0], [b[0], b[1], o0], [b[0], b[1], o1], [a[0], a[1], o1]], (a[0] + b[0]) / 2 - cu, (a[1] + b[1]) / 2 - cv, 0);
    }
  }
  cyl(c: Surf, u: number, o: number, v0: number, v1: number, r0: number, r1 = r0, n = 10) {
    const [x, z] = pt2(this.e, u, o);
    this.k.m.paint(c).cyl(x, this.y0 + v0, z, r0, r1, v1 - v0, n);
  }
  bar(c: Surf, a: [number, number, number], b: [number, number, number], w: number) { this.k.m.paint(c).beam(this.p(...a), this.p(...b), w); }
  pane(u0: number, u1: number, v0: number, v1: number, frame: number, o = this.gap, two = true) {
    const win: Win = { ...this.k.detail.style.win, frame };
    this.k.pane(this.e, u0, u1, this.y0 + v0, this.y0 + v1, o, win, two ? undefined : 1);
  }
  glaze(u0: number, u1: number, v0: number, v1: number, frame: number, cols = 1, rows = 2, o = this.gap, mode: number = MODE.punched, wall: Surf = S(frame)) {
    const w = Math.round((u1 - u0) * 10) / 10, h = Math.round((v1 - v0) * 10) / 10, base = this.k.detail.style.win;
    const id = this.k.kit.id(`s${w}|${h}|${frame}|${base.room}|${cols}|${rows}|${mode}`, { mode, floorH: h, w, h, sill: 0, recess: 0.05, cols, rows, trim: frame, trimBits: 0, frame, frameW: 0.07, seed: 3, lit: 0.6, room: base.room, band: 0, glass: 0x2e3a40, group: 1, shutter: 0, accent: 0, lift: h < 1.6 ? 0.9 : 0.25 });
    this.k.m.paint(wall, id, u1 - u0).wall(this.e, u0, u1, this.y0 + v0, this.y0 + v1, 0, 0, o);
  }
  frame(c: Surf, u0: number, u1: number, v0: number, v1: number, t: number, o: number, d: number, sill = 0.04) {
    if (this.k.lod > 1) return;
    if (!this.near) {
      const q = o + this.gap * 0.5;
      this.flat(c, u0 - t, u0, v0 - t, v1 + t, q); this.flat(c, u1, u1 + t, v0 - t, v1 + t, q);
      this.flat(c, u0, u1, v1, v1 + t, q); this.flat(c, u0, u1, v0 - t, v0, q); return;
    }
    this.box(c, u0 - t, u0, v0, v1, o, o + d, false); this.box(c, u1, u1 + t, v0, v1, o, o + d, false);
    this.box(c, u0 - t, u1 + t, v1, v1 + t, o, o + d, false);
    this.box(c, u0 - t - sill, u1 + t + sill, v0 - t * 0.7, v0, o, o + d + sill, false);
  }
  window(u: number, v: number, w: number, h: number, trim: Surf, frame: number, t = 0.12, d = 0.1) {
    const a = u - w / 2, b = u + w / 2;
    this.pane(a, b, v, v + h, frame, this.gap, w > 1.1);
    if (this.k.lod > 1) return;
    if (!this.near) { this.flat(trim, a - t, b + t, v - t, v + h + t, this.gap * 0.5); return; }
    this.box(trim, a - t, a, v, v + h, 0, d); this.box(trim, b, b + t, v, v + h, 0, d);
    this.box(trim, a - t, b + t, v + h, v + h + t, 0, d);
    this.box(trim, a - t - 0.04, b + t + 0.04, v - t, v, 0, d + 0.05);
  }
}
const wallFacing = (k: MassSite, nx: number, nz: number): Wall | undefined =>
  k.detail.walls.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.9).sort((a, b) => b.e.len - a.e.len)[0];
const arc = (u: number, v: number, r: number, n: number, a0 = 0, a1 = Math.PI, rv = r): Q[] =>
  Array.from({ length: n + 1 }, (_, i) => { const t = a0 + ((a1 - a0) * i) / n; return [u + Math.cos(t) * r, v + Math.sin(t) * rv] as Q; });
function rel(f: F, c: Surf, u0: number, u1: number, v0: number, v1: number, d: number, keep = false) {
  const lod = f.k.lod;
  if (lod === 0 || (keep && lod === 1)) f.k.m.paint(c).relief(f.e, u0, u1, f.y0 + v0, f.y0 + v1, d);
  else f.flat(c, u0, u1, v0, v1, Math.max(d, f.gap) + 0.01);
}
function blocks(f: F, u0: number, u1: number, v0: number, v1: number, o: number, pitch = 0.24) {
  const lod = f.k.lod, glass = S(0x8f9c9e, SURF.glass), grout = S(0xb9bfbc);
  f.flat(lod ? S(0xa3aeae, SURF.glass) : glass, u0, u1, v0, v1, o);
  if (lod > 1) return;
  const p = lod ? pitch * 2 : pitch, t = lod ? 0.025 : 0.016, q = o + (lod ? 0.02 : 0.008);
  const nu = Math.max(1, Math.round((u1 - u0) / p)), nv = Math.max(1, Math.round((v1 - v0) / p));
  for (let i = 1; i < nu; i++) { const u = u0 + ((u1 - u0) * i) / nu; f.flat(grout, u - t, u + t, v0, v1, q); }
  for (let j = 1; j < nv; j++) { const v = v0 + ((v1 - v0) * j) / nv; f.flat(grout, u0, u1, v - t, v + t, q + 0.003); }
}
function store(f: F, u0: number, u1: number, v0: number, v1: number, frame: number, cols: number, rail?: number, o = f.gap) {
  const lod = f.k.lod, c = S(frame), t = 0.035;
  if (lod) { f.glaze(u0, u1, v0, v1, frame, cols, 1, o); return; }
  f.glaze(u0, u1, v0, v1, frame, 1, 1, o);
  for (let i = 0; i <= cols; i++) { const u = u0 + ((u1 - u0) * i) / cols; rel(f, c, Math.max(u0, u - t), Math.min(u1, u + t), v0, v1, o + 0.05); }
  rel(f, c, u0, u1, v0, v0 + 0.1, o + 0.055); rel(f, c, u0, u1, v1 - 0.07, v1, o + 0.055);
  if (rail !== undefined) rel(f, c, u0, u1, rail - t, rail + t, o + 0.055);
}

const IRON = S(0x34363a), CAP = S(0x8a8478, SURF.dressed), STONE = S(0xa89f8e, SURF.dressed), STACK = S(0x8c5542, SURF.brick);
const G = 3.7;

function vault(k: MassSite) {
  const x0 = -933.5, x1 = -920.5, z0 = -950, z1 = -934.65, y = k.mass.y1;
  const n = [16, 8, 4][k.lod] ?? 4, st = k.detail.style, m = k.m;
  const X = (i: number) => x0 + ((x1 - x0) * i) / n;
  const Y = (i: number, z: number) => { const t = (2 * i) / n - 1; return y + (1.0 + (0.4 * (z - z0)) / (z1 - z0)) * (1 - t * t); };
  m.paint(st.roof);
  for (let i = 0; i < n; i++) m.faceTo([[X(i), Y(i, z0), z0], [X(i + 1), Y(i + 1, z0), z0], [X(i + 1), Y(i + 1, z1), z1], [X(i), Y(i, z1), z1]], 0, 1, 0);
  for (const [z, s] of [[z0, -1], [z1, 1]]) {
    const pts: P3[] = []; for (let i = 0; i <= n; i++) pts.push([X(i), Y(i, z), z]);
    m.paint(st.wall).faceTo(pts, 0, 0, s);
    if (s > 0) { m.faceTo([[x0, y - 0.4, z + 0.12], [x1, y - 0.4, z + 0.12], [x1, y + 0.02, z + 0.12], [x0, y + 0.02, z + 0.12]], 0, 0, 1); m.faceTo([[x0, y + 0.02, z], [x1, y + 0.02, z], [x1, y + 0.02, z + 0.12], [x0, y + 0.02, z + 0.12]], 0, 1, 0); }
    if (k.lod < 2) for (let i = 0; i < n; i++) m.paint(S(0x55575a, SURF.metal)).beam([X(i), Y(i, z) + 0.05, z], [X(i + 1), Y(i + 1, z) + 0.05, z], 0.18);
  }
  const sy = Y(n / 2, -944);
  m.paint(S(0x8d9092, SURF.metal)).box(-927, sy - 0.15, -944, 1.4, 0.4, 1.6);
  if (k.lod < 2) m.paint(S(0xc9ced0)).box(-927, sy + 0.25, -944, 1.2, 0.12, 1.4);
}

function shopfront(k: MassSite, w: Wall, f: F, band: Surf) {
  const L = w.e.len, shops = D.windows(k, w, { all: true, where: (o) => o.y0 < f.y0 + G - 0.5 });
  const doors = D.doorsOn(k, w);
  const top = Math.max(3.0, ...shops.map((o) => o.y1 - f.y0));
  const b0 = Math.min(top + 0.05, G - 0.3);
  f.box(band, 0, L, b0, G, 0, 0.08);
  if (k.lod > 1) return;
  f.box(IRON, 0, L, G, G + 0.1, 0, 0.16);
  f.box(IRON, 0, L, b0 - 0.06, b0, 0, 0.12);
  const gaps: Q[] = [...shops.map((o): Q => [o.s0, o.s1]), ...doors.map((d): Q => [d.s - d.w / 2 - 0.1, d.s + d.w / 2 + 0.1])].sort((a, b) => a[0] - b[0]);
  let u = 0;
  for (const [a, b] of [...gaps, [L, L] as Q]) {
    const door = doors.find((d) => Math.abs(d.s - d.w / 2 - 0.1 - a) < 0.01 || Math.abs(d.s + d.w / 2 + 0.1 - u) < 0.01);
    if (door && a - u > 1.0) {
      const g = door.ground + door.rise - f.y0, l = u + 0.35, r = a - 0.15;
      const [p, q] = Math.abs(door.s - a) < door.w ? [l, r] : [u + 0.15, a - 0.35];
      f.glaze(p, q, g + 0.55, b0 - 0.12, 0x1f2022, q - p > 1.6 ? 2 : 1, 1, f.gap, MODE.punched, IRON);
      f.box(IRON, u, p, -0.3, b0 - 0.06, 0, 0.1); f.box(IRON, q, a, -0.3, b0 - 0.06, 0, 0.1);
      f.box(S(0x232426), p, q, -0.3, g + 0.55, 0, 0.06);
    } else if (a - u > 0.15) f.box(IRON, u, a, -0.3, b0 - 0.06, 0, 0.1);
    u = Math.max(u, b);
  }
  for (const o of shops) if (o.y0 - f.y0 > 0.2) f.box(S(0x232426), o.s0, o.s1, -0.3, o.y0 - f.y0, 0, 0.05);
}

function upper(k: MassSite, w: Wall, brick: Surf) {
  const wins = D.windows(k, w, { where: (o) => o.y0 > k.model.base + G });
  D.sill(k, wins, { kind: 'stone', h: 0.14, d: 0.1, ext: 0.08, color: STONE });
  D.head(k, wins, { kind: 'stone', h: 0.1, d: 0.04, ext: 0.02, color: IRON });
  return wins;
}

function front(k: MassSite) {
  const w = wallFacing(k, 0, -1); if (!w) return;
  const f = new F(k, w.e, k.model.base), L = w.e.len, T = k.top - f.y0, brick = w.style.wall;
  const d = D.mainDoor(k);
  if (d) {
    const v = Math.max(d.ground + d.rise + d.h - f.y0 + 0.3, 2.85);
    f.box(S(0x8e9296, SURF.metal), d.s - 2, d.s + 2, v, v + 0.32, 0, 1.0);
    if (k.lod < 2) f.box(IRON, d.s - 2.02, d.s + 2.02, v + 0.28, v + 0.35, 0, 1.03);
    if (k.lod < 2) {
      for (const s of [-1, 1]) f.box(S(0xfff0d0, SURF.lamp), d.s + s - 0.15, d.s + s + 0.15, v - 0.03, v, 0.4, 0.7);
    }
  }
  shopfront(k, w, f, IRON);
  const wins = upper(k, w, brick);
  const west = wins.sort((p, q) => q.s - p.s)[0];
  if (west) {
    const v = Math.max(3.0, ...D.windows(k, w, { all: true, where: (o) => o.y0 < f.y0 + G - 0.5 }).map((o) => o.y1 - f.y0));
    rel(f, S(0x2f5fae), west.s0 - 0.4, west.s1 + 0.4, Math.min(v + 0.05, G - 0.3) + 0.04, G - 0.04, 0.12);
  }
  f.box(CAP, 0, L, T - 0.14, T + 0.04, -0.35, 0.06, true);
  if (k.lod < 2) f.box(S(shade(brick.c, 0.9), brick.s), 0, L, T - 0.4, T - 0.14, 0, 0.03);
  const c = f.ux(-926.4);
  f.box(STACK, c - 0.34, c + 0.34, T - 0.6, T + 0.95, -1.05, -0.45, true);
  if (k.lod < 2) { f.box(STACK, c - 0.4, c + 0.4, T + 0.8, T + 1.0, -1.11, -0.39, true); f.box(CAP, c - 0.36, c + 0.36, T + 1.0, T + 1.1, -1.07, -0.43, true); f.cyl(S(0x3a3532), c, -0.75, T + 1.1, T + 1.35, 0.13); }
}

function wing(k: MassSite) {
  const w = wallFacing(k, 0, -1); if (!w) return;
  const door = k.doors.find((d) => d.wall === w), g = door ? door.ground : k.model.base;
  const f = new F(k, w.e, g), L = w.e.len, T = k.top - g, brick = w.style.wall, lod = k.lod;
  const FRM = 0x2a2d31, frame = S(FRM), o = Math.max(0.1, f.gap), OUT = 0.2, foot = Math.min(-0.4, k.model.base - g - 0.4);
  const BASE = S(0xb8b0a0, SURF.plain), BROWN = S(0x6e5a56);
  const R = T + 0.7;
  f.box(brick, 0, L, T - 0.3, R, -0.35, OUT, true);
  f.box(CAP, 0, L, R - 0.08, R + 0.06, -0.4, OUT + 0.05, true);
  const m = L / 2 - 0.15, a = m - 2.0, b = m + 2.0, v0 = 5.5, v1 = 8.0, H = 4.3;
  if (lod < 2) {
    rel(f, brick, 0, a, H, R, OUT, true); rel(f, brick, b, L, H, R, OUT, true);
    rel(f, brick, a, b, H, v0, OUT, true); rel(f, brick, a, b, v1, R, OUT, true);
  }
  const wa = m - 1.5, wb = m + 0.5, w0 = v0 + 0.5, w1 = v1 - 0.5;
  blocks(f, a, wa, v0, v1, o, 0.25); blocks(f, wb, b, v0, v1, o, 0.25);
  blocks(f, wa, wb, v0, w0, o, 0.25); blocks(f, wa, wb, w1, v1, o, 0.25);
  f.glaze(wa + 0.1, wb - 0.1, w0 + 0.1, w1 - 0.1, 0x6e5a56, 2, 1, o);
  for (const [p, q, r, s] of [[wa, wa + 0.12, w0, w1], [wb - 0.12, wb, w0, w1], [wa, wb, w0, w0 + 0.12], [wa, wb, w1 - 0.12, w1], [(wa + wb) / 2 - 0.05, (wa + wb) / 2 + 0.05, w0, w1]]) rel(f, BROWN, p, q, r, s, o + 0.05);
  const ds = door ? door.s : L - 1.15, dw = door ? door.w : 1.1, dh = door ? door.h : 2.3;
  const l = ds - dw / 2 - 0.12, r = ds + dw / 2 + 0.12, rail = dh + 0.6, tr = rail + 0.25;
  rel(f, frame, 0, 0.3, foot, H, OUT, true);
  rel(f, frame, r, L, foot, H, OUT, true);
  rel(f, BASE, 0.3, l, foot, 0.5, 0.17, true);
  store(f, 0.3, l, 0.5, 1.35, FRM, 9, undefined, o);
  store(f, 0.3, l, 1.35, rail, FRM, 3, undefined, o);
  f.flat(frame, l, r, dh + 0.1, rail, o);
  store(f, 0.3, r, tr, H, FRM, 5, undefined, o);
  f.flat(frame, 0.3, r, rail, tr, o);
  rel(f, frame, 0.3, r, H - 0.1, H, 0.18);
  if (!lod) { rel(f, frame, l, l + 0.14, 0, rail, 0.19); rel(f, frame, r - 0.14, r, 0, rail, 0.19); rel(f, frame, l, r, dh - 0.02, rail, 0.19); }
  f.box(S(0x2f5fae), l - 0.3, L - 0.15, dh + 0.15, tr, o, 0.3);
  if (lod < 2) f.flat(S(0xe6e8ea), l - 0.3, L - 0.15, dh + 0.15, dh + 0.2, 0.31 + f.gap);
}

function high(k: MassSite, at: number[]) {
  for (const w of k.detail.walls) {
    if (w.ring || w.e.nz < 0.9) continue;
    const f = new F(k, w.e, k.model.base);
    for (const x of at) {
      const u = f.ux(x);
      if (u < 1 || u > w.e.len - 1) continue;
      f.glaze(u - 0.7, u + 0.7, 6.8, 8.1, 0xd8d6d0, 2, 2);
      if (k.lod < 2) { rel(f, STONE, u - 0.8, u + 0.8, 6.66, 6.8, 0.1); rel(f, STONE, u - 0.8, u + 0.8, 8.1, 8.28, 0.05); }
    }
  }
}

function back(k: MassSite) {
  for (const w of D.wallsFacing(k, 'S')) {
    const f = new F(k, w.e, k.model.base), T = k.top - f.y0;
    if (k.lod < 2 && k.mass.part !== 4) f.box(S(0x55575a, SURF.metal), 0, w.e.len, T - 0.08, T + 0.05, -0.3, 0.05, true);
    if (k.mass.part === 6 && k.lod === 0) f.box(S(0x4a4c4e, SURF.metal), 0.3, 0.4, 0, T - 0.1, 0.03, 0.13);
  }
}

export default {
  id: 'osm:way/615234451',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'all', cornice: true, noSign: true });
    for (const d of model.doors ?? []) if (!d.main) d.kind = 'store';
  },
  draw(k) {
    const p = k.mass.part;
    if (p === 0) front(k);
    else if (p === 1) wing(k);
    else if (p === 4) vault(k);
    if (p === 1) high(k, [-917]);
    else if (p === 4) high(k, [-930.5, -923.5]);
    else if (p === 5) high(k, [-937]);
    if (p === 1 || p >= 5) back(k);
  },
} satisfies Site;
